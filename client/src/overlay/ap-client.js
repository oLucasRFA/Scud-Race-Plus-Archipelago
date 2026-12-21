/*
 * ap-client.js — Minimal Archipelago network protocol client (WebSocket),
 * dependency-free. Reference: Archipelago's docs/network protocol.md.
 *
 * Flow: WebSocket -> RoomInfo -> (GetDataPackage) -> Connect -> Connected
 *       -> ReceivedItems / PrintJSON / RoomUpdate ...
 *
 * Emitted events (client.on(name, fn)):
 *   status      (text)                         connection state changed
 *   connected   ({slot, team, slotData, ...})
 *   refused     (errors[])
 *   items       ({all, fresh})                 full list + new items
 *   checked     (Set<id>)                      locations already checked
 *   print       ({text, parts, type, data})    server message
 *   disconnected()
 */
(function () {
  'use strict';

  const GAME = window.ScudAPData.GAME_NAME;
  const LS = window.localStorage;
  const CLIENT_VERSION = { major: 0, minor: 6, build: 0, class: 'Version' };
  const ITEMS_HANDLING = 0b111; // items from other worlds + own world + starting inventory
  const CLIENT_GOAL = 30;

  /** Stable per-install UUID required by the Connect packet. */
  function uuid() {
    let id = LS.getItem('scudap.uuid');
    if (!id) {
      id = (crypto.randomUUID && crypto.randomUUID()) || String(Math.random()).slice(2);
      LS.setItem('scudap.uuid', id);
    }
    return id;
  }

  class APClient {
    constructor() {
      this.listeners = {};
      this.ws = null;
      this.state = 'disconnected';
      this.roomInfo = null;
      this.dataPackage = {}; // game -> {item_name_to_id, location_name_to_id}
      this.idToItem = {};    // game -> {id: name}
      this.idToLocation = {};
      this.slot = null;
      this.team = null;
      this.players = [];
      this.slotInfo = {};
      this.slotData = null;
      this.items = [];       // full list of received NetworkItems
      this.checked = new Set();
      this.missing = new Set();
      this.manualClose = false;
      this.reconnectDelay = 2000;
      this.creds = null;
    }

    // ---- events -------------------------------------------------------------
    on(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); return this; }
    emit(name, ...args) {
      for (const fn of this.listeners[name] || []) {
        try { fn(...args); } catch (e) { console.error('[ScudAP] listener', name, e); }
      }
    }
    setState(s) { this.state = s; this.emit('status', s); }

    // ---- connection ---------------------------------------------------------
    /** Last server/slot (and seed) this install connected to. */
    lastConnection() {
      try { return JSON.parse(LS.getItem('scudap.lastConnection') || '{}') || {}; } catch (_) { return {}; }
    }

    /** Builds the list of URLs to try (wss first, then ws; reversed for LAN). */
    static candidateUrls(server) {
      let s = (server || '').trim();
      if (!s) s = 'localhost:38281';
      if (/^wss?:\/\//i.test(s)) return [s];
      if (!/:\d+$/.test(s)) s += ':38281';
      const local = /^(localhost|127\.|192\.168\.|10\.|\[::1\])/i.test(s);
      return local ? [`ws://${s}`, `wss://${s}`] : [`wss://${s}`, `ws://${s}`];
    }

    connect({ server, slot, password }) {
      this.disconnect();
      this.manualClose = false;
      this.creds = { server, slot, password };
      const prev = this.lastConnection();
      const same = prev.server === server && prev.slot === slot;
      LS.setItem('scudap.lastConnection', JSON.stringify({ server, slot, seed: same ? prev.seed : undefined }));
      this.tryUrls(APClient.candidateUrls(server), 0);
    }

    tryUrls(urls, i) {
      if (i >= urls.length) {
        this.setState('connection failed');
        this.scheduleReconnect();
        return;
      }
      const url = urls[i];
      this.setState(`connecting to ${url}…`);
      let opened = false;
      let ws;
      try { ws = new WebSocket(url); } catch (e) { this.tryUrls(urls, i + 1); return; }
      this.ws = ws;
      ws.onopen = () => { opened = true; this.reconnectDelay = 2000; this.setState('waiting for RoomInfo…'); };
      ws.onmessage = (ev) => this.onRaw(ev.data);
      ws.onerror = () => { /* handled in onclose */ };
      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.ws = null;
        if (!opened) { this.tryUrls(urls, i + 1); return; } // try the next URL
        const wasConnected = this.state === 'connected';
        this.stopSharedProgressSync();
        this.setState('disconnected');
        this.emit('disconnected');
        if (!this.manualClose && wasConnected) this.scheduleReconnect();
      };
    }

    /** Exponential backoff reconnection (2s → 30s). */
    scheduleReconnect() {
      if (this.manualClose || !this.creds) return;
      clearTimeout(this.reconnectTimer);
      const delay = this.reconnectDelay;
      this.reconnectDelay = Math.min(this.reconnectDelay * 2, 30000);
      this.setState(`reconnecting in ${Math.round(delay / 1000)}s…`);
      this.reconnectTimer = setTimeout(() => this.creds && this.connect(this.creds), delay);
    }

    disconnect() {
      const wasConnected = this.isConnected;
      this.manualClose = true;
      clearTimeout(this.reconnectTimer);
      this.stopSharedProgressSync();
      if (this.ws) { const ws = this.ws; this.ws = null; try { ws.close(); } catch (_) { /* */ } }
      if (this.state !== 'disconnected') this.setState('disconnected');
      if (wasConnected) this.emit('disconnected');
    }

    get isConnected() { return this.state === 'connected'; }

    send(...packets) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(packets));
    }

    // ---- receiving ----------------------------------------------------------
    /** Dispatches each packet to its on_<cmd> handler. */
    onRaw(raw) {
      let packets;
      try { packets = JSON.parse(raw); } catch (_) { return; }
      for (const p of packets) {
        const h = this[`on_${p.cmd}`];
        if (h) h.call(this, p);
      }
    }

    on_RoomInfo(p) {
      this.roomInfo = p;
      // Reuse cached DataPackages whose checksum still matches.
      const checksums = p.datapackage_checksums || {};
      const missing = [];
      for (const game of p.games || []) {
        const cached = LS.getItem(`scudap.dp.${game}`);
        let ok = false;
        if (cached) {
          try {
            const dp = JSON.parse(cached);
            if (dp.checksum && dp.checksum === checksums[game]) { this.storeGame(game, dp); ok = true; }
          } catch (_) { /* corrupted cache */ }
        }
        if (!ok) missing.push(game);
      }
      if (!this.dataPackage[GAME] && !missing.includes(GAME)) missing.push(GAME); // always our own game
      if (missing.length) {
        this.setState('downloading DataPackage…');
        this.send({ cmd: 'GetDataPackage', games: missing });
      } else {
        this.sendConnect();
      }
    }

    on_DataPackage(p) {
      const games = (p.data && p.data.games) || {};
      for (const [game, dp] of Object.entries(games)) {
        this.storeGame(game, dp);
        try { LS.setItem(`scudap.dp.${game}`, JSON.stringify(dp)); } catch (_) { /* quota exceeded */ }
      }
      this.sendConnect();
    }

    /** Stores a game's DataPackage and builds the reverse (id -> name) maps. */
    storeGame(game, dp) {
      this.dataPackage[game] = dp;
      this.idToItem[game] = Object.fromEntries(Object.entries(dp.item_name_to_id || {}).map(([n, id]) => [id, n]));
      this.idToLocation[game] = Object.fromEntries(Object.entries(dp.location_name_to_id || {}).map(([n, id]) => [id, n]));
    }

    sendConnect() {
      if (this.connectSent === this.ws) return; // only once per socket
      this.connectSent = this.ws;
      this.setState('authenticating…');
      this.send({
        cmd: 'Connect',
        password: this.creds.password || '',
        game: GAME,
        name: this.creds.slot,
        uuid: uuid(),
        version: CLIENT_VERSION,
        items_handling: ITEMS_HANDLING,
        tags: [],
        slot_data: true,
      });
    }

    on_ConnectionRefused(p) {
      this.manualClose = true; // do not keep retrying with wrong credentials
      this.setState('connection refused');
      this.emit('refused', p.errors || []);
    }

    on_Connected(p) {
      this.slot = p.slot;
      this.team = p.team;
      this.players = p.players || [];
      this.slotInfo = p.slot_info || {};
      this.slotData = p.slot_data || {};
      this.sharedProgress = {};
      try { this.sharedProgress = JSON.parse(LS.getItem(this.saveKey('sharedProgress')) || '{}') || {}; } catch (_) { this.sharedProgress = {}; }
      this.sharedProgressKeyValue = null;
      const scope = this.saveKey('deathLink.' + this.team);
      if (this.deathScope !== scope) {
        this.deathScope = scope;
        this.seenDeaths = new Set();
      }
      const preference = LS.getItem(scope);
      this.deathLink = preference === null ? !!this.slotData.death_link : preference === 'on';
      this.checked = new Set(p.checked_locations || []);
      this.missing = new Set(p.missing_locations || []);
      this.items = [];
      this.inventoryReady = false;
      const last = this.lastConnection();
      const seed = this.roomInfo && this.roomInfo.seed_name;
      if (seed) LS.setItem('scudap.lastConnection', JSON.stringify({ ...last, seed }));
      this.setState('connected');
      if (this.deathLink) this.send({ cmd: 'ConnectUpdate', tags: ['DeathLink'] });
      this.emit('connected', { slot: p.slot, team: p.team, slotData: this.slotData, seed: this.roomInfo && this.roomInfo.seed_name });
      this.emit('checked', this.checked);
      this.flushQueue();
      this.loadSharedProgress();
      this.startSharedProgressSync();
    }

    /** Archipelago DataStorage: one shared record per seed/team/slot. */
    sharedProgressKey() {
      const seed = (this.roomInfo && this.roomInfo.seed_name) || 'noseed';
      return 'scudrace_progress_' + seed + '_' + this.team + '_' + this.slot;
    }

    loadSharedProgress() {
      if (!this.isConnected) return;
      this.sharedProgressKeyValue = this.sharedProgressKey();
      this.send({ cmd: 'Get', keys: [this.sharedProgressKeyValue] });
    }

    startSharedProgressSync() {
      this.stopSharedProgressSync();
      // DataStorage has no push subscription. Poll so a second running client
      // sees race records written by another computer without reconnecting.
      this.sharedProgressTimer = setInterval(() => this.loadSharedProgress(), 30000);
    }

    stopSharedProgressSync() {
      if (this.sharedProgressTimer) clearInterval(this.sharedProgressTimer);
      this.sharedProgressTimer = null;
    }

    on_Retrieved(p) {
      const key = this.sharedProgressKeyValue;
      if (!key || !p.keys || !Object.prototype.hasOwnProperty.call(p.keys, key)) return;
      const remote = p.keys[key] && typeof p.keys[key] === 'object' ? p.keys[key] : {};
      const local = this.sharedProgress || {};
      this.sharedProgress = { ...remote, ...local };
      const remoteTotals = remote._totals && typeof remote._totals === 'object' ? remote._totals : {};
      const localTotals = local._totals && typeof local._totals === 'object' ? local._totals : {};
      this.sharedProgress._totals = {};
      for (const kind of ['overtakes', 'laps', 'races']) {
        const totalKey = '_total_' + kind;
        this.sharedProgress[totalKey] = Math.max(0, Number(remote[totalKey]) || 0,
          Number(local[totalKey]) || 0, Number(remoteTotals[kind]) || 0, Number(localTotals[kind]) || 0);
        this.sharedProgress._totals[kind] = this.sharedProgress[totalKey];
      }
      this.persistSharedProgress();
      // Upload only local records/counters absent or behind on the server.
      // Avoid rewriting the complete history on every 30-second refresh.
      const delta = {};
      for (const [entryKey, value] of Object.entries(local)) {
        if (entryKey === '_totals') continue;
        if (entryKey.startsWith('_total_')) {
          if ((Number(value) || 0) > (Number(remote[entryKey]) || 0)) delta[entryKey] = value;
        } else if (!Object.prototype.hasOwnProperty.call(remote, entryKey)) {
          delta[entryKey] = value;
        }
      }
      if (Object.keys(delta).length) {
        this.send({
          cmd: 'Set', key, default: {}, want_reply: false,
          operations: [{ operation: 'update', value: delta }],
        });
      }
      this.emit('progress', this.getSharedProgress());
    }

    getSharedProgress() {
      const data = this.sharedProgress || {};
      const records = Object.entries(data).filter(([key, value]) =>
        key !== '_totals' && value && typeof value === 'object').map(([, value]) => value);
      const totals = data._totals || {};
      return {
        records,
        races: records.length,
        wins: records.filter((r) => Number(r.position) === 1).length,
        podiums: records.filter((r) => Number(r.position) <= 3).length,
        laps: records.reduce((n, r) => n + (Number(r.laps) || 0), 0),
        overtakes: records.reduce((n, r) => n + (Number(r.overtakes) || 0), 0),
        totals: {
          overtakes: Number(data._total_overtakes ?? totals.overtakes) || 0,
          laps: Number(data._total_laps ?? totals.laps) || 0,
          races: Number(data._total_races ?? totals.races) || 0,
        },
      };
    }

    updateSharedTotals(kind, value) {
      if (!['overtakes', 'laps', 'races'].includes(kind) || !Number.isFinite(Number(value))) return;
      this.sharedProgress = this.sharedProgress || {};
      this.sharedProgress._totals = this.sharedProgress._totals || {};
      const totalKey = '_total_' + kind;
      const total = Math.max(Number(this.sharedProgress[totalKey]) || 0,
        Number(this.sharedProgress._totals[kind]) || 0, Number(value) || 0);
      this.sharedProgress[totalKey] = total;
      this.sharedProgress._totals[kind] = total;
      this.persistSharedProgress();
      if (this.isConnected && this.sharedProgressKeyValue) {
        this.send({
          cmd: 'Set', key: this.sharedProgressKeyValue, default: {}, want_reply: false,
          operations: [{ operation: 'update', value: { [totalKey]: total } }],
        });
      }
    }

    persistSharedProgress() {
      // Save immediately even before the first DataStorage Retrieved packet.
      // A race finished during that window is uploaded when the initial Get returns.
      if (this.slot === null || this.slot === undefined) return;
      try {
        LS.setItem(this.saveKey('sharedProgress'), JSON.stringify(this.sharedProgress || {}));
      } catch (_) { /* storage quota */ }
    }

    recordRace(record) {
      if (!record || !Number.isFinite(Number(record.position))) return;
      const id = String(record.id || (Date.now() + '-' + Math.random().toString(36).slice(2)));
      this.sharedProgress = this.sharedProgress || {};
      if (this.sharedProgress[id]) return;
      this.sharedProgress[id] = { ...record, id, recordedAt: Date.now() };
      this.persistSharedProgress();
      if (this.isConnected && this.sharedProgressKeyValue) {
        this.send({
          cmd: 'Set',
          key: this.sharedProgressKeyValue,
          default: {},
          want_reply: false,
          operations: [{ operation: 'update', value: { [id]: this.sharedProgress[id] } }],
        });
      }
      this.emit('progress', this.getSharedProgress());
    }

    on_ReceivedItems(p) {
      const { index, items } = p;
      if (index === 0) {
        this.items = items.slice();   // full inventory
        this.inventoryReady = true;
      } else if (index === this.items.length) {
        this.items.push(...items);    // incremental update
      } else {
        // Out of sync: ask for everything again (the server replies with index 0).
        this.send({ cmd: 'Sync' }, { cmd: 'LocationChecks', locations: Array.from(this.checked) });
        return;
      }
      // "fresh" = items not yet notified in this save (seed + slot).
      const key = this.saveKey('lastNotified');
      const last = Number(LS.getItem(key) || 0);
      const fresh = this.items.slice(last);
      LS.setItem(key, String(this.items.length));
      this.emit('items', { all: this.items, fresh });
    }

    on_RoomUpdate(p) {
      if (p.checked_locations) {
        p.checked_locations.forEach((id) => { this.checked.add(id); this.missing.delete(id); });
        this.emit('checked', this.checked);
      }
      if (p.players) this.players = p.players;
    }

    on_PrintJSON(p) {
      const text = (p.data || []).map((part) => this.renderPart(part)).join('');
      this.emit('print', { text, parts: p.data || [], type: p.type, data: p });
    }

    setDeathLink(enabled) {
      if (!this.isConnected) return;
      this.deathLink = enabled;
      LS.setItem(this.deathScope, enabled ? 'on' : 'off');
      this.send({ cmd: 'ConnectUpdate', tags: enabled ? ['DeathLink'] : [] });
    }

    sendDeath() {
      if (!this.isConnected || !this.deathLink) return;
      const source = this.creds?.slot || this.playerName(this.slot);
      const data = { source, time: Date.now() / 1000, cause: source + ' ran out of time in Scud Race Plus.' };
      this.send({ cmd: 'Bounce', tags: ['DeathLink'], data });
    }

    on_Bounced({ tags, data }) {
      if (!this.isConnected || !this.deathLink || !Array.isArray(tags) || !tags.includes('DeathLink')) return;
      if (!Number.isFinite(data?.time) || typeof data.source !== 'string' || !data.source.trim()) return;
      if (data.source === this.creds?.slot || data.source === this.playerName(this.slot)) return;
      const key = JSON.stringify([data.source, data.time]);
      if (this.seenDeaths.has(key)) return;
      this.seenDeaths.add(key);
      if (this.seenDeaths.size > 128) this.seenDeaths.delete(this.seenDeaths.values().next().value);
      this.emit('death', data);
    }

    // ---- helpers ------------------------------------------------------------
    gameOfPlayer(slot) { return (this.slotInfo[slot] && this.slotInfo[slot].game) || null; }
    playerName(slot) {
      if (slot === 0) return 'Server';
      const pl = this.players.find((x) => x.slot === slot && x.team === this.team) || this.players.find((x) => x.slot === slot);
      return pl ? (pl.alias || pl.name) : `Player ${slot}`;
    }
    itemName(id, game = GAME) { return (this.idToItem[game] && this.idToItem[game][id]) || `Item ${id}`; }
    locationName(id, game = GAME) { return (this.idToLocation[game] && this.idToLocation[game][id]) || `Location ${id}`; }
    locationId(name) { const dp = this.dataPackage[GAME]; return dp ? dp.location_name_to_id[name] : undefined; }

    /** Renders one PrintJSON part into plain text. */
    renderPart(part) {
      switch (part.type) {
        case 'player_id': return this.playerName(Number(part.text));
        case 'item_id': return this.itemName(Number(part.text), this.gameOfPlayer(part.player));
        case 'location_id': return this.locationName(Number(part.text), this.gameOfPlayer(part.player));
        default: return part.text || '';
      }
    }

    /** localStorage key scoped to the current seed + slot. */
    saveKey(suffix) {
      const seed = (this.roomInfo && this.roomInfo.seed_name) || 'noseed';
      return `scudap.${seed}.${this.slot}.${suffix}`;
    }

    // ---- sending checks (with offline queue) --------------------------------
    /**
     * Offline queue, scoped to seed + slot. Location IDs are the same in every seed of
     * this game, so a global queue would send checks made in one seed to another one.
     * While offline the scope is the last seed/slot this install was connected to.
     */
    queueKey() {
      const last = this.lastConnection();
      const seed = (this.roomInfo && this.roomInfo.seed_name) || last.seed || 'noseed';
      const slot = (this.creds && this.creds.slot) || last.slot || 'noslot';
      return `scudap.pending.${seed}.${slot}`;
    }

    /** Sends new location checks, or queues them while offline. Returns how many were new. */
    sendChecks(ids) {
      const fresh = ids.filter((id) => id !== undefined && !this.checked.has(id));
      if (!fresh.length) return 0;
      if (this.isConnected) {
        this.send({ cmd: 'LocationChecks', locations: fresh });
        // Move from "missing" to "checked" so totals (checked + missing) stay stable.
        fresh.forEach((id) => { this.checked.add(id); this.missing.delete(id); });
        this.emit('checked', this.checked);
      } else {
        const q = new Set(JSON.parse(LS.getItem(this.queueKey()) || '[]'));
        fresh.forEach((id) => q.add(id));
        LS.setItem(this.queueKey(), JSON.stringify(Array.from(q)));
      }
      return fresh.length;
    }

    flushQueue() {
      LS.removeItem('scudap.pendingChecks'); // v0.5 global queue: it cannot be attributed to a seed, so it is dropped
      const q = JSON.parse(LS.getItem(this.queueKey()) || '[]');
      LS.removeItem(this.queueKey());
      // Only send IDs that belong to this slot (and are still unchecked).
      const valid = q.filter((id) => this.missing.has(id));
      if (valid.length) this.sendChecks(valid);
    }

    sendGoal() { this.send({ cmd: 'StatusUpdate', status: CLIENT_GOAL }); }
    say(text) { this.send({ cmd: 'Say', text }); }
  }

  window.ScudAP.client = new APClient();
  window.ScudAP.APClient = APClient;
})();

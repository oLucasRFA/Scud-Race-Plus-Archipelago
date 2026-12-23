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
      this.deviceId = LS.getItem('scudap.deviceId') || uuid();
      LS.setItem('scudap.deviceId', this.deviceId);
      this.pendingSharedProgress = {};
      this.sharedProgressWriteTimer = null;
      this.sharedProgressCache = null;
      this.hintsKeyValue = null;
      this.serverHints = [];
      this.recentHintMessages = new Map();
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
      // Explicit schemes are an intentional user choice. Without a scheme,
      // private/LAN endpoints use WS and public endpoints require TLS.
      if (/^wss?:\/\//i.test(s)) return [s];
      if (!/:\d+$/.test(s)) s += ':38281';
      const bracketEnd = s.indexOf(']');
      const host = s.startsWith('[') && bracketEnd >= 0 ? s.slice(1, bracketEnd) : s.replace(/:\d+$/, '');
      const local = host === '::1'
        || /^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(host)
        || /\.local$/i.test(host);
      return [`${local ? 'ws' : 'wss'}://${s}`];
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
        this.stopSharedProgressSync();
        this.setState('disconnected');
        this.emit('disconnected');
        // A socket can drop during RoomInfo/DataPackage/authentication too.
        // Retry every unexpected close, not only a fully established session.
        if (!this.manualClose) this.scheduleReconnect();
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
      clearTimeout(this.reconnectTimer);
      const ws = this.ws;
      this.ws = null;
      if (ws) { try { ws.close(); } catch (_) { /* socket already closed */ } }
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
      this.sharedProgressLoaded = false;
      try { this.sharedProgress = JSON.parse(LS.getItem(this.saveKey('sharedProgress')) || '{}') || {}; } catch (_) { this.sharedProgress = {}; }
      this.sharedProgressKeyValue = null;
      this.hintsKeyValue = '_read_hints_' + this.team + '_' + this.slot;
      this.serverHints = [];
      this.invalidateSharedProgressCache();
      const scope = this.saveKey('deathLink.' + this.team);
      if (this.deathScope !== scope) {
        this.deathScope = scope;
        this.seenDeaths = new Set();
      }
      const preference = LS.getItem(scope);
      this.deathLink = preference === null ? !!this.slotData.death_link : preference === 'on';
      this.checked = new Set(p.checked_locations || []);
      this.missing = new Set(p.missing_locations || []);
      this.acknowledgeChecks(this.checked);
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
      this.hintsKeyValue = this.hintsKeyValue || ('_read_hints_' + this.team + '_' + this.slot);
      this.send({ cmd: 'Get', keys: [this.sharedProgressKeyValue, this.hintsKeyValue] });
      this.send({ cmd: 'SetNotify', keys: [this.hintsKeyValue] });
      this.flushSharedProgressWrite();
    }

    scheduleSharedProgressWrite(values) {
      if (!values || typeof values !== 'object') return;
      this.pendingSharedProgress = { ...(this.pendingSharedProgress || {}), ...values };
      if (!this.isConnected || !this.sharedProgressLoaded || !this.sharedProgressKeyValue
          || this.sharedProgressWriteTimer) return;
      this.sharedProgressWriteTimer = setTimeout(() => {
        this.sharedProgressWriteTimer = null;
        this.flushSharedProgressWrite();
      }, 1000);
    }

    flushSharedProgressWrite() {
      if (this.sharedProgressWriteTimer) clearTimeout(this.sharedProgressWriteTimer);
      this.sharedProgressWriteTimer = null;
      const pending = this.pendingSharedProgress || {};
      if (!Object.keys(pending).length || !this.isConnected || !this.sharedProgressLoaded
          || !this.sharedProgressKeyValue) return false;
      this.pendingSharedProgress = {};
      this.send({ cmd: 'Set', key: this.sharedProgressKeyValue, default: {}, want_reply: false,
        operations: [{ operation: 'update', value: pending }] });
      return true;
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
      const values = p.keys || {};
      this.emit('retrieved', values);
      if (this.hintsKeyValue && Object.prototype.hasOwnProperty.call(values, this.hintsKeyValue)) {
        const hintValue = values[this.hintsKeyValue];
        this.serverHints = Array.isArray(hintValue) ? hintValue.slice()
          : Array.isArray(hintValue && hintValue.hints) ? hintValue.hints.slice() : [];
      }
      if (!key || !Object.prototype.hasOwnProperty.call(values, key)) return;
      const previousTotals = this.getSharedProgress().totals;
      const remote = values[key] && typeof values[key] === 'object' ? values[key] : {};
      const local = this.sharedProgress || {};
      const merged = { ...remote, ...local };
      // Merge per-device histories by record ID. Each device writes only its
      // own history property, avoiding cross-device last-writer-wins races.
      for (const historyKey of new Set(Object.keys(remote).concat(Object.keys(local)).filter((k) => k.startsWith('_history_')))) {
        const records = new Map();
        for (const r of [...(Array.isArray(remote[historyKey]) ? remote[historyKey] : []),
          ...(Array.isArray(local[historyKey]) ? local[historyKey] : [])]) {
          if (r && r.id) records.set(String(r.id), r);
        }
        merged[historyKey] = Array.from(records.values())
          .sort((a, b) => (a.recordedAt || 0) - (b.recordedAt || 0)).slice(-200);
      }
      // Coin purchases are stored in a per-device list, so simultaneous writes
      // from different computers cannot overwrite each other's hint records.
      const coinHintKeys = new Set(Object.keys(remote).concat(Object.keys(local))
        .filter(entryKey => entryKey.startsWith('_coin_hints_')));
      for (const hintKey of coinHintKeys) {
        const hints = new Map();
        for (const hint of [
          ...(Array.isArray(remote[hintKey]) ? remote[hintKey] : []),
          ...(Array.isArray(local[hintKey]) ? local[hintKey] : []),
        ]) {
          if (hint && Number.isSafeInteger(Number(hint.player)) && Number.isSafeInteger(Number(hint.location))) {
            hints.set(String(hint.player) + ':' + String(hint.location), hint);
          }
        }
        merged[hintKey] = Array.from(hints.values()).slice(-500);
      }
      // G-Counter state is merged pointwise by maximum for every installation,
      // not just this device. This is the CRDT join operation.
      const deviceKeys = new Set(Object.keys(remote).concat(Object.keys(local)).filter(k => k.startsWith('_device_')));
      for (const deviceKey of deviceKeys) {
        merged[deviceKey] = Math.max(0, Number(remote[deviceKey]) || 0, Number(local[deviceKey]) || 0);
      }
      // Preserve v1.2's max-merged total as a fixed migration base, then add
      // only post-migration per-device increments to it.
      for (const kind of ['overtakes','laps','races']) {
        const baseKey = '_legacy_base_' + kind;
        const remoteBase = Number(remote[baseKey]);
        const localBase = Number(local[baseKey]);
        const legacy = Math.max(Number(remote['_total_' + kind]) || 0,
          Number(local['_total_' + kind]) || 0, Number(remote._totals && remote._totals[kind]) || 0,
          Number(local._totals && local._totals[kind]) || 0);
        const hasMigrationMarker = Object.prototype.hasOwnProperty.call(remote, baseKey)
          || Object.prototype.hasOwnProperty.call(local, baseKey);
        merged[baseKey] = hasMigrationMarker
          ? Math.max(Number.isFinite(remoteBase) ? remoteBase : 0, Number.isFinite(localBase) ? localBase : 0)
          : legacy;
        // Keep legacy aggregate keys monotonic while new-device counters remain
        // independent. Old clients can keep writing their aggregate without
        // masking increments from installations using the G-Counter format.
        merged['_total_' + kind] = legacy;
        merged._totals = merged._totals || {};
        merged._totals[kind] = legacy;
        // When the server has no legacy aggregate, a saved local total belongs
        // in this device's new counter. If a legacy aggregate exists, the local
        // value is already represented by that max-merged value and stays a baseline.
        const baselineKey = '_device_' + this.deviceId + '_baseline_' + kind;
        const counterKey = this.deviceCounterKey(kind);
        const localBaseline = Math.max(0, Number(merged[baselineKey]) || 0);
        if (merged[baseKey] === 0) {
          // No legacy base exists, so all pre-response local progress becomes
          // the first per-device counter value.
          merged[counterKey] = Math.max(Number(merged[counterKey]) || 0, localBaseline);
          merged[baselineKey] = 0;
        } else if (localBaseline > merged[baseKey]) {
          // If this computer advanced beyond the legacy aggregate before its
          // first DataStorage response, migrate only that excess as new progress.
          merged[counterKey] = Math.max(Number(merged[counterKey]) || 0,
            localBaseline - merged[baseKey]);
          merged[baselineKey] = merged[baseKey];
        }
      }
      this.sharedProgress = merged;
      this.invalidateSharedProgressCache();
      this.sharedProgressLoaded = true;
      this.persistSharedProgress();
      // The Get response includes all local pre-response changes. Any queued
      // aggregate writes are now represented in the merged state and delta.
      this.pendingSharedProgress = {};
      if (this.sharedProgressWriteTimer) clearTimeout(this.sharedProgressWriteTimer);
      this.sharedProgressWriteTimer = null;
      const delta = {};
      for (const [entryKey, value] of Object.entries(merged)) {
        if (entryKey.startsWith('_history_') || entryKey.startsWith('_coin_hints_')) {
          if (JSON.stringify(value) !== JSON.stringify(remote[entryKey])) delta[entryKey] = value;
        } else if (entryKey.startsWith('_device_') || entryKey.startsWith('_legacy_base_')
            || entryKey.startsWith('_total_')) {
          if (!Object.prototype.hasOwnProperty.call(remote, entryKey)
              || (Number(value) || 0) > (Number(remote[entryKey]) || 0)) delta[entryKey] = value;
        } else if (entryKey === '_totals') {
          if (JSON.stringify(value) !== JSON.stringify(remote[entryKey])) delta[entryKey] = value;
        } else if (!Object.prototype.hasOwnProperty.call(remote, entryKey)) {
          delta[entryKey] = value;
        }
      }
      if (Object.keys(delta).length) {
        this.send({ cmd: 'Set', key, default: {}, want_reply: false,
          operations: [{ operation: 'update', value: delta }] });
      }
      const summary = this.getSharedProgress();
      const remoteAdvanced = Object.entries(remote).some(([entryKey, value]) => {
        if (!entryKey.startsWith('_device_') || entryKey.includes('_baseline_')
            || entryKey.startsWith('_device_' + this.deviceId + '_')) return false;
        return (Number(value) || 0) > (Number(local[entryKey]) || 0);
      }) || Object.entries(remote).some(([entryKey, value]) => {
        if (!entryKey.startsWith('_history_') || entryKey === '_history_' + this.deviceId
            || !Array.isArray(value)) return false;
        const known = new Set((Array.isArray(local[entryKey]) ? local[entryKey] : []).map(r => String(r && r.id)));
        return value.some(r => r && r.id && !known.has(String(r.id)));
      });
      this.emit('progress', summary, { source: 'remote', remoteAdvanced, totals: summary.totals, previousTotals });
    }

    deviceCounterKey(kind) { return '_device_' + this.deviceId + '_' + kind; }

    invalidateSharedProgressCache() { this.sharedProgressCache = null; }

    getSharedProgress() {
      if (this.sharedProgressCache) return this.sharedProgressCache;
      const data = this.sharedProgress || {};
      const records = [];
      for (const [key, value] of Object.entries(data)) {
        if (key.startsWith('_history_') && Array.isArray(value)) records.push(...value);
        else if (!key.startsWith('_') && value && typeof value === 'object' && value.id) records.push(value);
      }
      const unique = new Map(records.filter((r) => r && r.id).map((r) => [String(r.id), r]));
      const history = Array.from(unique.values()).sort((a, b) => (b.recordedAt || 0) - (a.recordedAt || 0)).slice(0, 500);
      const sum = (kind) => Object.entries(data).reduce((n, [key, value]) =>
        key.startsWith('_device_') && !key.includes('_baseline_') && key.endsWith('_' + kind)
          ? n + Math.max(0, Number(value) || 0) : n, 0);
      const legacyTotals = data._totals || {};
      const total = kind => {
        const legacy = Math.max(Number(data['_total_' + kind]) || 0, Number(legacyTotals[kind]) || 0);
        const base = Number.isFinite(Number(data['_legacy_base_' + kind]))
          ? Number(data['_legacy_base_' + kind]) : legacy;
        const pendingLocal = this.sharedProgressLoaded ? 0
          : Number(data['_device_' + this.deviceId + '_baseline_' + kind]) || 0;
        return Math.max(Math.max(legacy, base) + sum(kind), pendingLocal);
      };
      this.sharedProgressCache = {
        records: history,
        races: history.length,
        wins: history.filter((r) => Number(r.position) === 1).length,
        podiums: history.filter((r) => Number(r.position) <= 3).length,
        laps: history.reduce((n, r) => n + (Number(r.laps) || 0), 0),
        overtakes: history.reduce((n, r) => n + (Number(r.overtakes) || 0), 0),
        totals: {
          overtakes: total('overtakes'),
          laps: total('laps'),
          races: total('races'),
        },
      };
      return this.sharedProgressCache;
    }

    updateSharedTotals(kind, value) {
      if (!['overtakes', 'laps', 'races'].includes(kind) || !Number.isFinite(Number(value))) return;
      this.sharedProgress = this.sharedProgress || {};
      const key = this.deviceCounterKey(kind);
      const baselineKey = '_device_' + this.deviceId + '_baseline_' + kind;
      const hadBaseline = Object.prototype.hasOwnProperty.call(this.sharedProgress, baselineKey);
      const previousCounter = Number(this.sharedProgress[key]) || 0;
      if (!Number.isFinite(Number(this.sharedProgress[baselineKey]))) {
        const legacyBase = Number(this.sharedProgress['_legacy_base_' + kind]) || 0;
        const current = Math.max(0, Number(value) || 0);
        this.sharedProgress[baselineKey] = !this.sharedProgressLoaded
          ? current : legacyBase > 0 ? Math.min(current, legacyBase) : 0;
      }
      const baseline = Number(this.sharedProgress[baselineKey]) || 0;
      const next = Math.max(Number(this.sharedProgress[key]) || 0, Math.max(0, (Number(value) || 0) - baseline));
      this.sharedProgress[key] = next;
      this.invalidateSharedProgressCache();
      this.persistSharedProgress();
      if (!hadBaseline || next > previousCounter) {
        this.scheduleSharedProgressWrite({ [baselineKey]: this.sharedProgress[baselineKey], [key]: next });
      }
      this.emit('progress', this.getSharedProgress(), { source: 'local' });
    }

    persistSharedProgress() {
      // Save immediately even before the first DataStorage Retrieved packet.
      // A race finished during that window is uploaded when the initial Get returns.
      if (this.slot === null || this.slot === undefined) return;
      try {
        LS.setItem(this.saveKey('sharedProgress'), JSON.stringify(this.sharedProgress || {}));
      } catch (_) { /* storage quota */ }
    }

    // ReceivedItems indexes are stable across a full inventory replay. Keep
    // one monotonic marker per use, scoped to the seed/team/slot progress key.
    availablePower(name) {
      if (!this.isConnected || !this.sharedProgressLoaded || !this.sharedProgressKeyValue) return [];
      const keys = [];
      this.items.forEach((it, index) => {
        const key = '_spent_' + index;
        if (!this.sharedProgress[key] && this.itemName(it.item) === name) keys.push(key);
      });
      return keys;
    }

    consumePower(name) {
      const [key] = this.availablePower(name);
      if (!key) return false;
      this.sharedProgress[key] = true;
      this.persistSharedProgress();
      this.scheduleSharedProgressWrite({[key]: true});
      this.flushSharedProgressWrite();
      this.emit('power', name);
      return true;
    }

    recordRace(record) {
      if (!record || !Number.isFinite(Number(record.position))) return;
      const id = String(record.id || (this.deviceId + '-' + Date.now() + '-' + Math.random().toString(36).slice(2)));
      this.sharedProgress = this.sharedProgress || {};
      const historyKey = '_history_' + this.deviceId;
      const history = Array.isArray(this.sharedProgress[historyKey]) ? this.sharedProgress[historyKey].slice() : [];
      if (history.some((r) => r && String(r.id) === id)) return;
      history.push({ ...record, id, deviceId: this.deviceId, recordedAt: Date.now() });
      this.sharedProgress[historyKey] = history.slice(-200);
      this.invalidateSharedProgressCache();
      this.persistSharedProgress();
      if (this.isConnected && this.sharedProgressKeyValue) {
        this.send({ cmd: 'Set', key: this.sharedProgressKeyValue, default: {}, want_reply: false,
          operations: [{ operation: 'update', value: { [historyKey]: this.sharedProgress[historyKey] } }] });
      }
      this.emit('progress', this.getSharedProgress(), { source: 'local' });
    }

    createServerHint(location, worldPlayer) {
      const id = Number(location), player = Number(worldPlayer);
      if (!this.isConnected || !Number.isSafeInteger(id) || !Number.isSafeInteger(player)) return false;
      // Hint status 30 is HINT_PRIORITY. 'player' identifies the world containing
      // the hinted location; the server verifies it contains an item for this slot.
      this.send({ cmd: 'CreateHints', locations: [id], player, status: 30 });
      return true;
    }

    addCoinHint(hint) {
      if (!hint || !Number.isSafeInteger(Number(hint.player)) || !Number.isSafeInteger(Number(hint.location))) return false;
      this.sharedProgress = this.sharedProgress || {};
      const listKey = '_coin_hints_' + this.deviceId;
      const key = String(Number(hint.player)) + ':' + String(Number(hint.location));
      const entries = new Map((Array.isArray(this.sharedProgress[listKey]) ? this.sharedProgress[listKey] : [])
        .filter(item => item && Number.isSafeInteger(Number(item.player)) && Number.isSafeInteger(Number(item.location)))
        .map(item => [String(item.player) + ':' + String(item.location), item]));
      if (entries.has(key)) return false;
      const record = { ...hint, player: Number(hint.player), location: Number(hint.location), deviceId: this.deviceId, createdAt: Date.now() };
      entries.set(key, record);
      this.sharedProgress[listKey] = Array.from(entries.values()).slice(-500);
      this.persistSharedProgress();
      if (this.isConnected && this.sharedProgressKeyValue) {
        this.send({ cmd: 'Set', key: this.sharedProgressKeyValue, default: {}, want_reply: false,
          operations: [{ operation: 'update', value: { [listKey]: this.sharedProgress[listKey] } }] });
      }
      this.invalidateSharedProgressCache();
      this.emit('progress', this.getSharedProgress(), { source: 'local' });
      return true;
    }

    on_SetReply(p) {
      this.emit('storageReply', p);
      if (p.key !== this.hintsKeyValue) return;
      const value = p.value;
      this.serverHints = Array.isArray(value) ? value.slice()
        : Array.isArray(value && value.hints) ? value.hints.slice() : [];
      this.emit('hints', this.serverHints);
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
        this.acknowledgeChecks(this.checked);
        this.emit('checked', this.checked);
      }
      if (p.players) this.players = p.players;
    }

    on_PrintJSON(p) {
      const text = (p.data || []).map((part) => this.renderPart(part)).join('');
      if (p.type === 'Hint' && p.item && Number.isSafeInteger(Number(p.item.location))) {
        this.serverHints.push({ receiving_player: p.receiving, finding_player: p.item.player,
          location: p.item.location, found: !!p.found, status: 30 });
        if (this.serverHints.length > 500) this.serverHints.shift();

        // CreateHints is an official server-side record, but the AP server only
        // sends Hint PrintJSON to receiving/finding slots. Mirror its exact
        // server-rendered wording through normal room chat for every player.
        const listKey = '_coin_hints_' + this.deviceId;
        // Both the receiving player and the finding player may receive the
        // official Hint packet. Suppress their later room-chat echo.
        if (text) this.recentHintMessages.set(text, Date.now());
        const purchases = this.sharedProgress && Array.isArray(this.sharedProgress[listKey])
          ? this.sharedProgress[listKey] : [];
        const purchase = purchases.find(hint => hint
          && Number(hint.player) === Number(p.item.player)
          && Number(hint.location) === Number(p.item.location));
        if (Number(p.receiving) === Number(this.slot) && purchase && !purchase.announced && text) {
          purchase.announced = true;
          this.persistSharedProgress();
          this.scheduleSharedProgressWrite({ [listKey]: purchases });
          this.say(text);
        }
      }
      // Concerned slots receive the actual Hint event. When the same standard
      // wording is echoed globally as Chat, suppress the duplicate locally.
      if (p.type === 'Chat' && p.message && this.recentHintMessages.has(p.message)) {
        const createdAt = this.recentHintMessages.get(p.message);
        this.recentHintMessages.delete(p.message);
        if (Date.now() - createdAt < 10000) return;
      }
      for (const [message, createdAt] of this.recentHintMessages) {
        if (Date.now() - createdAt > 10000) this.recentHintMessages.delete(message);
      }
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

    readPendingChecks() {
      try { return new Set(JSON.parse(LS.getItem(this.queueKey()) || '[]')); }
      catch (_) { return new Set(); }
    }

    writePendingChecks(set) {
      const ids = Array.from(set || []);
      if (ids.length) LS.setItem(this.queueKey(), JSON.stringify(ids));
      else LS.removeItem(this.queueKey());
    }

    acknowledgeChecks(confirmed) {
      const pending = this.readPendingChecks();
      for (const id of confirmed || []) pending.delete(id);
      this.writePendingChecks(pending);
    }

    /** Sends checks but keeps them durable until the server confirms them. */
    sendChecks(ids) {
      const pending = this.readPendingChecks();
      const fresh = ids.filter((id) => id !== undefined && !this.checked.has(id) && !pending.has(id));
      if (!fresh.length) return 0;
      fresh.forEach((id) => pending.add(id));
      this.writePendingChecks(pending);
      this.emit('queuedChecks', fresh);
      if (this.isConnected) this.send({ cmd: 'LocationChecks', locations: fresh });
      return fresh.length;
    }

    flushQueue() {
      LS.removeItem('scudap.pendingChecks'); // legacy unscoped queue cannot be attributed safely
      const pending = this.readPendingChecks();
      for (const id of Array.from(pending)) {
        if (!this.missing.has(id) || this.checked.has(id)) pending.delete(id);
      }
      this.writePendingChecks(pending);
      const valid = Array.from(pending).filter((id) => this.missing.has(id));
      if (valid.length && this.isConnected) this.send({ cmd: 'LocationChecks', locations: valid });
    }

    sendGoal() { this.send({ cmd: 'StatusUpdate', status: CLIENT_GOAL }); }
    say(text) { this.send({ cmd: 'Say', text }); }
  }

  window.ScudAP.client = new APClient();
  if (typeof document !== 'undefined' && document.dispatchEvent) document.dispatchEvent(new Event('scudclientready'));
  window.ScudAP.APClient = APClient;
})();

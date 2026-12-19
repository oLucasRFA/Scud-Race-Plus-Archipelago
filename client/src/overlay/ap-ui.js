/*
 * ap-ui.js — Archipelago panel on top of the game (Shadow DOM, no dependencies).
 *
 * F9 opens/closes the panel. Tabs:
 *   Connection · server/slot/password, status, goal progress
 *   Items      · Scud Coins (hints) and what is unlocked/locked
 *   Manual     · report a race by hand (while memory is not mapped)
 *   Log        · server messages + chat
 *   Memory     · engine diagnostics, scanner and address mapping (developer tool)
 *
 * The Shadow DOM isolates our styles from the game's CSS and vice versa.
 */
(function () {
  'use strict';

  const D = window.ScudAPData;
  const ScudAP = window.ScudAP;
  const client = ScudAP.client;
  const game = ScudAP.game;
  const mem = ScudAP.mem;
  const LS = window.localStorage;

  // Tooltips for each memory field (shown in the Memory tab).
  const FIELD_HELP = {
    courseCursor: 'Index of the highlighted course on the selection screen',
    carCursor: 'Index of the highlighted car on the selection screen',
    carVariant: 'Optional: hidden vehicle flag (Start held)',
    transmissionCursor: 'Highlighted transmission (Automatic/Manual) on the selection screen',
    selecting: 'Selection menu active (cursor locks enabled)',
    inRace: '≠ 0 while the race is running',
    finishedFlag: '≠ 0 when the player crosses the line on the final lap',
    finishPosition: "Player's final position",
    currentPosition: 'Live rank among up to 40 cars',
    overtakeCounter: 'Optional cumulative pass count',
    currentLap: 'Lap index (zero-based in the bundled map)',
  };
  const FIELDS = Object.keys(FIELD_HELP);
  const TYPES = ['u8', 'u16be', 'u16le', 'u32be', 'u32le', 'i8', 'i16be', 'i16le', 'i32be', 'i32le', 'f32be', 'f32le'];

  // ---------------------------------------------------------------------------
  // Structure
  // ---------------------------------------------------------------------------
  const host = document.createElement('div');
  host.id = 'scudap-host';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
<style>
  :host { all: initial; }
  * { box-sizing: border-box; font-family: "Segoe UI", system-ui, sans-serif; }
  .panel { position: fixed; top: 12px; right: 12px; width: 420px; max-width: calc(100vw - 24px);
    max-height: calc(100vh - 24px); display: none; flex-direction: column; z-index: 2147483646;
    background: rgba(14,16,24,.95); color: #e8ecf3; border: 1px solid #ff6a00; border-radius: 10px;
    box-shadow: 0 10px 40px rgba(0,0,0,.6); font-size: 13px; }
  .panel.open { display: flex; }
  header { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 1px solid #2a2f3d; }
  header b { color: #ff8c2a; letter-spacing: .5px; }
  header .dot { width: 9px; height: 9px; border-radius: 50%; background: #888; }
  header .dot.on { background: #3ddc84; } header .dot.wait { background: #ffc107; }
  header .sp { flex: 1; } header small { color: #9aa3b5; }
  nav { display: flex; border-bottom: 1px solid #2a2f3d; }
  nav button { flex: 1; background: none; border: 0; color: #9aa3b5; padding: 7px 2px; cursor: pointer; font-size: 12px; }
  nav button.active { color: #fff; box-shadow: inset 0 -2px 0 #ff6a00; }
  .tab { display: none; padding: 10px; overflow: auto; }
  .tab.active { display: block; }
  label { display: block; margin: 6px 0 2px; color: #b8c0d0; font-size: 12px; }
  input, select, textarea { width: 100%; background: #1b2030; color: #fff; border: 1px solid #39405a;
    border-radius: 6px; padding: 6px 8px; font-size: 13px; }
  input:focus, select:focus, textarea:focus, button:focus-visible { outline: 2px solid #ff8c2a; outline-offset: 1px; }
  .row { display: flex; gap: 6px; align-items: center; } .row > * { flex: 1; }
  button.btn { background: #ff6a00; color: #111; border: 0; border-radius: 6px; padding: 7px 10px; font-weight: 600; cursor: pointer; margin-top: 8px; }
  button.btn.sec { background: #2c3347; color: #e8ecf3; }
  button.btn.small { padding: 3px 7px; margin: 0; font-size: 11px; }
  button.btn:disabled { opacity: .5; cursor: default; }
  .muted { color: #8f98ab; font-size: 12px; } .ok { color: #3ddc84; } .bad { color: #ff5c5c; } .warn { color: #ffc107; }
  ul.list { list-style: none; margin: 4px 0 10px; padding: 0; }
  ul.list li { padding: 3px 0; border-bottom: 1px dashed #2a2f3d; display: flex; justify-content: space-between; gap: 6px; }
  h4 { margin: 10px 0 4px; color: #ff8c2a; font-size: 12px; text-transform: uppercase; letter-spacing: .6px; }
  .log { font-family: Consolas, monospace; font-size: 12px; white-space: pre-wrap; max-height: 300px; overflow: auto; background: #0b0d14; padding: 6px; border-radius: 6px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  td, th { padding: 3px 4px; border-bottom: 1px solid #262b39; text-align: left; vertical-align: middle; }
  code { font-family: Consolas, monospace; color: #9fd3ff; }
  .grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .toasts { position: fixed; top: 14px; left: 50%; transform: translateX(-50%); z-index: 2147483647;
    display: flex; flex-direction: column; gap: 6px; align-items: center; pointer-events: none; width: min(560px, 92vw); }
  .toast { pointer-events: none; padding: 9px 14px; border-radius: 8px; background: rgba(20,22,32,.95); color: #fff;
    border-left: 5px solid #5aa9ff; font-size: 15px; font-weight: 600; box-shadow: 0 6px 24px rgba(0,0,0,.5);
    animation: in .25s ease-out; max-width: 100%; }
  .toast.unlock { border-color: #3ddc84; } .toast.warn { border-color: #ffc107; } .toast.success { border-color: #ff8c2a; }
  .toast.goal { border-color: #ffd700; font-size: 18px; }
  .toast.out { opacity: 0; transition: opacity .4s; }
  @keyframes in { from { transform: translateY(-10px); opacity: 0; } to { transform: none; opacity: 1; } }
  .hint { position: fixed; bottom: 8px; right: 10px; z-index: 2147483645; color: rgba(255,255,255,.45);
    font-size: 11px; pointer-events: none; }
</style>
<div class="toasts" aria-live="polite"></div>
<div class="hint">F9 · Archipelago</div>
<section class="panel" role="dialog" aria-label="Archipelago panel">
  <header><span class="dot" id="dot"></span><b>ARCHIPELAGO</b><small id="hdrStatus">disconnected</small><span class="sp"></span>
    <button class="btn small sec" id="closeBtn" type="button" aria-label="Close panel">✕</button></header>
  <nav>
    <button type="button" data-tab="conn" class="active">Connection</button>
    <button type="button" data-tab="items">Items</button>
    <button type="button" data-tab="manual">Manual</button>
    <button type="button" data-tab="log">Log</button>
    <button type="button" data-tab="mem">Memory</button>
  </nav>

  <div class="tab active" data-tab="conn">
    <label for="server">Server</label><input id="server" placeholder="archipelago.gg:38281" autocomplete="off">
    <label for="slot">Slot name</label><input id="slot" autocomplete="off">
    <label for="pass">Password (optional)</label><input id="pass" type="password" autocomplete="off">
    <div class="row"><button class="btn" id="connectBtn" type="button">Connect</button>
      <button class="btn sec" id="disconnectBtn" type="button">Disconnect</button></div>
    <h4>Status</h4><div id="connInfo" class="muted">—</div>
    <h4>ScudRaceAP v${ScudAP.version || '?'} · Game integration</h4><div id="capsInfo" class="muted">—</div>
    <div id="raceStatus" class="muted"></div>
  </div>

  <div class="tab" data-tab="items">
    <div id="coinBox" style="display:none">
      <h4>🪙 Scud Coins</h4>
      <div id="coinInfo" class="muted"></div>
      <div class="row"><button class="btn" id="coinHintBtn" type="button">Use coins for a hint</button></div>
      <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="coinShare" style="width:auto" checked>
        Share the hint in the server chat (so the other player knows)</label>
      <ul class="list" id="coinHintList"></ul>
    </div>
    <div id="itemsBox" class="muted">Connect to see your items.</div>
  </div>

  <div class="tab" data-tab="manual">
    <p class="muted">Use this while automatic detection (memory mode) is not configured.
      Honour system: only report races you actually finished.</p>
    <label for="mVariant">Course</label><select id="mVariant"></select>
    <label for="mCar">Vehicle</label><select id="mCar"></select>
    <label for="mTrans">Transmission</label><select id="mTrans"></select>
    <label for="mPos">Final position</label><input id="mPos" type="number" min="1" max="40" value="1">
    <button class="btn" id="mSend" type="button">Report race</button>
    <div id="mResult" class="muted" aria-live="polite"></div>
  </div>

  <div class="tab" data-tab="log">
    <div class="log" id="logBox"></div>
    <div class="row" style="margin-top:6px"><input id="sayInput" placeholder="Message / command (!hint ...)">
      <button class="btn small" id="sayBtn" type="button" style="flex:0 0 auto">Send</button></div>
  </div>

  <div class="tab" data-tab="mem">
    <h4>Engine</h4><div id="engineInfo" class="muted">—</div>
    <div id="memStatus" class="muted"></div>
    <h4>Mapped fields</h4><table id="fieldTable"></table>

    <h4>Guided finder</h4>
    <div class="muted" id="gfHint"></div>
    <select id="gfTarget" aria-label="What to find" style="margin-top:6px"></select>
    <div class="row" style="margin-top:6px"><select id="gfOption" aria-label="Option on screen right now"></select>
      <button class="btn small" id="gfCapture" type="button" style="flex:0 0 auto">Capture</button>
      <button class="btn small sec" id="gfUndo" type="button" style="flex:0 0 auto">Undo</button>
      <button class="btn small sec" id="gfReset" type="button" style="flex:0 0 auto">Clear saved</button></div>
    <div id="gfInfo" class="muted" aria-live="polite" style="margin-top:6px"></div>
    <table id="gfResults"></table>
    <h4>Map values</h4>
    <div class="muted">On the selection screen, highlight a course/car/transmission and assign the current value.</div>
    <div class="row"><span>Course = <code id="curCourseVal">?</code></span><select id="mapCourseSel"></select>
      <button class="btn small" id="mapCourseBtn" type="button" style="flex:0 0 auto">Map</button></div>
    <div class="row" style="margin-top:4px"><span>Car = <code id="curCarVal">?</code></span><select id="mapCarSel"></select>
      <button class="btn small" id="mapCarBtn" type="button" style="flex:0 0 auto">Map</button></div>
    <div class="row" style="margin-top:4px"><span>Transmission = <code id="curTransVal">?</code></span><select id="mapTransSel"></select>
      <button class="btn small" id="mapTransBtn" type="button" style="flex:0 0 auto">Map</button></div>
    <div class="muted" id="mapsInfo"></div>

    <h4>Scanner</h4>
    <div class="grid3">
      <select id="scRegion" aria-label="Region"><option value="ram">Arcade RAM</option><option value="heap">Whole heap</option></select>
      <select id="scType" aria-label="Type"></select>
      <input id="scValue" placeholder="value, e.g. 2" aria-label="Value">
      <input id="scStart" placeholder="start (hex)" aria-label="Start">
      <input id="scEnd" placeholder="end (hex)" aria-label="End">
      <button class="btn small" id="scFirst" type="button">New scan =</button>
      <button class="btn small sec" id="scSnap" type="button">Snapshot</button>
      <button class="btn small sec" id="scReset" type="button">Reset</button>
      <button class="btn small sec" data-next="eq" type="button">= value</button>
      <button class="btn small sec" data-next="neq" type="button">≠ value</button>
      <button class="btn small sec" data-next="changed" type="button">changed</button>
      <button class="btn small sec" data-next="unchanged" type="button">unchanged</button>
      <button class="btn small sec" data-next="inc" type="button">increased</button>
      <button class="btn small sec" data-next="dec" type="button">decreased</button>
    </div>
    <div id="scInfo" class="muted" aria-live="polite" style="margin-top:6px"></div>
    <table id="scResults"></table>

    <h4>Addresses file</h4>
    <div class="row"><button class="btn small" id="addrSave" type="button">Save</button>
      <button class="btn small sec" id="addrExport" type="button">Export</button>
      <button class="btn small sec" id="addrImport" type="button">Import</button></div>
    <textarea id="addrText" rows="4" placeholder="Paste an addresses.json here and click Import" style="margin-top:6px"></textarea>
  </div>
</section>`;

  // Small helpers
  const $ = (id) => root.getElementById(id);
  const panel = root.querySelector('.panel');
  const toastsEl = root.querySelector('.toasts');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hex = (n) => `0x${Number(n).toString(16).toUpperCase()}`;
  /** Parses decimal or 0x-prefixed numbers; undefined if empty/invalid. */
  const parseNum = (s) => {
    const t = String(s || '').trim();
    if (!t) return undefined;
    const n = /^0x/i.test(t) ? parseInt(t, 16) : Number(t);
    return Number.isFinite(n) ? n : undefined;
  };
  /** Parses a hex offset (with or without 0x); undefined if empty/invalid. */
  const parseHex = (s) => {
    const t = String(s || '').trim();
    if (!t) return undefined;
    const n = parseInt(t.replace(/^0x/i, ''), 16);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };
  $('scType').innerHTML = TYPES.map((t) => `<option>${t}</option>`).join('');

  function mount() { (document.body || document.documentElement).appendChild(host); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

  // ---------------------------------------------------------------------------
  // Public UI API
  // ---------------------------------------------------------------------------
  let activeTab = 'conn';
  const logLines = [];

  const ui = {
    toggle(force) {
      const open = typeof force === 'boolean' ? force : !panel.classList.contains('open');
      panel.classList.toggle('open', open);
      if (open) { ui.refresh(); if (activeTab === 'conn' && !client.isConnected) $('slot').focus(); }
      else if (root.activeElement) root.activeElement.blur(); // give the keyboard back to the game
    },
    toast(text, kind = 'info') {
      const el = document.createElement('div');
      el.className = `toast ${kind}`;
      el.textContent = text;
      toastsEl.appendChild(el);
      while (toastsEl.children.length > 5) toastsEl.firstChild.remove(); // keep at most 5
      const ms = kind === 'goal' ? 9000 : 4500;
      setTimeout(() => el.classList.add('out'), ms);
      setTimeout(() => el.remove(), ms + 500);
    },
    log(text) {
      const t = new Date().toLocaleTimeString();
      logLines.push(`[${t}] ${text}`);
      if (logLines.length > 300) logLines.shift();
      const box = $('logBox');
      const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 20;
      box.textContent = logLines.join('\n');
      if (atBottom) box.scrollTop = box.scrollHeight; // auto-scroll only if already at the bottom
    },
    /** True when the Memory tab is visible (enables live polling). */
    wantsLive: () => panel.classList.contains('open') && activeTab === 'mem',
    refresh() {
      renderHeader();
      renderConn();
      renderItems();
      renderManualOptions();
      renderMemStatic();
    },
  };
  ScudAP.ui = ui;

  // Keyboard (see ap-inject.js)
  ScudAP.isOverlayEvent = (e) => e.composedPath().includes(host) || (panel.classList.contains('open') && !!root.activeElement);
  ScudAP.onGlobalKey = (e) => {
    if (e.key === 'F9' && !e.repeat) { ui.toggle(); return true; }
    return false;
  };
  ScudAP.onOverlayKey = (e) => {
    if (e.key === 'Escape') { ui.toggle(false); return; }
    if (e.key !== 'Enter') return;
    const id = root.activeElement && root.activeElement.id;
    if (id === 'server' || id === 'slot' || id === 'pass') doConnect();
    if (id === 'sayInput') doSay();
  };

  // ---------------------------------------------------------------------------
  // Tabs
  // ---------------------------------------------------------------------------
  root.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => {
    activeTab = b.dataset.tab;
    root.querySelectorAll('nav button').forEach((x) => x.classList.toggle('active', x === b));
    root.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === activeTab));
    ui.refresh();
  }));
  $('closeBtn').addEventListener('click', () => ui.toggle(false));

  // ---------------------------------------------------------------------------
  // Connection
  // ---------------------------------------------------------------------------
  // Pre-fill with the last used server/slot (the password is never stored).
  try {
    const last = JSON.parse(LS.getItem('scudap.lastConnection') || '{}');
    $('server').value = last.server || 'archipelago.gg:38281';
    $('slot').value = last.slot || '';
  } catch (_) { /* */ }

  function doConnect() {
    const slot = $('slot').value.trim();
    if (!slot) { ui.toast('Enter the slot name.', 'warn'); $('slot').focus(); return; }
    client.connect({ server: $('server').value, slot, password: $('pass').value });
  }
  $('connectBtn').addEventListener('click', doConnect);
  $('disconnectBtn').addEventListener('click', () => client.disconnect());

  function renderHeader() {
    const st = client.state;
    $('hdrStatus').textContent = st;
    $('dot').className = `dot ${st === 'connected' ? 'on' : (/…/.test(st) ? 'wait' : '')}`;
  }

  function renderConn() {
    if (client.isConnected) {
      const s = client.slotData || {};
      const g = game.goalProgress();
      $('connInfo').innerHTML = `<span class="ok">Connected</span> as <b>${esc(client.playerName(client.slot))}</b><br>
        Goal: <b>${esc(s.goal)}</b> — ${esc(g.text)} ${g.done ? '🏆' : ''}<br>
        ${g.detail ? `<span class="muted">${esc(g.detail)}</span><br>` : ''}
        Checks: ${client.checked.size}/${client.checked.size + client.missing.size}`;
    } else {
      $('connInfo').textContent = client.state;
    }
    const caps = game.capabilities();
    const yes = (b) => (b ? '<span class="ok">active</span>' : '<span class="warn">not mapped</span>');
    const rev = game.engineReverse();
    $('capsInfo').innerHTML = `Lock courses: ${yes(caps.lockCourses)} · Lock cars: ${yes(caps.lockCars)}<br>
      Lock transmission: ${yes(caps.lockTransmission)}<br>
      Automatic race detection: ${yes(caps.autoRace)}<br>
      Session direction: <b>${rev === null ? 'not started' : rev ? 'Reverse' : 'Forward'}</b>
      · Reverse ${game.reverseAllowed() ? '<span class="ok">allowed</span>' : '<span class="warn">locked</span>'}<br>
      <span class="muted">Addresses: ${esc(game.addressesSource)}${game.memoryError ? ` · <span class="bad">${esc(game.memoryError)}</span>` : ''}</span>`;
    $('raceStatus').textContent = game.raceStatus();
  }
  setInterval(() => {
    if (activeTab === 'conn' && panel.classList.contains('open')) renderConn();
  }, 500);

  client.on('status', () => { renderHeader(); renderConn(); });
  client.on('connected', () => { ui.refresh(); ui.toast('✅ Connected to Archipelago', 'success'); });
  client.on('refused', (errs) => { ui.toast(`Connection refused: ${errs.join(', ')}`, 'warn'); ui.log(`Refused: ${errs.join(', ')}`); });
  client.on('print', ({ text, data }) => {
    ui.log(text);
    // Notify when YOU sent an item to another player.
    if (data.type === 'ItemSend' && data.item && data.item.player === client.slot && data.receiving !== client.slot) {
      ui.toast(`📦 ${text}`, 'success');
    }
  });

  // ---------------------------------------------------------------------------
  // Items
  // ---------------------------------------------------------------------------
  function renderItems() {
    if (!client.isConnected) { $('itemsBox').textContent = 'Connect to see your items.'; renderCoins(); return; }
    const s = client.slotData || {};
    const mark = (ok) => (ok ? '<span class="ok">🔓</span>' : '<span class="bad">🔒</span>');
    const courseRows = (s.variants || []).map((v) => {
      const p = D.parseVariant(v);
      return `<li><span>${esc(v)}</span>${mark(game.courseUnlocked(p.course, p.reverse))}</li>`;
    }).join('');
    const carRows = D.GT_CARS.map((c) => `<li><span>${esc(c)}</span>${mark(game.carUnlocked(c))}</li>`).join('');
    const hidden = (s.courses || []).includes(D.SUPER_BEGINNER)
      ? D.HIDDEN_VEHICLES.map((c) => `<li><span>${esc(c)} <small class="muted">(Super Beginner only)</small></span>${mark(game.carUnlocked(c))}</li>`).join('')
      : '<li class="muted">Super Beginner disabled</li>';
    const transRows = game.transmissionRandomized()
      ? D.TRANSMISSIONS.map((t) => `<li><span>${esc(t)}</span>${mark(game.transmissionUnlocked(t))}</li>`).join('')
      : '<li class="muted">Not randomized — both always available</li>';
    // Count filler items by name (Scud Coins have their own box).
    const filler = {};
    client.items.forEach((it) => { const n = client.itemName(it.item); if (D.FILLER_ITEMS.includes(n) && n !== 'Scud Coin') filler[n] = (filler[n] || 0) + 1; });
    const fillerRows = Object.entries(filler).map(([n, c]) => `<li><span>${esc(n)}</span><span>×${c}</span></li>`).join('') || '<li class="muted">none</li>';
    $('itemsBox').innerHTML = `<h4>Courses</h4><ul class="list">${courseRows}</ul>
      <h4>GT cars</h4><ul class="list">${carRows}</ul>
      <h4>Hidden vehicles</h4><ul class="list">${hidden}</ul>
      <h4>Transmissions</h4><ul class="list">${transRows}</ul>
      ${s.goal === 'trophy_hunt' ? `<h4>🏆 Trophy Pieces</h4><ul class="list"><li><span>Collected</span>
        <b>${game.trophyCount()}/${s.trophy_pieces_required}</b></li></ul>` : ''}
      <h4>Collectibles</h4><ul class="list">${fillerRows}</ul>`;
    renderCoins();
  }

  function renderCoins() {
    const box = $('coinBox');
    box.style.display = client.isConnected ? '' : 'none';
    if (!client.isConnected) return;
    const st = game.coinStatus();
    const remaining = game.hintsRemaining();
    $('coinInfo').innerHTML = `Owned: <b>${st.owned}</b> · Spent: ${st.spent} · Cost: ${st.perHint} per hint<br>
      Hints available now: <b>${st.available}</b> (${st.progress}/${st.perHint} toward the next) · Items left to hint: ${remaining}`;
    $('coinHintBtn').disabled = st.available < 1 || remaining < 1;
    const hints = game.coinHints();
    $('coinHintList').innerHTML = hints.length
      ? hints.map((h) => `<li><span>💡 ${esc(h.text)}</span>${game.has(h.item) ? '<span class="ok">✔</span>' : ''}</li>`).join('')
      : '<li class="muted">No hints bought yet</li>';
  }
  $('coinHintBtn').addEventListener('click', () => {
    const r = game.useCoinHint({ share: $('coinShare').checked });
    if (!r.ok) ui.toast(r.error, 'warn');
  });

  // ---------------------------------------------------------------------------
  // Manual
  // ---------------------------------------------------------------------------
  // Rebuilds <select> options only when they actually change (keeps the selection).
  function fillSelect(sel, values, label) {
    const prev = sel.value;
    const html = values.map((v) => `<option value="${esc(v)}">${esc(label(v))}</option>`).join('');
    if (sel.innerHTML !== html) { sel.innerHTML = html; if (values.includes(prev)) sel.value = prev; }
  }

  function renderManualOptions() {
    const s = client.slotData || {};
    const on = client.isConnected;
    fillSelect($('mVariant'), s.variants || D.COURSES, (v) => {
      const p = D.parseVariant(v);
      return (on && game.courseUnlocked(p.course, p.reverse) ? '' : '🔒 ') + v;
    });
    renderManualCars();
    fillSelect($('mTrans'), D.TRANSMISSIONS, (t) => (on && game.transmissionUnlocked(t) ? '' : '🔒 ') + t);
    // Transmission off and no Final Boss: it does not matter for checks.
    $('mTrans').disabled = on && !game.transmissionNeeded();
  }
  function renderManualCars() {
    const v = $('mVariant').value;
    const course = v ? D.parseVariant(v).course : null;
    const cars = course ? D.carsAllowedOn(course) : D.GT_CARS;
    fillSelect($('mCar'), cars, (c) => (client.isConnected && game.carUnlocked(c, course) ? '' : '🔒 ') + c);
  }
  $('mVariant').addEventListener('change', renderManualCars);
  $('mSend').addEventListener('click', () => {
    const r = game.reportRace({
      variant: $('mVariant').value, car: $('mCar').value,
      transmission: $('mTrans').disabled ? undefined : $('mTrans').value,
      position: $('mPos').value, source: 'manual',
    });
    $('mResult').innerHTML = r.error ? `<span class="warn">${esc(r.error)}</span>` : `${r.sent} check(s) sent.`;
  });

  // ---------------------------------------------------------------------------
  // Log / chat
  // ---------------------------------------------------------------------------
  function doSay() {
    const t = $('sayInput').value.trim();
    if (!t) return;
    if (!client.isConnected) { ui.toast('Not connected.', 'warn'); return; }
    client.say(t);
    $('sayInput').value = '';
  }
  $('sayBtn').addEventListener('click', doSay);

  // ---------------------------------------------------------------------------
  // Memory: engine diagnostics, fields, value mapping, scanner
  // ---------------------------------------------------------------------------
  let lastResults = [];
  const fieldDesc = (f) => (f ? `<code>${esc(f.base)}+${hex(f.offset)} ${esc(f.type)}${f.activeValues ? ' in [' + f.activeValues.join(', ') + ']' : ''}</code>` : '<span class="muted">—</span>');

  /** Renders the static parts of the Memory tab (fields and value maps). */
  function renderMemStatic() {
    if (activeTab !== 'mem' || !game.addresses) return;
    const a = game.addresses;
    $('fieldTable').innerHTML = `<tr><th>Field</th><th>Address</th><th>Value</th><th></th></tr>` + FIELDS.map((name) => `
      <tr title="${esc(FIELD_HELP[name])}"><td>${name}</td><td>${fieldDesc(a.fields[name])}</td>
      <td><code data-live="${name}">?</code></td>
      <td>${a.fields[name] ? `<button class="btn small sec" type="button" data-clear="${name}">clear</button>` : ''}</td></tr>`).join('');
    fillSelect($('mapCourseSel'), D.COURSES, (c) => c);
    fillSelect($('mapCarSel'), D.GT_CARS.concat(D.HIDDEN_VEHICLES), (c) => c);
    fillSelect($('mapTransSel'), D.TRANSMISSIONS, (t) => t);
    const fmt = (obj) => Object.entries(obj).map(([k, v]) => `${esc(k)}→${esc(v)}`).join(', ') || '—';
    $('mapsInfo').innerHTML = `Courses: ${fmt(a.courseValues)}<br>Cars: ${fmt(a.carValues)}<br>Transmissions: ${fmt(a.transmissionValues)}`;
    $('memStatus').innerHTML = `Addresses: ${esc(game.addressesSource)} · reference game build <code>${esc(a.gameRef || '?')}</code>
      ${game.memoryError ? `<br><span class="bad">${esc(game.memoryError)}</span>` : ''}`;
  }

  /** Live values and engine diagnostics (4×/s) while the Memory tab is open. */
  function renderLive() {
    if (!ui.wantsLive() || !game.addresses) return;
    const info = mem.info();
    if (!info.ready) {
      $('engineInfo').innerHTML = '<span class="warn">Engine memory not captured yet: load the ROM and start a session.</span>';
    } else {
      const p = mem.phase(), env = info.env || {};
      const phaseText = p ? (p.valid ? `valid · phase ${p.phase} · racing ${p.racing} · attract byte ${p.attractByte}` : 'not reported (0)') : '—';
      $('engineInfo').innerHTML = `RAM at <code>${hex(info.ram)}</code> · ${(info.ramSize / 1048576).toFixed(1)} MiB scanned (assumed 8 MiB) · heap ${(info.heapSize / 1048576).toFixed(0)} MiB<br>
        Field counter: <code>${p ? p.field : '?'}</code> · session: ${env.DAYTO_REVERSE === undefined ? 'not started' : `reverse=${esc(env.DAYTO_REVERSE)}, secret cars=${esc(env.DAYTO_SECRET_CARS)}`}<br>
        Link phase (ctl 20): ${phaseText}<br>
        Engine "racing" reports: ${info.racingEvents ? `${info.racingEvents} (last: ${info.racing ? 'racing' : 'not racing'})` : 'none yet'}`;
    }
    root.querySelectorAll('[data-live]').forEach((el) => {
      const v = game.live[el.dataset.live];
      el.textContent = v === undefined || v === null ? '?' : String(v);
    });
    $('curCourseVal').textContent = game.live.courseCursor ?? '?';
    const carKey = game.addresses.fields.carVariant ? `${game.live.carCursor}:${game.live.carVariant}` : game.live.carCursor;
    $('curCarVal').textContent = carKey ?? '?';
    $('curTransVal').textContent = game.live.transmissionCursor ?? '?';
  }
  setInterval(renderLive, 250);

  $('fieldTable').addEventListener('click', (e) => {
    const name = e.target.dataset && e.target.dataset.clear;
    if (!name) return;
    game.addresses.fields[name] = null;
    renderMemStatic();
  });

  function mapValue(fieldName, sel, target, key) {
    const v = game.live[fieldName];
    if (v === undefined || v === null) { ui.toast(`Map the ${fieldName} field first.`, 'warn'); return; }
    game.addresses[target][key ? key(v) : String(v)] = sel.value;
    renderMemStatic();
  }
  $('mapCourseBtn').addEventListener('click', () => mapValue('courseCursor', $('mapCourseSel'), 'courseValues'));
  $('mapCarBtn').addEventListener('click', () => mapValue('carCursor', $('mapCarSel'), 'carValues',
    (v) => (game.addresses.fields.carVariant ? `${v}:${game.live.carVariant}` : String(v))));
  $('mapTransBtn').addEventListener('click', () => mapValue('transmissionCursor', $('mapTransSel'), 'transmissionValues'));

  // --- Guided finder (ap-finder.js) ---
  // Put the game in a known state, say which one, press Capture. The finder keeps
  // only the RAM bytes that behave like the field. "Use" maps it and saves.
  const finder = ScudAP.finder;
  let gfRows = [];
  const gfTestStep = {};

  async function gfSelectTarget() {
    const key = $('gfTarget').value;
    const t = finder.TARGETS[key];
    ['gfCapture', 'gfUndo', 'gfReset', 'gfTarget'].forEach((id) => { $(id).disabled = true; });
    $('gfInfo').textContent = 'Loading saved captures…';
    $('gfOption').innerHTML = t.options.map((o, i) => `<option value="${i}">${esc(o)}</option>`).join('');
    $('gfHint').textContent = t.hint;
    try {
      if (game.ready) await game.ready;
      if (window.navigator.storage && window.navigator.storage.persist) {
        try { await window.navigator.storage.persist(); } catch (_) { /* Chromium may deny persistent quota. */ }
      }
      await finder.begin(key);
      gfRender();
    } catch (e) {
      $('gfInfo').textContent = `Could not restore saved captures: ${e.message}. Existing data was not intentionally cleared.`;
      ui.toast(e.message, 'warn');
    } finally {
      ['gfCapture', 'gfUndo', 'gfReset', 'gfTarget'].forEach((id) => { $(id).disabled = false; });
    }
  }

  function gfRender() {
    const s = finder.session;
    if (!s) return;
    const t = s.target, r = s.last, counts = finder.counts();
    if (s.loading) { $('gfInfo').textContent = 'Loading saved captures…'; return; }
    const captured = Object.keys(counts).map(Number).sort((a, b) => a - b).map((g) => `${esc(t.options[g])} ×${counts[g]}`).join(' · ');
    let msg = `Captured: ${captured || 'nothing yet'}. Saved automatically on this computer.`;
    if (!r) {
      msg += ` Capture at least ${t.min} different options.`;
    } else if (r.needMore) {
      msg += ` Capture ${r.needMore} more different option${r.needMore > 1 ? 's' : ''}.`;
    } else {
      msg += ` <b>${r.total}</b> byte${r.total === 1 ? '' : 's'} match${r.truncated ? ' (list truncated)' : ''}.`;
      if (r.total === 0) msg += ' <span class="warn">None: check that each name matched the game and nothing moved during Capture. Clear saved captures and try again.</span>';
      else if (!r.hasRepeat) msg += ' <span class="warn">Capture one option a second time to rule out timers.</span>';
      else if (r.total > 8) msg += ' Capture more options to narrow it down.';
      msg += `<br>Values follow the order: ${r.groups.map((g) => esc(t.options[g])).join(' · ')}.`;
    }
    $('gfInfo').innerHTML = msg;
    gfRows = r && !r.needMore ? r.candidates.slice(0, 15) : [];
    $('gfResults').innerHTML = gfRows.length
      ? `<tr><th>Offset</th><th>Values</th><th>Live</th><th></th></tr>` + gfRows.map((c, i) => `
        <tr><td><code>${hex(c.off)}</code>${c.copies ? `<br><span class="muted">+${c.copies} copies</span>` : ''}</td>
        <td>${c.vals.join(' · ')}</td><td><code data-gf-live="${i}">?</code>${c.tested === 'kept' ? '<br><span class="muted">stays when written</span>' : c.tested === 'reverted' ? '<br><span class="warn">game overwrites it</span>' : ''}</td>
        <td class="row"><button class="btn small" type="button" data-gf-use="${i}" style="flex:0 0 auto">Use</button>
        ${t.kind === 'values' ? `<button class="btn small sec" type="button" data-gf-test="${i}" style="flex:0 0 auto" title="Writes the next option's value there: the on-screen highlight should move">Test</button>` : ''}</td></tr>`).join('')
      : '';
  }

  /** Live value of each listed candidate, with the option it corresponds to. */
  function gfLive() {
    if (!ui.wantsLive() || !mem.ready() || !gfRows.length) return;
    const t = finder.session.target, groups = finder.session.last.groups;
    root.querySelectorAll('[data-gf-live]').forEach((el) => {
      const c = gfRows[Number(el.dataset.gfLive)];
      if (!c) return;
      try {
        const v = mem.read('ram', c.off, 'u8'), k = c.vals.indexOf(v);
        el.textContent = k >= 0 ? `${v} (${t.options[groups[k]]})` : String(v);
      } catch (_) { el.textContent = '?'; }
    });
  }
  setInterval(gfLive, 250);

  $('gfTarget').innerHTML = Object.entries(finder.TARGETS).map(([k, t]) => `<option value="${k}">${esc(t.label)}</option>`).join('');
  $('gfTarget').addEventListener('change', () => { gfSelectTarget(); });
  $('gfReset').addEventListener('click', async () => {
    const btn = $('gfReset'); btn.disabled = true;
    try { await finder.reset(); gfRender(); ui.toast('Captures for this field were cleared.', 'info'); }
    catch (e) { ui.toast(`Could not clear captures: ${e.message}`, 'warn'); }
    finally { btn.disabled = false; }
  });
  $('gfUndo').addEventListener('click', async () => {
    const btn = $('gfUndo'); btn.disabled = true;
    try { await finder.undo(); gfRender(); }
    catch (e) { ui.toast(`Undo could not be saved: ${e.message}`, 'warn'); }
    finally { btn.disabled = false; }
  });
  $('gfCapture').addEventListener('click', async () => {
    const btn = $('gfCapture'), label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Keep still…';
    $('gfTarget').disabled = true;
    try { await finder.capture(Number($('gfOption').value)); gfRender(); }
    catch (e) { ui.toast(e.message, 'warn'); }
    finally { btn.disabled = false; btn.textContent = label; $('gfTarget').disabled = false; }
  });
  $('gfResults').addEventListener('click', async (e) => {
    const d = e.target.dataset || {};
    if (d.gfTest !== undefined) {
      const i = Number(d.gfTest), c = gfRows[i];
      gfTestStep[i] = ((gfTestStep[i] ?? -1) + 1) % c.vals.length;
      try {
        const w = await finder.testWrite(c, gfTestStep[i]);
        ui.toast(w.kept
          ? `Wrote ${w.value} (${w.option}) at ${hex(c.off)} and it stayed. Did the highlight on the screen move? If not, this byte is not what the game reads.`
          : `Wrote ${w.value} (${w.option}) at ${hex(c.off)} but the game put ${w.after} back: it is a copy the game recomputes. Try another candidate.`, w.kept ? 'info' : 'warn');
        gfRender();
      } catch (err) { ui.toast(err.message, 'warn'); }
    } else if (d.gfUse !== undefined) {
      const c = gfRows[Number(d.gfUse)];
      const notes = finder.use(c, game);
      if (c.tested === 'reverted') notes.push('Test showed the game overwrites this byte: locks written there will not hold. Prefer a candidate that "stays when written".');
      renderMemStatic();
      try { await game.saveAddresses(); ui.toast(`${finder.session.target.field} = ram+${hex(c.off)} (u8). Mapped and saved.`, 'success'); renderConn(); }
      catch (err) { ui.toast(`Mapped, but saving failed: ${err.message}. Click Save.`, 'warn'); }
      notes.forEach((n) => ui.toast(n, 'warn'));
    }
  });
  gfSelectTarget();

  // --- Scanner (runs on the page thread: large scans take a moment) ---
  function scanArgs() {
    return {
      base: $('scRegion').value,
      type: $('scType').value,
      value: parseNum($('scValue').value),
      start: parseHex($('scStart').value) || 0,
      end: parseHex($('scEnd').value),
    };
  }
  function runScan(op, args) {
    if (!mem.ready()) {
    const i = mem.info();
    ui.toast(i.ready
       ? 'Arcade RAM pointer not reported yet (0x0). Start a session (ENTER ARCADE) and wait for the first field.'
      : 'Engine memory not available yet. Load the ROM and start a session.', 'warn');
    return;
    }
    $('scInfo').textContent = 'scanning…';
    const buttons = root.querySelectorAll('[data-tab="mem"] button');
    buttons.forEach((b) => { b.disabled = true; });
    setTimeout(() => { // let the "scanning…" text paint first
      try {
        const r = mem[op](args);
        if (r === true) { lastResults = []; $('scInfo').textContent = 'scan reset'; renderResults(); return; }
        lastResults = r.sample || [];
        $('scInfo').textContent = r.snapshot
          ? `snapshot saved (${r.count.toLocaleString()} positions). Change something in the game, then filter.`
          : `${r.count.toLocaleString()} candidate(s)${r.count > lastResults.length ? ` — showing ${lastResults.length}` : ''}`;
        renderResults();
      } catch (e) {
        $('scInfo').innerHTML = `<span class="bad">${esc(e.message)}</span>`;
      } finally {
        buttons.forEach((b) => { b.disabled = false; });
      }
    }, 20);
  }
  function renderResults() {
    const opts = FIELDS.map((f) => `<option>${f}</option>`).join('');
    $('scResults').innerHTML = lastResults.length
      ? `<tr><th>Offset</th><th>Value</th><th>Before</th><th>Assign to</th></tr>` + lastResults.map((r, i) => `
        <tr><td><code>${hex(r.off)}</code></td><td>${r.value}</td><td class="muted">${r.prev}</td>
        <td class="row"><select data-assign-sel="${i}" aria-label="Field">${opts}</select>
        <button class="btn small" type="button" data-assign="${i}" style="flex:0 0 auto">ok</button></td></tr>`).join('')
      : '';
  }
  // Assign a scan result to a field.
  $('scResults').addEventListener('click', (e) => {
    const i = e.target.dataset && e.target.dataset.assign;
    if (i === undefined) return;
    const r = lastResults[Number(i)];
    const name = root.querySelector(`[data-assign-sel="${i}"]`).value;
    game.addresses.fields[name] = { base: $('scRegion').value, offset: r.off, type: $('scType').value };
    ui.toast(`Field ${name} = ${$('scRegion').value}+${hex(r.off)} (${$('scType').value}). Remember to Save.`, 'success');
    renderMemStatic();
  });

  $('scFirst').addEventListener('click', () => {
    const a = scanArgs();
    if (a.value === undefined) { ui.toast('Enter a value.', 'warn'); return; }
    runScan('scanFirst', a);
  });
  $('scSnap').addEventListener('click', () => runScan('scanSnapshot', scanArgs()));
  $('scReset').addEventListener('click', () => runScan('scanReset', {}));
  root.querySelectorAll('[data-next]').forEach((b) => b.addEventListener('click', () => {
    const mode = b.dataset.next;
    const value = parseNum($('scValue').value);
    if ((mode === 'eq' || mode === 'neq') && value === undefined) { ui.toast('Enter a value.', 'warn'); return; }
    runScan('scanNext', { mode, value });
  }));

  // --- Addresses file ---
  $('addrSave').addEventListener('click', async () => {
    try { await game.saveAddresses(); ui.toast('addresses.json saved.', 'success'); renderMemStatic(); renderConn(); }
    catch (e) { ui.toast(`Save failed: ${e.message}`, 'warn'); }
  });
  $('addrExport').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(game.addresses, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'addresses.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  $('addrImport').addEventListener('click', () => {
    try {
      const obj = JSON.parse($('addrText').value);
      if (!obj.fields) throw new Error('missing "fields"');
      game.addresses = game.normalizeAddresses(obj);
      ui.toast('Imported. Click Save to persist it.', 'success');
      renderMemStatic();
    } catch (e) { ui.toast(`Invalid JSON: ${e.message}`, 'warn'); }
  });

  // First render
  Promise.resolve(game.ready).then(() => ui.refresh());
  ui.log('Archipelago layer loaded. Press F9 to open the panel.');
})();

/*
 * ap-ui.js — Archipelago panel on top of the game (Shadow DOM, no dependencies).
 *
 * F9 opens/closes the panel. Tabs:
 *   Connection · server/slot/password, status, goal progress
 *   Items      · Scud Coins (hints) and what is unlocked/locked
 *   Manual     · report a race by hand (fallback)
 *   Log        · server messages + chat
 *
 * The Shadow DOM isolates our styles from the game's CSS and vice versa.
 */
(function () {
  'use strict';

  const D = window.ScudAPData;
  const ScudAP = window.ScudAP;
  const client = ScudAP.client;
  const game = ScudAP.game;
  const LS = window.localStorage;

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
  .toast.death { border-color: #ff5269; background: #441627; font-weight: 700; }
  .toast.goal { border-color: #ffd700; font-size: 18px; }
  .toast.out { opacity: 0; transition: opacity .4s; }
  @keyframes in { from { transform: translateY(-10px); opacity: 0; } to { transform: none; opacity: 1; } }
  #cardLocks { position: fixed; z-index: 2147483643; pointer-events: none; user-select: none;
    width: 496px; height: 384px; transform-origin: top left; }
  #cardLocks span { position: absolute; transform: translate(-50%, -50%); width: 43px; height: 43px;
    background: #10182bea; border: 1.5px solid white; border-radius: 50%; display: grid; place-items: center;
    box-shadow: 0 2px 4px #000b, inset 0 0 0 2px #233651; }
  #cardLocks img { width: 35px; height: 35px; }
  #cardLocks span::after { content: ''; position: absolute; bottom: -1px; right: -2px;
    width: 15px; height: 15px; border-radius: 50%; background: #ffc142; box-shadow: 0 1px 2px #000b; }
  #cardLocks svg { position: absolute; bottom: 1px; right: 0; width: 11px; height: 11px; z-index: 1; }
  #selection { position: fixed; bottom: 28px; left: 50%; transform: translateX(-50%);
    z-index: 2147483644; pointer-events: none; width: max-content; max-width: min(92vw, 780px);
    padding: 8px 14px; color: #fff; background: rgba(8,16,30,.94); border-top: 2px solid #ffad51;
    border-radius: 6px; font: 600 clamp(11px,1.4vw,14px)/1.4 system-ui; text-align: center; }
  #selection strong { color: #7af6cf; }
  #selection small { color: #ffbf78; letter-spacing: .12em; }
  #selection div { display: flex; flex-wrap: wrap; gap: 3px 14px; justify-content: center; margin-top: 4px; }
  #selection span { display: inline-flex; gap: 5px; align-items: center; }
  #selection img { height: 1.4em; width: 1.4em; }
  .hint { position: fixed; bottom: 8px; right: 10px; z-index: 2147483645; color: rgba(255,255,255,.45);
    font-size: 11px; pointer-events: none; }
</style>
<div class="toasts" aria-live="polite"></div>
<div id="cardLocks" hidden></div>
<aside id="selection" hidden></aside>
<div class="hint">F9 · Archipelago</div>
<section class="panel" role="dialog" aria-label="Archipelago panel">
  <header><span class="dot" id="dot"></span><b>ARCHIPELAGO</b><small id="hdrStatus">disconnected</small><span class="sp"></span>
    <button class="btn small sec" id="closeBtn" type="button" aria-label="Close panel">✕</button></header>
  <nav>
    <button type="button" data-tab="conn" class="active">Connection</button>
    <button type="button" data-tab="items">Items</button>
    <button type="button" data-tab="manual">Manual</button>
    <button type="button" data-tab="log">Log</button>
  </nav>

  <div class="tab active" data-tab="conn">
    <label for="server">Server</label><input id="server" placeholder="archipelago.gg:38281" autocomplete="off">
    <label for="slot">Slot name</label><input id="slot" autocomplete="off">
    <label for="pass">Password (optional)</label><input id="pass" type="password" autocomplete="off">
    <div class="row"><button class="btn" id="connectBtn" type="button">Connect</button>
      <button class="btn sec" id="disconnectBtn" type="button">Disconnect</button></div>
    <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="deathLink" style="width:auto" disabled>
      DeathLink · Share timeouts and deaths</label>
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
    <p class="muted">Use this if automatic detection missed your finish.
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

</section>`;

  // Small helpers
  const $ = (id) => root.getElementById(id);
  const panel = root.querySelector('.panel');
  const toastsEl = root.querySelector('.toasts');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function mount() { (document.body || document.documentElement).appendChild(host); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

  // ---------------------------------------------------------------------------
  // Public UI API
  // ---------------------------------------------------------------------------
  let activeTab = 'conn';
  const logLines = [];

  // Positions in the original 496 x 384 tile layer. Widescreen adds scenery
  // on both sides while the menu stays centered at the same scale.
  const cardLayout = {
    course: { x: [51, 150, 248, 346, 444], y: 164 },
    car: { x: [71, 189, 307, 425], y: 137 },
    transmission: { x: [128, 368], y: 119 },
  };
  const badges = $('cardLocks');
  let canvas;
  function alignCards() {
    if (badges.hidden || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / 496, rect.height / 384);
    badges.style.left = (rect.left + rect.width / 2 - 248 * scale) + 'px';
    badges.style.top = (rect.top + rect.height / 2 - 192 * scale) + 'px';
    badges.style.transform = 'scale(' + scale + ')';
  }
  window.addEventListener('resize', alignCards);
  document.addEventListener('fullscreenchange', alignCards);
  const observer = new ResizeObserver(alignCards);
  function showCards(menu) {
    const screen = document.getElementById('screen');
    if (screen !== canvas) {
      observer.disconnect();
      canvas = screen;
      if (canvas) observer.observe(canvas);
    }
    badges.hidden = !canvas || !menu?.cards?.some(Boolean);
    if (badges.hidden) return;
    const { x, y } = cardLayout[menu.key];
    badges.innerHTML = menu.cards.map((name, i) => name ?
      `<span style="left:${x[i]}px;top:${y}px">
        <img src="/ap/archipelago.png" alt="Locked — ${esc(name)}">
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 6V4a3 3 0 0 1 6 0v2" fill="none" stroke="#111827" stroke-width="2"/>
          <rect x="1" y="5" width="10" height="7" rx="1" fill="#111827"/></svg>
      </span>` : '').join('');
    alignCards();
  }

  let lastMenu;
  const ui = {
    showSelection(menu) {
      const signature = JSON.stringify(menu);
      if (signature === lastMenu) return;
      lastMenu = signature;
      showCards(menu);
      const box = $('selection');
      box.hidden = !menu?.locked.length;
      if (box.hidden) return;
      const names = menu.locked.map(name =>
        `<span><img src="/ap/archipelago.png" alt="Locked">${esc(name)}</span>`);
      box.innerHTML = `<small>${esc(menu.key.toUpperCase())}</small> · <strong>${esc(menu.current || 'Selecting…')}</strong>
        <div><small>LOCKED</small>${names.join('')}</div>`;
    },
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
    refresh() {
      renderHeader();
      renderConn();
      renderItems();
      renderManualOptions();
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

  $('deathLink').addEventListener('change', () => {
    client.setDeathLink($('deathLink').checked);
    ui.toast(client.deathLink ? 'DeathLink enabled' : 'DeathLink disabled');
  });
  function renderConn() {
    $('deathLink').disabled = !client.isConnected;
    $('deathLink').checked = client.isConnected && !!client.deathLink;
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
  // First render
  Promise.resolve(game.ready).then(() => ui.refresh());
  ui.log('Archipelago layer loaded. Press F9 to open the panel.');
})();

/*
 * ap-ui.js — Archipelago panel on top of the game (Shadow DOM, no dependencies).
 *
 * F9 opens/closes the panel. Tabs:
 *   Connection · server/slot/password, status, goal progress
 *   Items      · Scud Coins (hints) and what is unlocked/locked
 *   Chat       · server messages and commands
 *   YAML       · goal-aware player file export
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

  :host { all: initial; color-scheme: dark; }
  * { box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; }
  .panel {
    --race-blue: #3478e5;
    --race-orange: #f28b32;
    --race-metal: #929aa4;
    position: fixed; top: 14px; right: 14px;
    width: min(472px, calc(100vw - 28px));
    height: min(650px, calc(100vh - 28px));
    min-width: min(320px, calc(100vw - 28px)); min-height: min(360px, calc(100vh - 28px));
    max-width: calc(100vw - 28px); max-height: calc(100vh - 28px);
    resize: both; display: none; flex-direction: column; overflow: hidden;
    z-index: 2147483646;
    background: linear-gradient(145deg, rgba(25,29,36,.985), rgba(8,10,14,.99));
    color: #e9edf2; border: 1px solid #7f8791; border-radius: 5px;
    box-shadow: 0 18px 55px #000c, inset 0 0 0 1px #ffffff12;
    font-size: 13px;
  }
  .panel::before {
    content: ""; position: absolute; z-index: 3; top: 0; left: 0; right: 0; height: 5px;
    background: linear-gradient(90deg, var(--race-orange) 0 25%, #e8e9e8 25% 27%,
      #343940 27% 73%, var(--race-blue) 73% 100%);
  }
  .panel.open { display: flex; }
  .panel-header {
    display: flex; align-items: center; gap: 10px; flex-shrink: 0;
    padding: 15px 13px 12px; border-bottom: 1px solid #3c434d;
    background: linear-gradient(105deg, #252b34, #14181e 65%, #101318);
  }
  .brand-mark {
    width: 42px; height: 42px; flex: 0 0 42px; display: grid; place-items: center;
    padding: 2px; overflow: hidden; border: 1px solid #7da8ec; border-radius: 4px;
    background: radial-gradient(circle at 50% 42%, #315d9e, #101722 72%);
    box-shadow: inset 0 0 0 2px #ffffff16, 0 2px 5px #0009, 0 0 10px #3478e522;
  }
  .brand-mark img { display: block; width: 100%; height: 100%; object-fit: contain; }
  .brand-copy { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .brand-copy b { color: #f3f4f5; font: italic 900 16px/1 Impact, "Arial Black", sans-serif; letter-spacing: 1px; white-space: nowrap; }
  .brand-copy b span { color: #ff9b3d; }
  .brand-copy small { color: #9ea8b5; font: 700 8px/1.2 Arial, sans-serif; letter-spacing: .19em; white-space: nowrap; }
  header .sp { flex: 1; }
  .connection-state {
    display: flex; align-items: center; gap: 7px; min-width: 0;
    padding: 6px 8px; border: 1px solid #424a55; background: #0b0e13;
    border-radius: 3px; color: #aeb7c2;
  }
  .connection-state small { max-width: 105px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; }
  header .dot { width: 8px; height: 8px; flex: 0 0 8px; border-radius: 50%; background: #727b86; box-shadow: 0 0 0 2px #727b8622; }
  header .dot.on { background: #49d28a; box-shadow: 0 0 0 2px #49d28a26, 0 0 9px #49d28a88; }
  header .dot.wait { background: #f3bd4f; box-shadow: 0 0 0 2px #f3bd4f26; }
  button.btn { background: linear-gradient(#3478e5, #1d4fa9); color: #fff; border: 1px solid #6b9af0;
    border-radius: 3px; padding: 8px 11px; font-weight: 800; font-size: 11px; letter-spacing: .08em;
    text-transform: uppercase; cursor: pointer; margin-top: 8px;
    box-shadow: inset 0 1px #ffffff45, 0 2px 0 #102b60; transition: filter .12s, transform .12s; }
  button.btn:hover:not(:disabled) { filter: brightness(1.12); }
  button.btn:active:not(:disabled) { transform: translateY(1px); box-shadow: inset 0 1px #ffffff35, 0 1px 0 #102b60; }
  button.btn.sec { background: linear-gradient(#303741, #1a1f26); color: #e4e8ed; border-color: #59616c; box-shadow: inset 0 1px #ffffff20, 0 2px 0 #080a0d; }
  button.btn.small { padding: 5px 8px; margin: 0; font-size: 10px; }
  button.btn:disabled { opacity: .45; cursor: default; filter: grayscale(.5); }
  nav {
    display: flex; gap: 5px; flex-shrink: 0; padding: 8px 10px;
    background: #0b0e12; border-bottom: 1px solid #343b45;
  }
  nav button {
    flex: 1; min-width: 0; display: flex; align-items: center; justify-content: center; gap: 4px;
    background: linear-gradient(#20262e, #15191f); border: 1px solid #343c47;
    border-radius: 3px; color: #9ba5b2; padding: 8px 2px; cursor: pointer;
    font-size: 9px; font-weight: 800; letter-spacing: .02em; text-transform: uppercase; white-space: nowrap;
  }
  nav button span { flex: 0 0 auto; opacity: .72; font-size: 9px; letter-spacing: 0; }
  nav button[data-tab="conn"] { flex: 1.12; }
  nav button:hover { color: #fff; border-color: #697686; }
  nav button.active {
    color: #fff; border-color: #477bd3;
    background: linear-gradient(#2a5eae, #173b78);
    box-shadow: inset 0 -2px 0 var(--race-orange), inset 0 1px #ffffff38;
  }
  .tab { display: none; flex: 1 1 auto; min-height: 0; padding: 13px 14px 15px; overflow: auto; }
  /* Keep every inactive view hidden even if one of its child layouts uses display:flex. */
  .tab:not(.active) { display: none !important; }
  .tab.active { display: block; }
  .tab::-webkit-scrollbar, .log::-webkit-scrollbar { width: 8px; }
  .tab::-webkit-scrollbar-track, .log::-webkit-scrollbar-track { background: #090c10; }
  .tab::-webkit-scrollbar-thumb, .log::-webkit-scrollbar-thumb { background: #46515e; border: 2px solid #090c10; border-radius: 8px; }
  .field-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 9px 10px; }
  .field { min-width: 0; }
  label { display: block; margin: 7px 0 4px; color: #aeb8c4; font-size: 10px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; }
  input, select, textarea {
    width: 100%; min-width: 0; background: #0e1218; color: #edf1f5;
    border: 1px solid #444e5a; border-radius: 3px; padding: 9px 9px;
    font: 12px Arial, sans-serif; box-shadow: inset 0 1px 3px #0008;
  }
  input::placeholder { color: #737e8b; }
  input:focus, select:focus, textarea:focus, button:focus-visible {
    outline: 2px solid #5b94f5; outline-offset: 2px; border-color: #6fa1f3;
  }
  input[type=checkbox] { width: 15px; height: 15px; padding: 0; margin: 0; accent-color: #4385f2; box-shadow: none; }
  .row { display: flex; gap: 8px; align-items: center; }
  .row > * { flex: 1; }
  .action-row { margin: 8px 0 10px; }
  .action-row .btn { margin-top: 0; min-height: 34px; }
  .toggle-row { display: flex; align-items: center; gap: 8px; margin: 10px 0 13px; color: #c0c8d1; font-size: 11px; font-weight: 600; letter-spacing: 0; text-transform: none; }
  .info-card {
    margin-top: 10px; padding: 11px 12px; border: 1px solid #38424e; border-left: 3px solid #3678df;
    border-radius: 3px; background: linear-gradient(125deg, #1a2028, #11151b);
    box-shadow: 0 2px 7px #0003;
  }
  .card-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 7px; }
  .card-heading h4 { margin: 0; color: #edf1f5; }
  .card-heading > span { color: #8995a3; font-size: 8px; font-weight: 800; letter-spacing: .16em; }
  #connInfo, #capsInfo { color: #c1cad4; font-size: 11px; line-height: 1.65; overflow-wrap: anywhere; }
  #connInfo b, #capsInfo b { color: #f0f3f6; }
  .muted { color: #929eac; font-size: 11px; }
  .ok { color: #56d695; } .bad { color: #ff6269; } .warn { color: #f1c05a; }
  ul.list { list-style: none; margin: 5px 0 13px; padding: 0; border: 1px solid #303944; border-radius: 3px; overflow: hidden; background: #10151b; }
  ul.list li { min-height: 28px; padding: 6px 9px; border-bottom: 1px solid #29323c; display: flex; align-items: center; justify-content: space-between; gap: 8px; color: #d7dde5; font-size: 11px; }
  ul.list li:last-child { border-bottom: 0; }
  ul.list li:nth-child(even) { background: #ffffff05; }
  ul.list li small { font-size: 9px; }
  h4 { margin: 13px 0 6px; color: #e6ebf0; font-size: 10px; text-transform: uppercase; letter-spacing: .14em; }
  h4::before { content: ""; display: inline-block; width: 3px; height: 9px; margin-right: 7px; background: #f28b32; vertical-align: -1px; }
  #coinBox { padding: 12px; border: 1px solid #485463; border-top: 2px solid #d6a846; border-radius: 3px; background: linear-gradient(135deg, #24251f, #14171a 62%); }
  #coinBox h4 { margin-top: 0; color: #e8c36b; }
  #coinInfo { line-height: 1.65; }
  #coinHintBtn { width: 100%; }
  #yamlForm p { line-height: 1.6; }
  #yamlForm fieldset { margin: 12px 0; padding: 9px 11px; border: 1px solid #3e4854; border-radius: 3px; background: #11161d; }
  #yamlForm legend { color: #8fb7f7; font-weight: 800; font-size: 10px; letter-spacing: .13em; text-transform: uppercase; padding: 0 6px; }
  #yamlForm fieldset label:not([hidden]) { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 7px 0; }
  #yamlForm fieldset input { width: 78px; padding: 6px; }
  #yamlForm input[type=checkbox] { width: auto; accent-color: #4385f2; }
  #yamlForm select { width: 54%; padding: 6px; }
  #yamlForm > label { margin-top: 12px; }
  #yamlForm > label input { margin-top: 5px; }
  #yamlForm > button { width: 100%; min-height: 36px; }
  .tab[data-tab=log].active { display: flex; flex-direction: column; gap: 9px; }
  .log {
    flex: 1 1 auto; min-height: 220px; max-height: none; overflow: auto;
    background: radial-gradient(ellipse at top left, #17202b 0, #0b0e13 60%);
    border: 1px solid #374554; border-radius: 3px; padding: 11px;
    color: #c7d1dd; font: 11px/1.65 Consolas, "Courier New", monospace;
    white-space: pre-wrap; overflow-wrap: anywhere; box-shadow: inset 0 1px 8px #0008;
    scroll-behavior: auto;
  }
  .log-line { display:block; padding:2px 0; border-bottom:1px solid #ffffff08; }
  .log-time { color:#68798d; margin-right:7px; font-size:9px; }
  .log-kind { display:inline-block; margin-right:6px; padding:1px 4px; border-radius:3px; color:#d4e6ff; background:#24436a; font:700 8px Arial,sans-serif; letter-spacing:.08em; }
  .chat-player { font-weight:800; }
  .chat-item { display:inline-block; padding:0 3px; border-radius:3px; font-weight:700; }
  .chat-item-progression { color:#80e1a9; background:#153d2b; }
  .chat-item-useful { color:#8fc7ff; background:#183957; }
  .chat-item-filler { color:#b7c0cb; background:#303844; }
  .chat-item-trap { color:#ff929e; background:#51202b; }
  .chat-location { color:#efc477; font-weight:700; }
  .chat-hint { color:#f2cb76; }
  .chat-color-red { color:#ff777e; } .chat-color-green { color:#67d99a; }
  .chat-color-blue { color:#82b9ff; } .chat-color-yellow { color:#f3d16f; }
  .chat-color-purple { color:#c3a0ff; } .chat-color-orange { color:#ffad6b; }
  .chat-color-cyan { color:#75dce6; } .chat-color-white { color:#fff; }
  .chat-color-magenta { color:#ec9de9; } .chat-color-black { color:#9aa7b7; }
  .chat-color-bold { font-weight:800; } .chat-color-underline { text-decoration:underline; }
  .chat-bg-black { background:#171a20; color:#f1f4f8; }
  .chat-bg-red { background:#55252c; color:#fff; } .chat-bg-green { background:#17402c; color:#fff; }
  .chat-bg-yellow { background:#51451c; color:#fff4c2; } .chat-bg-blue { background:#1a3b5d; color:#fff; }
  .chat-bg-magenta { background:#4c2850; color:#fff; } .chat-bg-cyan { background:#194a50; color:#fff; }
  .chat-bg-white { background:#e8edf4; color:#151920; }
  .chat-hint-status { display:inline-block; padding:1px 4px; margin-left:3px; border-radius:3px; background:#5a4820; color:#ffe29a; font-size:9px; font-weight:800; }
  .stats-tiles { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
  .stats-tile { display:flex; align-items:center; gap:9px; min-width:0; padding:9px; border:1px solid var(--tile-border); border-left:3px solid var(--tile-accent); border-radius:5px; background:var(--tile-bg); }
  .stats-icon { flex:0 0 30px; width:30px; height:30px; display:grid; place-items:center; border-radius:7px; color:var(--tile-accent); background:var(--tile-icon-bg); font-size:16px; font-weight:800; }
  .stats-tile-copy { min-width:0; display:flex; flex-direction:column; gap:2px; }
  .stats-tile-copy small { color:#cad5e2; font-size:9px; font-weight:800; letter-spacing:.08em; text-transform:uppercase; }
  .stats-tile-copy strong { color:#fff; font-size:18px; line-height:1.1; font-variant-numeric:tabular-nums; }
  .stats-tile-copy em { color:#9eacbc; font-size:9px; font-style:normal; }
  .stats-races { --tile-accent:#73b8ff; --tile-border:#294c70; --tile-bg:#14263a; --tile-icon-bg:#1c3d60; }
  .stats-wins { --tile-accent:#f3d16f; --tile-border:#655329; --tile-bg:#2b2618; --tile-icon-bg:#51411e; }
  .stats-podiums { --tile-accent:#ca9cff; --tile-border:#4c376a; --tile-bg:#241c32; --tile-icon-bg:#3b2853; }
  .stats-laps { --tile-accent:#65d6ba; --tile-border:#285b52; --tile-bg:#142d2b; --tile-icon-bg:#1e4d46; }
  .stats-overtakes { --tile-accent:#ffa66c; --tile-border:#69452e; --tile-bg:#332317; --tile-icon-bg:#57341f; }
  .stats-checks { --tile-accent:#83d99c; --tile-border:#345a3c; --tile-bg:#192d1f; --tile-icon-bg:#294d32; }
  .stats-footline { display:flex; flex-wrap:wrap; gap:7px 15px; padding:8px 2px 2px; color:#aab8c8; font-size:9px; }
  .stats-footline b { color:#e5edf6; font-variant-numeric:tabular-nums; }
  .tab[data-tab=log] .row { flex: 0 0 auto; margin: 0 !important; }
  .tab[data-tab=log] #sayInput { min-height: 36px; }
  .tab[data-tab=log] #sayBtn { min-width: 70px; min-height: 36px; }
  .toasts {
    position: fixed; top: 14px; left: 50%; transform: translateX(-50%); z-index: 2147483647;
    display: flex; flex-direction: column; gap: 6px; align-items: center;
    pointer-events: none; width: min(560px, 92vw);
  }
  .toast {
    pointer-events: none; padding: 10px 14px; border-radius: 3px;
    background: linear-gradient(110deg, #222a34, #11161d); color: #fff;
    border: 1px solid #596575; border-left: 4px solid #4385ed;
    font-size: 12px; font-weight: 700; box-shadow: 0 6px 24px #000b;
    animation: in .2s ease-out; max-width: 100%;
  }
  .toast.unlock { border-left-color: #49d28a; } .toast.warn { border-left-color: #f1bd4e; }
  .toast.success { border-left-color: #f28b32; } .toast.death { border-left-color: #ff5269; background: #441627; }
  .toast.goal { border-left-color: #ffd700; font-size: 14px; }
  .toast.out { opacity: 0; transition: opacity .4s; }
  @keyframes in { from { transform: translateY(-8px); opacity: 0; } to { transform: none; opacity: 1; } }
  #cardLocks { position: fixed; z-index: 2147483643; pointer-events: none; user-select: none; width: 496px; height: 384px; transform-origin: top left; }
  #cardLocks span { position: absolute; transform: translate(-50%, -50%); width: 43px; height: 43px; background: #10182bea; border: 1.5px solid white; border-radius: 50%; display: grid; place-items: center; box-shadow: 0 2px 4px #000b, inset 0 0 0 2px #233651; }
  #cardLocks img { width: 35px; height: 35px; }
  #cardLocks span::after { content: ''; position: absolute; bottom: -1px; right: -2px; width: 15px; height: 15px; border-radius: 50%; background: #ffc142; box-shadow: 0 1px 2px #000b; }
  #cardLocks svg { position: absolute; bottom: 1px; right: 0; width: 11px; height: 11px; z-index: 1; }
  #selection {
    position: fixed; bottom: 28px; left: 50%; transform: translateX(-50%); z-index: 2147483644;
    pointer-events: none; width: max-content; max-width: min(92vw, 780px);
    padding: 8px 14px; color: #fff; background: rgba(8,16,30,.94);
    border-top: 2px solid #f28b32; border-radius: 3px;
    font: 600 clamp(11px,1.4vw,14px)/1.4 system-ui; text-align: center;
  }
  #selection strong { color: #7af6cf; } #selection small { color: #ffbf78; letter-spacing: .12em; }
  #selection div { display: flex; flex-wrap: wrap; gap: 3px 14px; justify-content: center; margin-top: 4px; }
  #selection span { display: inline-flex; gap: 5px; align-items: center; }
  #selection img { height: 1.4em; width: 1.4em; }
  .hint { position: fixed; bottom: 8px; right: 10px; z-index: 2147483645; color: #ffffff73; font-size: 10px; pointer-events: none; letter-spacing: .08em; text-transform: uppercase; }
  @media (max-width: 520px) {
    .panel { top: 8px; right: 8px; min-width: min(320px, calc(100vw - 16px)); min-height: min(360px, calc(100vh - 16px)); max-width: calc(100vw - 16px); max-height: calc(100vh - 16px); }
    .panel-header { gap: 7px; padding: 13px 9px 10px; }
    .brand-copy b { font-size: 14px; } .brand-copy small { font-size: 7px; letter-spacing: .12em; }
    .brand-mark { width: 36px; height: 36px; flex-basis: 36px; }
    .connection-state { padding: 5px 6px; } .connection-state small { max-width: 76px; font-size: 9px; }
    nav { gap: 3px; padding: 7px 7px; }
    nav button { gap: 2px; padding: 8px 1px; font-size: 8px; letter-spacing: 0; }
    nav button[data-tab="conn"] { flex: 1.2; }
    .tab { padding: 11px 10px 13px; }
  }
  @media (max-height: 560px) {
    .panel { top: 8px; height: calc(100vh - 16px); max-height: calc(100vh - 16px); }
    .panel-header { padding-top: 10px; padding-bottom: 8px; }
    .tab { padding-top: 9px; padding-bottom: 9px; }
    .log { min-height: 120px; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; }
  }

</style>
<div class="toasts" aria-live="polite"></div>
<div id="cardLocks" hidden></div>
<aside id="selection" hidden></aside>
<div class="hint">F9 · Archipelago</div>
<section class="panel" role="dialog" aria-label="Archipelago panel">
  <header class="panel-header">
    <div class="brand-mark"><img src="/ap/arcade-wheel.png" alt="Scud Race Plus application icon"></div>
    <div class="brand-copy"><b>SCUD RACE <span>PLUS</span></b><small>ARCHIPELAGO MULTIWORLD</small></div>
    <span class="sp"></span>
    <div class="connection-state" aria-live="polite"><span class="dot" id="dot"></span><small id="hdrStatus">disconnected</small></div>
    <button class="btn small sec" id="closeBtn" type="button" aria-label="Close panel">✕</button>
  </header>
  <nav aria-label="Archipelago panel sections">
    <button type="button" data-tab="conn" class="active"><span>01</span> Connection</button>
    <button type="button" data-tab="items"><span>02</span> Items</button>
    <button type="button" data-tab="stats"><span>03</span> Stats</button>
    <button type="button" data-tab="log"><span>04</span> Chat</button>
    <button type="button" data-tab="yaml"><span>05</span> YAML</button>
  </nav>

  <div class="tab active" data-tab="conn">
    <div class="field-grid">
      <div class="field"><label for="server">Archipelago server</label><input id="server" placeholder="archipelago.gg:38281" autocomplete="off"></div>
      <div class="field"><label for="slot">Player slot</label><input id="slot" autocomplete="off" placeholder="Racer"></div>
      <div class="field"><label for="pass">Password (optional)</label><input id="pass" type="password" autocomplete="off"></div>
    </div>
    <div class="row action-row"><button class="btn" id="connectBtn" type="button">Connect</button>
      <button class="btn sec" id="disconnectBtn" type="button">Disconnect</button></div>
    <label class="toggle-row"><input type="checkbox" id="deathLink" disabled> DeathLink <span class="muted">Share timeouts and deaths</span></label>
    <section class="info-card">
      <div class="card-heading"><h4>Session status</h4><span>LIVE LINK</span></div>
      <div id="connInfo" class="muted">—</div>
    </section>
    <section class="info-card">
      <div class="card-heading"><h4>Game integration</h4><span>SCUDRACEAP v${ScudAP.version || '?'}</span></div>
      <div id="capsInfo" class="muted">—</div>
    </section>
  </div>

  <div class="tab" data-tab="items">
    <div id="coinBox" style="display:none">
      <h4>🪙 Scud Coins</h4>
      <div id="coinInfo" class="muted"></div>
      <div class="row"><button class="btn" id="coinHintBtn" type="button">Create global Archipelago hint</button></div>
      <small class="muted">Hints created here are real priority hints. Archipelago broadcasts them to the server chat and records them for the multiworld tracker.</small>
      <ul class="list" id="coinHintList"></ul>
    </div>
    <div id="itemsBox" class="muted">Connect to see your items.</div>
  </div>

  <div class="tab" data-tab="stats">
    <section class="info-card">
      <div class="card-heading"><h4>Session progress</h4><span>SYNCED VIA ARCHIPELAGO</span></div>
      <div id="statsSummary" class="muted">Connect to Archipelago to load synchronized race history.</div>
    </section>
    <section class="info-card">
      <div class="card-heading"><h4>Recent races</h4><span>HISTORY</span></div>
      <ul class="list" id="raceHistory"><li>No synchronized races yet.</li></ul>
    </section>
    <p class="muted">Race history and totals are shared by clients connected to the same seed, team and player slot.</p>
    <section class="info-card">
      <div class="card-heading"><h4>Notifications</h4><span>LOCAL PREFERENCES</span></div>
      <label class="toggle-row"><input type="checkbox" id="notifyRaces"> Race results and milestone updates</label>
      <label class="toggle-row"><input type="checkbox" id="notifyItems"> Received and sent items</label>
      <label class="toggle-row"><input type="checkbox" id="notifyGoals"> Goal and milestone updates</label>
      <small class="muted">Preferences are saved on this computer and do not affect other players.</small>
    </section>
    <section class="info-card">
      <div class="card-heading"><h4>Application updates</h4><span>GITHUB RELEASES</span></div>
      <div class="row"><button class="btn sec" id="checkUpdatesBtn" type="button">Check for updates</button></div>
      <div id="updateStatus" class="muted">Check the latest published desktop release.</div>
    </section>
  </div>

  <div class="tab" data-tab="yaml">
    <form id="yamlForm">
      <p class="muted">Create a new player file for generation. Your current seed stays unchanged.</p>
      <label>Player name<input name="player" required maxlength="16" pattern=".*\\S.*" placeholder="Racer"></label>
      <button class="btn" type="submit">Save player YAML</button>
    </form>
  </div>
  <div class="tab" data-tab="log" aria-label="Archipelago chat">
    <div class="log" id="logBox" role="log" aria-live="polite" aria-relevant="additions" tabindex="0" aria-label="Chat messages"></div>
    <div class="row" style="margin-top:6px"><input id="sayInput" placeholder="Message, !help or !hint" aria-label="Chat message">
      <button class="btn small" id="sayBtn" type="button" style="flex:0 0 auto">Send</button></div>
  </div>

</section>`;

  // Small helpers
  const $ = (id) => root.getElementById(id);
  ScudAP.mountYaml($('yamlForm'));
  const panel = root.querySelector('.panel');
  const toastsEl = root.querySelector('.toasts');
  function clampPanelSize() {
    const maxWidth = Math.max(260, window.innerWidth - 28);
    const maxHeight = Math.max(280, window.innerHeight - 28);
    try {
      const saved = JSON.parse(LS.getItem('scudap.panel.size') || 'null');
      if (saved && Number.isFinite(saved.width) && Number.isFinite(saved.height)) {
        panel.style.width = Math.min(maxWidth, Math.max(Math.min(320, maxWidth), saved.width)) + 'px';
        panel.style.height = Math.min(maxHeight, Math.max(Math.min(360, maxHeight), saved.height)) + 'px';
      }
    } catch (_) { /* ignore invalid saved size */ }
  }
  clampPanelSize();
  const panelResizeObserver = new ResizeObserver(() => {
    if (!panel.classList.contains('open')) return;
    const rect = panel.getBoundingClientRect();
    if (rect.width < 100 || rect.height < 100) return;
    LS.setItem('scudap.panel.size', JSON.stringify({ width: Math.round(rect.width), height: Math.round(rect.height) }));
  });
  panelResizeObserver.observe(panel);
  window.addEventListener('resize', () => {
    const rect = panel.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (rect.width > window.innerWidth - 16) panel.style.width = (window.innerWidth - 16) + 'px';
    if (rect.height > window.innerHeight - 16) panel.style.height = (window.innerHeight - 16) + 'px';
  });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function mount() { (document.body || document.documentElement).appendChild(host); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

  // ---------------------------------------------------------------------------
  // Public UI API
  // ---------------------------------------------------------------------------
  let activeTab = 'conn';
  const logBox = $('logBox');
  let scrollFrame = null;
  function followChat() {
    if (scrollFrame !== null || activeTab !== 'log' || !panel.classList.contains('open')) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = null;
      if (activeTab === 'log' && panel.classList.contains('open')) logBox.scrollTop = logBox.scrollHeight;
    });
  }
  const playerPalette = ['#76b7ff','#e9bd72','#79d6a6','#c49aff','#ff927f','#65d3dc','#e9a7d8','#c1d38a'];
  const logPart = (container, part) => {
    const span = document.createElement('span');
    const raw = String(part && part.text !== undefined ? part.text : '');
    const numeric = Number(raw);
    switch (part && part.type) {
      case 'player_id': {
        const slot = Number.isFinite(numeric) ? numeric : 0;
        span.className = 'chat-player';
        span.style.color = playerPalette[Math.abs(slot) % playerPalette.length];
        span.textContent = client.playerName(slot);
        break;
      }
      case 'item_id': {
        const gameName = client.gameOfPlayer(Number(part.player)) || undefined;
        const flags = Number(part.flags) || 0;
        span.className = 'chat-item ' + ((flags & 4) ? 'chat-item-trap'
          : (flags & 1) ? 'chat-item-progression' : (flags & 2) ? 'chat-item-useful' : 'chat-item-filler');
        span.textContent = client.itemName(numeric, gameName);
        break;
      }
      case 'location_id': {
        const gameName = client.gameOfPlayer(Number(part.player)) || undefined;
        span.className = 'chat-location';
        span.textContent = client.locationName(numeric, gameName);
        break;
      }
      case 'color': {
        const color = String(part.color || '').toLowerCase();
        if (['bold', 'underline', 'red', 'green', 'blue', 'yellow', 'magenta', 'cyan', 'white', 'black'].includes(color)) {
          span.className = 'chat-color-' + color;
        } else if (/^(red|green|blue|yellow|magenta|cyan|white|black)_bg$/.test(color)) {
          span.className = 'chat-bg-' + color.replace('_bg', '');
        }
        span.textContent = raw;
        break;
      }
      case 'hint_status': {
        const status = Number(part.hint_status);
        const labels = { 0: 'UNSPECIFIED', 10: 'NO PRIORITY', 20: 'AVOID', 30: 'PRIORITY', 40: 'FOUND' };
        span.className = 'chat-hint-status';
        span.textContent = labels[status] || raw;
        break;
      }
      default: span.textContent = raw;
    }
    container.appendChild(span);
  };
  function createLogLine(entry) {
    const line = document.createElement('div');
    line.className = 'log-line' + (entry.type === 'Hint' ? ' chat-hint' : '');
    const time = document.createElement('span');
    time.className = 'log-time';
    time.textContent = '[' + entry.time + ']';
    line.appendChild(time);
    if (entry.type === 'Hint' || entry.type === 'ItemSend') {
      const badge = document.createElement('span');
      badge.className = 'log-kind';
      badge.textContent = entry.type === 'Hint' ? 'HINT' : 'ITEM';
      line.appendChild(badge);
    }
    if (Array.isArray(entry.parts) && entry.parts.length) {
      for (const part of entry.parts) logPart(line, part);
    } else {
      const content = document.createElement('span');
      content.textContent = entry.text;
      line.appendChild(content);
    }
    return line;
  }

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
    toggle(force, options = {}) {
      const open = typeof force === 'boolean' ? force : !panel.classList.contains('open');
      panel.classList.toggle('open', open);
      syncTouchToggleButton(open);
      if (open) {
        ui.refresh();
        followChat();
        if (options.focus !== false && activeTab === 'conn' && !client.isConnected) $('slot').focus();
      } else if (root.activeElement) root.activeElement.blur(); // give the keyboard back to the game
    },
    toast(text, kind = 'info') {
      const category = kind === 'goal' ? 'goals' : (/^🏁/.test(String(text)) ? 'races' : (/^📦/.test(String(text)) ? 'items' : null));
      if (category && LS.getItem('scudap.notify.' + category) === 'off') return;
      const el = document.createElement('div');
      el.className = `toast ${kind}`;
      el.textContent = text;
      toastsEl.appendChild(el);
      while (toastsEl.children.length > 5) toastsEl.firstChild.remove(); // keep at most 5
      const ms = kind === 'goal' ? 9000 : 4500;
      setTimeout(() => el.classList.add('out'), ms);
      setTimeout(() => el.remove(), ms + 500);
    },
    log(text, meta = {}) {
      // Keep the existing rows intact, including for aria-live readers.
      logBox.appendChild(createLogLine({ time: new Date().toLocaleTimeString(),
        text: String(text), parts: meta.parts, type: meta.type || meta.data?.type }));
      if (logBox.childElementCount > 300) logBox.firstElementChild.remove();
      followChat();
    },
    refresh() {
      renderHeader();
      if (!panel.classList.contains('open')) return;
      if (activeTab === 'conn') renderConn();
      else if (activeTab === 'items') renderItems();
      else if (activeTab === 'stats') renderStats();
    },
  };
  ScudAP.ui = ui;

  // Add a native touch entry point beside the game's menu, sound and fullscreen
  // controls. The button is created only after the upstream touch layout exists.
  function syncTouchToggleButton(open) {
    const button = document.getElementById('scudap-touch-toggle');
    if (!button) return;
    button.classList.toggle('is-open', open);
    button.setAttribute('aria-expanded', String(open));
    const label = open ? 'Close Archipelago menu' : 'Open Archipelago menu';
    button.setAttribute('aria-label', label);
    button.title = label;
  }

  function mountTouchToggleButton() {
    const actions = document.querySelector('#touchControls .touch-top .touch-actions');
    if (!actions || document.getElementById('scudap-touch-toggle')) return;

    const button = document.createElement('button');
    button.id = 'scudap-touch-toggle';
    button.type = 'button';
    button.className = 'scudap-touch-toggle';
    button.textContent = 'AP';
    button.setAttribute('aria-label', 'Open Archipelago menu');
    button.setAttribute('aria-controls', 'scudap-host');
    button.setAttribute('aria-expanded', 'false');
    button.title = 'Open Archipelago menu';

    let lastTouch = -Infinity;
    const activate = () => ui.toggle(undefined, { focus: false });
    button.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
      event.preventDefault();
      event.stopPropagation();
      lastTouch = performance.now();
      activate();
    });
    button.addEventListener('click', event => {
      if (event.detail > 0 && performance.now() - lastTouch < 800) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      event.stopPropagation();
      activate();
    });

    actions.appendChild(button);
    syncTouchToggleButton(panel.classList.contains('open'));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountTouchToggleButton, { once: true });
  } else {
    mountTouchToggleButton();
  }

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
    followChat();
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
      const pendingChecks = client.readPendingChecks ? client.readPendingChecks().size : 0;
      $('connInfo').innerHTML = `<span class="ok">Connected</span> as <b>${esc(client.playerName(client.slot))}</b><br>
        Goal: <b>${esc(s.goal)}</b> — ${esc(g.text)} ${g.done ? '🏆' : ''}<br>
        ${g.detail ? `<span class="muted">${esc(g.detail)}</span><br>` : ''}
        Checks confirmed: ${client.checked.size}/${client.checked.size + client.missing.size}
        ${pendingChecks ? ` · Pending confirmation: ${pendingChecks}` : ''}`;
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
      <span class="muted">Automatic checks are handled by the game integration.</span>`;
  }
  setInterval(() => {
    if (activeTab === 'conn' && panel.classList.contains('open')) renderConn();
  }, 1000);

  client.on('status', () => {
    renderHeader();
    if (activeTab === 'conn' && panel.classList.contains('open')) renderConn();
  });
  client.on('connected', () => { ui.refresh(); ui.toast('Connected to Archipelago', 'success'); });
  client.on('items', ({ fresh }) => {
    if (fresh && fresh.length) {
      const names = fresh.slice(0, 3).map((item) => client.itemName(item.item)).join(', ');
      ui.toast(`📦 Received ${fresh.length} item(s): ${names}${fresh.length > 3 ? '…' : ''}`, 'success');
    }
  });
  let statsRefreshTimer = null;
  client.on('progress', () => {
    if (activeTab !== 'stats' || !panel.classList.contains('open') || statsRefreshTimer) return;
    statsRefreshTimer = setTimeout(() => {
      statsRefreshTimer = null;
      if (activeTab === 'stats' && panel.classList.contains('open')) renderStats();
    }, 500);
  });
  for (const name of ['Races','Items','Goals']) {
    const key = 'scudap.notify.' + name.toLowerCase();
    const input = $('notify' + name);
    input.checked = LS.getItem(key) !== 'off';
    input.addEventListener('change', () => LS.setItem(key, input.checked ? 'on' : 'off'));
  }
  $('checkUpdatesBtn').addEventListener('click', async () => {
    const status = $('updateStatus');
    const button = $('checkUpdatesBtn');
    button.disabled = true;
    status.textContent = 'Checking GitHub Releases…';
    try {
      const response = await fetch('https://api.github.com/repos/oLucasRFA/Scud-Race-Plus-Archipelago/releases/latest', {
        headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store',
      });
      if (response.status === 404) throw new Error('No published release is available yet.');
      if (!response.ok) throw new Error('GitHub returned HTTP ' + response.status);
      const release = await response.json();
      const latest = String(release.tag_name || '').replace(/^v/, '');
      const current = String(ScudAP.version || '0.0.0').replace(/^v/, '');
      const newer = (a, b) => {
        const aa = a.split('.').map(Number), bb = b.split('.').map(Number);
        for (let i = 0; i < Math.max(aa.length, bb.length); i++) {
          const d = (aa[i] || 0) - (bb[i] || 0);
          if (d) return d > 0;
        }
        return false;
      };
      status.textContent = latest && newer(latest, current)
        ? 'Version ' + latest + ' is available. Open: ' + release.html_url
        : 'You are using the latest published version (' + current + ').';
      if (latest && newer(latest, current)) {
        const link = document.createElement('a');
        link.href = release.html_url; link.textContent = 'View release'; link.target = '_blank'; link.rel = 'noopener';
        status.append(' ', link);
      }
    } catch (error) {
      status.textContent = 'Update check failed: ' + error.message;
    } finally { button.disabled = false; }
  });
  // Release checks are user-initiated so opening the game does not trigger an
  // unsolicited network request or compete with the first menu render.
  client.on('refused', (errs) => { ui.toast(`Connection refused: ${errs.join(', ')}`, 'warn'); ui.log(`Refused: ${errs.join(', ')}`); });
  client.on('print', ({ text, data, parts, type }) => {
    ui.log(text, { data, parts, type });
    // Notify when YOU sent an item to another player.
    if (data.type === 'ItemSend' && data.item && data.item.player === client.slot && data.receiving !== client.slot) {
      ui.toast(`📦 ${text}`, 'success');
    }
  });

  const renderStats = ScudAP.createStatsRenderer({ client, root, esc });

  // ---------------------------------------------------------------------------
  // Items
  // ---------------------------------------------------------------------------
  client.on('power', () => { if (activeTab === 'items') renderItems(); });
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
      ${s.death_link_shields ? '<h4>DeathLink Shield</h4><span>' + client.availablePower('DeathLink Shield').length + ' available</span>' : ''}
      ${s.double_rewards ? '<h4>Double Rewards</h4><span>' + client.availablePower('Double Rewards').length + ' available</span>' : ''}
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
      ? hints.map((h) => `<li><span>${esc(h.text)}</span>${game.has(h.item) ? '<span class="ok">FOUND</span>' : '<span class="warn">HINTED</span>'}</li>`).join('')
      : '<li class="muted">No global hints created yet</li>';
  }
  $('coinHintBtn').addEventListener('click', () => {
    const r = game.useCoinHint();
    if (!r.ok) ui.toast(r.error, 'warn');
  });

  // ---------------------------------------------------------------------------
  // Log / chat
  // ---------------------------------------------------------------------------
  function doSay() {
    const t = $('sayInput').value.trim();
    if (!t) return;
    if (t !== '/help' && !client.isConnected) { ui.toast('Not connected.', 'warn'); return; }
    if (t === '/help') ui.log('Send a message to chat. Use !help for server commands, !hint for hints or !players to list players.');
    else client.say(t);
    $('sayInput').value = '';
  }
  $('sayBtn').addEventListener('click', doSay);

  // ---------------------------------------------------------------------------
  // First render
  Promise.resolve(game.ready).then(() => ui.refresh());
  ui.log('Archipelago layer loaded. Press F9 to open the panel.');
})();

'use strict';
(() => {
  const panel = document.getElementById('controllerFeelContent');
  const bridge = window.scudMotion;
  if (!panel || !bridge) return;
  const card = document.createElement('details');
  card.className = 'scud-card';
  card.innerHTML = `<summary>Motion steering · DSU / Cemuhook</summary>
    <p>Start a motion server on this PC (UDP 26760). Use its pad number, then hold your controller level and center it. DSU replaces WebHID tilt while enabled.</p>
    <div class="scud-grid">
      <label>Motion source<select id="dsuSlot"><option value="-1">Off · use normal controls</option>
        <option value="0">DSU pad 1</option><option value="1">DSU pad 2</option>
        <option value="2">DSU pad 3</option><option value="3">DSU pad 4</option></select></label>
      <label>Sensor<select id="dsuMode"><option value="auto">Auto · fused roll</option><option value="accel">Accelerometer</option>
        <option value="5">Gyro · roll</option><option value="3">Gyro · pitch</option><option value="4">Gyro · yaw</option></select></label>
      <label>Full lock (degrees)<input id="dsuRange" type="number" min="10" max="120" value="45"></label>
      <label>Deadzone (degrees)<input id="dsuDead" type="number" min="0" max="9" value="2"></label>
    </div>
    <div class="scud-actions"><button type="button" id="dsuCenter">Center</button>
    <label><input id="dsuInvert" type="checkbox"> Invert</label><output id="dsuStatus" role="status"></output></div>
    <meter min="-100" max="100" value="0" id="dsuLevel" aria-label="Steering"></meter>`;
  panel.append(card);
  // Motion samples arrive many times per frame. Keep the controls themselves
  // so edits remain live without running selectors for every sensor reading.
  const controls = new Map(Array.from(card.querySelectorAll('[id^="dsu"]'), node => [node.id.slice(3), node]));
  const el = id => controls.get(id);
  const key = 'scudap.motion.v1';
  const fields = ['Slot','Mode','Range','Dead','Invert'];
  let last = 0, angle = 0, zero = null, steer = 0, live = false;
  function reset() { last = angle = steer = 0; zero = null; live = false; }
  function apply() {
    reset();
    const settings = {};
    for (const id of fields) settings[id] = id === 'Invert' ? el(id).checked : el(id).value;
    localStorage.setItem(key, JSON.stringify(settings));
    bridge.select(Number(settings.Slot));
  }
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
  for (const id of fields) {
    if (id in saved) el(id)[id === 'Invert' ? 'checked' : 'value'] = saved[id];
    el(id).onchange = apply;
  }
  el('Center').onclick = reset;
  const enabled = () => Number(el('Slot').value) >= 0;
  bridge.onSample(sample => {
    if (!enabled()) return;
    const [x,y,z] = sample;
    const mode = el('Mode').value;
    const now = performance.now();
    const dt = last ? (now - last) / 1000 : 0;
    if (dt > 0.4) reset();
    const gravity = Math.hypot(x,y,z);
    const accel = gravity > .5 && gravity < 1.6;
    const rate = sample[Number(mode) || 5];
    if (!accel && (mode === 'accel' || (!live && !rate))) return;
    const tilt = Math.atan2(x, Math.hypot(y,z)) * 180 / Math.PI;
    if (zero === null) zero = tilt;
    if (mode === 'accel') angle = tilt - zero;
    else {
      if (last && Math.abs(rate) > .5) angle += rate * dt;
      if (mode === 'auto' && accel) angle += (tilt - zero - angle) * Math.min(1, dt * 6);
    }
    angle = Math.max(-180, Math.min(180, angle));
    const dead = Math.min(9, Math.max(0, +el('Dead').value));
    const range = Math.min(120, Math.max(10, +el('Range').value));
    steer = Math.sign(angle) * Math.min(100, Math.max(0, Math.abs(angle) - dead) * 100 / (range - dead));
    if (el('Invert').checked) steer *= -1;
    last = now;
    live = true;
  });
  const ready = () => live && performance.now() - last < 400;
  window.ScudAP.motion = {
    get enabled() { return enabled(); },
    read(stick) { return ready() && Math.abs(stick) <= 8 ? Math.round(steer) : stick; },
  };
  let statusTimer = null;
  function updateStatus() {
    el('Level').value = ready() ? steer : 0;
    el('Status').textContent = !enabled() ? 'Off' : ready() ? 'Live · ' + Math.round(steer) + '%' : 'Waiting for motion · stick active';
  }
  function syncStatusTimer() {
    if (card.open && statusTimer === null) {
      updateStatus();
      statusTimer = setInterval(updateStatus, 100);
    } else if (!card.open && statusTimer !== null) {
      clearInterval(statusTimer);
      statusTimer = null;
    }
  }
  card.addEventListener('toggle', syncStatusTimer);
  syncStatusTimer();
  if (enabled()) apply();
})();

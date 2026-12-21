'use strict';
(() => {
  const AP = window.ScudAP;
  const host = document.getElementById('scudap-host');
  const root = host && host.shadowRoot;
  if (!AP || !root || !AP.client || !AP.game) return;
  const LS = localStorage;
  const statsTab = root.querySelector('.tab[data-tab="stats"]');
  if (!statsTab) return;

  const style = document.createElement('style');
  style.textContent = '.scud-race-hud{position:fixed;left:18px;bottom:18px;z-index:2147483640;min-width:260px;max-width:min(360px,calc(100vw - 36px));padding:11px 13px;color:#e9edf2;background:linear-gradient(145deg,rgba(22,29,40,.94),rgba(7,11,18,.94));border:1px solid #67788f;border-top:3px solid #3478e5;border-radius:4px;box-shadow:0 8px 25px #0008;font:12px Arial,sans-serif;pointer-events:none}.scud-race-hud[hidden]{display:none}.scud-race-hud header{display:flex;justify-content:space-between;gap:12px;font-weight:700;letter-spacing:.08em;color:#fff;margin-bottom:8px}.scud-race-hud .hud-live{color:#73b4ff}.scud-race-hud .hud-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.scud-race-hud .hud-cell{background:#ffffff0b;border:1px solid #ffffff17;padding:6px 7px}.scud-race-hud small{display:block;color:#aeb9c8;font-size:9px;letter-spacing:.08em;text-transform:uppercase}.scud-race-hud strong{display:block;color:#fff;font-size:15px;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.scud-race-hud footer{margin-top:8px;padding-top:7px;border-top:1px solid #ffffff24;color:#cbd5e1}.scud-hud-settings{margin-top:10px}.scud-hud-settings .toggle-row{display:flex;align-items:center;gap:8px;margin:7px 0;color:#d7dee8}.scud-hud-settings input{accent-color:#3478e5}';
  root.appendChild(style);

  const hud = document.createElement('aside');
  hud.className = 'scud-race-hud';
  hud.setAttribute('aria-live','polite');
  hud.innerHTML = '<header><span>SCUD RACE × ARCHIPELAGO</span><span class="hud-live">LIVE</span></header>' +
    '<div class="hud-grid"><div class="hud-cell"><small>Course</small><strong id="hudCourse">Waiting</strong></div>' +
    '<div class="hud-cell"><small>Position</small><strong id="hudPosition">--</strong></div>' +
    '<div class="hud-cell"><small>Lap</small><strong id="hudLap">--</strong></div>' +
    '<div class="hud-cell"><small>Overtakes</small><strong id="hudOvertakes">--</strong></div></div>' +
    '<footer id="hudGoal">Connect to Archipelago for goal progress.</footer>';
  root.appendChild(hud);

  const settings = document.createElement('section');
  settings.className = 'info-card scud-hud-settings';
  settings.innerHTML = '<div class="card-heading"><h4>Race overlay and alerts</h4><span>LOCAL SETTINGS</span></div>' +
    '<label class="toggle-row"><input id="hudEnabled" type="checkbox"> Show race HUD</label>' +
    '<label class="toggle-row"><input id="hudSound" type="checkbox"> Play sounds for important events</label>' +
    '<label class="toggle-row"><input id="hudQuiet" type="checkbox"> Hide low-priority notifications</label>' +
    '<label>HUD position<select id="hudPosition"><option value="bottom-left">Bottom left</option><option value="bottom-right">Bottom right</option><option value="top-left">Top left</option><option value="top-right">Top right</option></select></label>' +
    '<label>HUD size<select id="hudSize"><option value="0.85">Small</option><option value="1" selected>Normal</option><option value="1.15">Large</option></select></label>' +
    '<label>HUD opacity <input id="hudOpacity" type="range" min="35" max="100" step="5" value="92"></label>' +
    '<small class="muted">These preferences apply only to this computer.</small>';
  statsTab.appendChild(settings);

  const enabled = settings.querySelector('#hudEnabled');
  const sound = settings.querySelector('#hudSound');
  const quiet = settings.querySelector('#hudQuiet');
  const position = settings.querySelector('#hudPosition');
  const size = settings.querySelector('#hudSize');
  const opacity = settings.querySelector('#hudOpacity');
  enabled.checked = LS.getItem('scudap.hud.enabled') === 'on';
  sound.checked = LS.getItem('scudap.notify.sound') === 'on';
  quiet.checked = LS.getItem('scudap.notify.quiet') === 'on';
  position.value = LS.getItem('scudap.hud.position') || 'bottom-left';
  if (!['bottom-left','bottom-right','top-left','top-right'].includes(position.value)) position.value='bottom-left';
  size.value = ['0.85','1','1.15'].includes(LS.getItem('scudap.hud.size')) ? LS.getItem('scudap.hud.size') : '1';
  opacity.value = String(Math.max(35,Math.min(100,Number(LS.getItem('scudap.hud.opacity')) || 92)));
  hud.hidden = !enabled.checked;
  enabled.addEventListener('change', () => {
    LS.setItem('scudap.hud.enabled',enabled.checked ? 'on' : 'off');
    hud.hidden = !enabled.checked;
    render();
  });
  sound.addEventListener('change', () => LS.setItem('scudap.notify.sound',sound.checked ? 'on' : 'off'));
  quiet.addEventListener('change', () => LS.setItem('scudap.notify.quiet',quiet.checked ? 'on' : 'off'));
  function applyLayout() {
    const positions = {
      'bottom-left': {left:'18px',right:'auto',top:'auto',bottom:'18px',origin:'bottom left'},
      'bottom-right': {left:'auto',right:'18px',top:'auto',bottom:'18px',origin:'bottom right'},
      'top-left': {left:'18px',right:'auto',top:'18px',bottom:'auto',origin:'top left'},
      'top-right': {left:'auto',right:'18px',top:'18px',bottom:'auto',origin:'top right'},
    };
    const p=positions[position.value] || positions['bottom-left'];
    hud.style.left=p.left;hud.style.right=p.right;hud.style.top=p.top;hud.style.bottom=p.bottom;
    hud.style.transformOrigin=p.origin;
    hud.style.transform='scale(' + size.value + ')';
    hud.style.opacity=String(Number(opacity.value)/100);
    LS.setItem('scudap.hud.position',position.value);
    LS.setItem('scudap.hud.size',size.value);
    LS.setItem('scudap.hud.opacity',opacity.value);
  }
  for(const control of [position,size,opacity]) control.addEventListener('input',applyLayout);
  applyLayout();

  let audioContext = null;
  function beep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioContext = audioContext || new Ctx();
      if (audioContext.state === 'suspended') audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 740;
      gain.gain.setValueAtTime(.0001,audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(.07,audioContext.currentTime + .015);
      gain.gain.exponentialRampToValueAtTime(.0001,audioContext.currentTime + .14);
      oscillator.connect(gain); gain.connect(audioContext.destination);
      oscillator.start(); oscillator.stop(audioContext.currentTime + .15);
    } catch (_) { /* Audio is optional and may be unavailable. */ }
  }
  const originalToast = AP.ui && AP.ui.toast;
  if (typeof originalToast === 'function' && !AP.ui.__priorityToast) {
    AP.ui.toast = function(text,kind) {
      const important = ['goal','death','unlock','warn'].includes(kind);
      if (LS.getItem('scudap.notify.quiet') === 'on' && !important && kind === 'info') return;
      if (LS.getItem('scudap.notify.sound') === 'on' && important) beep();
      return originalToast.call(AP.ui,text,kind);
    };
    AP.ui.__priorityToast = true;
  }

  const byId = id => hud.querySelector('#hud' + id);
  const numberFrom = value => {
    const match = String(value ?? '').match(/\d+/);
    return match ? Number(match[0]) : null;
  };
  function nextMilestone(kind,total) {
    const field = kind === 'overtakes' ? 'overtake_milestones' : 'lap_milestones';
    const values = AP.client.slotData && AP.client.slotData[field];
    if (!Array.isArray(values)) return null;
    return values.find(n => n > total) || null;
  }
  function render() {
    if (!enabled.checked) return;
    const game = AP.game, client = AP.client;
    const race = game.race;
    const live = game.live || {};
    const addresses = game.addresses || {};
    const posLabel = addresses.positionValues && addresses.positionValues[String(live.currentPosition)];
    const pos = numberFrom(posLabel) || (Number.isInteger(live.currentPosition) ? live.currentPosition + 1 : null);
    const lapLabel = addresses.lapValues && addresses.lapValues[String(live.currentLap)];
    const lap = numberFrom(lapLabel);
    const shared = client.getSharedProgress ? client.getSharedProgress() : {totals:{}};
    const over = race ? Number(race.overtakes)||0 : 0;
    const laps = race ? Number(race.completedLaps)||0 : 0;
    const overNext = nextMilestone('overtakes',shared.totals?.overtakes || 0);
    const lapNext = nextMilestone('laps',shared.totals?.laps || 0);
    byId('Course').textContent = race?.variant || 'Waiting for race';
    byId('Position').textContent = pos ? 'P' + pos : '--';
    byId('Lap').textContent = lap ? lap + (race ? ' · +' + laps : '') : '--';
    byId('Overtakes').textContent = race ? over + (overNext ? ' · next ' + overNext : '') : '--';
    const goal = client.isConnected ? game.goalProgress() : null;
    const next = [];
    if (overNext) next.push('Overtakes: ' + overNext);
    if (lapNext) next.push('Laps: ' + lapNext);
    byId('Goal').textContent = goal ? 'Goal: ' + goal.text + (next.length ? ' · Next ' + next.join(' / ') : '')
      : 'Connect to Archipelago for goal progress.';
  }
  AP.client.on('progress',render);
  AP.client.on('checked',render);
  AP.client.on('items',render);
  AP.client.on('status',render);
  setInterval(render,250);
  render();
})();
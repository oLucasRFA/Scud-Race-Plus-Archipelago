'use strict';
(function (root) {
  // Pixel budgets, including overscan. The existing cadence controller still
  // lowers and restores scale within the selected ceiling.
  function budget(profile, thermal) {
    if (profile === 'performance') return 960 * 540;
    if (profile === 'quality') return 1600 * 900;
    if (profile === 'auto' && thermal >= 2) return thermal >= 3 ? 854 * 480 : 960 * 540;
    return 1280 * 720;
  }
  if (typeof module !== 'undefined') { module.exports = {budget}; return; }
  function mount() {
    const choice = document.getElementById('raceProfile');
    if (!choice) return;
    const ap = root.ScudAP;
    const label = document.getElementById('raceThermal');
    const enabled = document.getElementById('racePerformance');
    const key = 'scudap.android.raceProfile';
    const names = ['normal','light','moderate','severe','critical','emergency','shutdown'];
    choice.value = localStorage.getItem(key) || 'auto';
    if (!choice.value) choice.value = 'auto';
    function update() {
      const thermal = ap.diagnostics?.system?.thermal;
      ap.racePixelBudget = budget(choice.value, thermal);
      label.textContent = 'Thermal status · ' + (names[thermal] || 'unavailable') +
        ' · ' + (ap.racePixelBudget / 1e6).toFixed(2) + ' MP maximum';
    }
    const sample = () => {
      if (!document.hidden && enabled.checked && !enabled.disabled) ap.diagnostics?.refresh();
    };
    choice.onchange = () => { localStorage.setItem(key, choice.value); update(); sample(); };
    enabled.addEventListener('change', sample);
    document.addEventListener('visibilitychange', sample);
    document.addEventListener('scudsystem', update);
    update();
    const feedback = document.createElement('label');
    feedback.innerHTML = '<input type="checkbox" id="raceHaptics"><span>Archipelago race vibration</span>';
    label.after(feedback);
    const haptics = feedback.querySelector('input');
    haptics.checked = localStorage.getItem('scudap.android.haptics') === 'on';
    haptics.disabled = !root.ScudDiagnostics;
    const pulse = kind => {
      if (haptics.checked && !document.hidden) root.ScudDiagnostics?.postMessage('haptic:' + kind);
    };
    haptics.onchange = () => {
      localStorage.setItem('scudap.android.haptics', haptics.checked ? 'on' : 'off');
      pulse('laps');
    };
    if (ap.client) ap.client.on('drive', kind => pulse(kind));
    else document.addEventListener('scudclientready', () => ap.client.on('drive', kind => pulse(kind)), {once:true});
    if (root.ScudDiagnostics) {
      sample();
      setInterval(sample, 15000);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, {once:true});
  else mount();
})(typeof window === 'undefined' ? globalThis : window);

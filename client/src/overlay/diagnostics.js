'use strict';
(function mount() {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
    return;
  }
  const ap = window.ScudAP;
  if (!ap.benchmark) return;
  const { card } = ap.benchmark;
  const bridge = window.ScudDiagnostics;
  const thermal = ['None', 'Light', 'Moderate', 'Severe', 'Critical', 'Emergency', 'Shutdown'];
  const status = document.createElement('p');
  status.className = 'muted';
  status.setAttribute('role', 'status');
  const save = document.createElement('button');
  save.className = 'btn sec';
  save.textContent = 'Export diagnostics (JSON)';
  save.disabled = true;
  card.append(save, status);
  let system = null;
  let saving = false;
  const platform = () => {
    const renderer = window.__scud?.renderer;
    const gpu = renderer?.device?.adapterInfo;
    return {
      browser: navigator.userAgent.match(/(?:Chrome|Chromium)\/[\d.]+/)?.[0] || null,
      cores: navigator.hardwareConcurrency || null, pixelRatio: window.devicePixelRatio,
      gpu: gpu ? [gpu.vendor, gpu.architecture, gpu.description].filter(Boolean).join(' ') : null,
      wasmMiB: (ap.engine.memory?.buffer.byteLength || 0) / 1048576,
      gpuTilegen: renderer?.gpuTilegen ?? null, scale: renderer?.drsScale ?? null,
      energy: renderer?.energyProfile || 'off', android: system,
    };
  };
  function describe() {
    const s = ap.benchmark.report?.summary;
    const info = system ? [system.model, 'WebView ' + system.webView,
      'Thermal status ' + (thermal[system.thermal] || 'unavailable')] : [];
    if (s) info.push('CPU per submission ' + s.submissionMs + ' ms', s.over33ms + ' frames over 33.3 ms');
    status.textContent = info.join(' · ');
  }
  if (bridge) {
    bridge.onmessage = event => {
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (msg.type === 'system') {
        system = {model: msg.model, android: msg.android, webView: msg.webView, thermal: msg.thermal};
        document.dispatchEvent(new Event('scudsystem'));
        if (!saving) describe();
      } else if (msg.type === 'result') {
        saving = false;
        save.disabled = !ap.benchmark.report;
        status.textContent = msg.status;
      }
    };
  }
  ap.diagnostics = {
    get system() { return system; },
    refresh() { bridge?.postMessage('system'); },
  };
  if (document.getElementById('raceProfile')) ap.diagnostics.refresh();
  card.querySelector('#benchStart').addEventListener('click', () => {
    save.disabled = true;
    status.textContent = '';
    ap.diagnostics.refresh();
  });
  card.addEventListener('benchmarkcomplete', () => {
    save.disabled = saving;
    describe();
    ap.diagnostics.refresh();
  });
  save.onclick = async () => {
    const report = ap.benchmark.report;
    if (saving || !report) return;
    const json = JSON.stringify({schema: 1, ...report, device: platform()});
    try {
      if (bridge) {
        saving = save.disabled = true;
        status.textContent = 'Choose where to save the report.';
        bridge.postMessage(json);
      } else if (location.hostname === 'appassets.androidplatform.net') {
        await navigator.clipboard.writeText(json);
        status.textContent = 'File picker unavailable. JSON copied to clipboard.';
      } else {
        const a = document.createElement('a');
        a.download = 'scudrace-benchmark.json';
        a.href = URL.createObjectURL(new Blob([json], {type: 'application/json'}));
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      }
    } catch {
      saving = save.disabled = false;
      status.textContent = 'Could not export the diagnostic report.';
    }
  };
})();

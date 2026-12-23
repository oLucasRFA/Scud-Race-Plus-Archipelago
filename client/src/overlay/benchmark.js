'use strict';
// Separate from the port's manual diagnostics. Attaches only while armed.
(function mount() {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
    return;
  }
  const AP = window.ScudAP;
  const root = document.getElementById('scudap-host')?.shadowRoot;
  const tab = root?.querySelector('.tab[data-tab="stats"]');
  if (!tab) return;
  const panel = root.querySelector('.panel');
  const overlay = document.getElementById('overlay');
  const card = document.createElement('section');
  card.className = 'info-card';
  card.innerHTML = `<div class="card-heading"><h4>Race benchmark</h4><span>LOCAL</span></div>
    <p class="muted">Measure up to 30 seconds of racing. Start before or during a race. Pauses and menus are excluded.</p>
    <div class="row"><button class="btn" id="benchStart">Start benchmark</button>
    <button class="btn sec" id="benchStop" disabled>Stop</button></div>
    <div id="benchStatus" role="status" style="white-space:pre-line;line-height:1.6">Ready</div>`;
  tab.appendChild(card);
  const el = name => card.querySelector('#bench' + name);
  const status = el('Status');
  let rows, last, elapsed, started, report, timer;
  const round = n => Math.round(n * 100) / 100;
  function summarize() {
    const times = rows.map(f => f.ms).sort((a,b) => a-b);
    const percentile = p => times[Math.ceil(p * times.length) - 1];
    const low = times.slice(-Math.ceil(times.length / 100));
    const lastFrame = rows[rows.length-1];
    const total = key => rows.reduce((s, f) => s + f[key], 0);
    return {
      frames: rows.length, durationMs: round(elapsed),
      fps: round(1000 * rows.length / elapsed), simulationHz: round(1000 * total('fields') / elapsed),
      low1: round(1000 * low.length / low.reduce((s,n) => s+n, 0)),
      p50Ms: percentile(.5), p95Ms: percentile(.95), p99Ms: percentile(.99),
      over33ms: times.filter(t => t > 1000 / 30).length,
      submissionMs: round(total('cpuMs') / rows.length),
      targetPeakMiB: round(Math.max(...rows.map(f => f.bytes)) / 1048576),
      width: lastFrame.width, height: lastFrame.height,
    };
  }
  function stop(reason) {
    AP.raceProbe = null;
    clearInterval(timer);
    observer.disconnect();
    document.removeEventListener('visibilitychange', resetInterval);
    el('Start').disabled = false;
    el('Stop').disabled = true;
    last = null;
    if (!rows.length) {
      status.textContent = 'No racing frames measured. Try again during Single Player.';
      return;
    }
    const s = summarize();
    report = { version: AP.version, started, reason, summary:s, frames:rows };
    status.textContent = `${s.fps} FPS · 1% low ${s.low1} FPS · ${s.simulationHz} Hz
Frame time · median ${s.p50Ms} / p95 ${s.p95Ms} / p99 ${s.p99Ms} ms
${s.frames} frames · ${(elapsed/1000).toFixed(1)} s · ${s.width} × ${s.height}
Target and draw buffers · peak ${s.targetPeakMiB} MiB`;
    card.dispatchEvent(new CustomEvent('benchmarkcomplete', {detail:report}));
  }
  function record(f) {
    const { ram, memory } = AP.engine;
    const host = window.__scud?.host;
    if (!ram || !memory || !host || host.paused || host.stopped || document.hidden ||
        panel.classList.contains('open') || (overlay && !overlay.hidden)) {
      last = null;
      return;
    }
    let phase;
    try {
      phase = AP.mem.read('ram', 0x104004, 'u8');
    } catch {
      // A worker restart can briefly invalidate the RAM region.
      last = null;
      return;
    }
    if (phase !== 21) {
      last = null;
      if (rows.length) stop('race ended');
      return;
    }
    const prev = last;
    last = { now:f.now, fields:host.fields };
    if (!prev || f.now <= prev.now || host.fields < prev.fields) return;
    const ms = f.now - prev.now;
    rows.push({ms:round(ms), fields:host.fields-prev.fields, cpuMs:round(f.cpuMs),
      width:f.targetWidth, height:f.targetHeight, bytes:f.targetBytes+f.drawBufferBytes});
    elapsed += ms;
    if (elapsed >= 30000 || rows.length >= 10000) stop('complete');
  }
  el('Start').onclick = () => {
    rows = []; last = null; report = null; elapsed = 0; started = new Date().toISOString();
    el('Start').disabled = true;
    el('Stop').disabled = false;
    document.addEventListener('visibilitychange', resetInterval);
    observer.observe(panel, {attributes:true, attributeFilter:['class']});
    if (overlay) observer.observe(overlay, {attributes:true, attributeFilter:['hidden']});
    AP.raceProbe = record;
    const update = () => { status.textContent = rows.length
      ? 'Recording · ' + (elapsed/1000).toFixed(1) + ' / 30 s. Close menus to continue.'
      : 'Waiting for a race. Close the panel to begin.'; };
    update();
    timer = setInterval(update, 500);
  };
  el('Stop').onclick = () => stop('stopped');
  function resetInterval() { last = null; }
  const observer = new MutationObserver(resetInterval);
  AP.benchmark = { get report() { return report; }, card };
})();

'use strict';
(() => {
  const ScudAP = window.ScudAP;
  if (!ScudAP) return;

  // Stats rendering is isolated from the panel's connection, item and chat UI.
  // Dependencies are injected by ap-ui.js after the Shadow DOM is mounted.
  ScudAP.createStatsRenderer = function ({ client, root, esc }) {
    const $ = (id) => root.getElementById(id);
    return function renderStats() {
          const box = $('statsSummary');
          const list = $('raceHistory');
          if (!client.isConnected) {
            box.textContent = 'Connect to Archipelago to load synchronized race history.';
            list.innerHTML = '<li>No synchronized races yet.</li>';
            return;
          }
          const stats = client.getSharedProgress ? client.getSharedProgress() : { records: [], races: 0, wins: 0, podiums: 0, laps: 0, overtakes: 0 };
          const checked = client.checked ? client.checked.size : 0;
          const total = checked + (client.missing ? client.missing.size : 0);
          const completion = total ? Math.round(checked * 100 / total) : 0;
          const best = stats.records.length ? Math.min(...stats.records.map((r) => Number(r.position) || 40)) : null;
          const average = stats.records.length
            ? (stats.records.reduce((sum, r) => sum + (Number(r.position) || 0), 0) / stats.records.length).toFixed(1) : '—';
          const uniqueCourses = new Set(stats.records.map((r) => r.variant).filter(Boolean)).size;
          const durations = stats.records.filter(r => r.durationMs !== null && r.durationMs !== undefined).map((r) => Number(r.durationMs)).filter(n => Number.isFinite(n) && n >= 0);
          const formatDuration = ms => {
            const seconds = Math.floor(ms / 1000);
            return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
          };
          const averageDuration = durations.length ? formatDuration(durations.reduce((a,b)=>a+b,0) / durations.length) : '—';
          const shortestDuration = durations.length ? formatDuration(Math.min(...durations)) : '—';
          const courseBest = new Map();
          for (const r of stats.records) {
            if (r.durationMs === null || r.durationMs === undefined) continue;
            const duration = Number(r.durationMs);
            if (!Number.isFinite(duration) || duration < 0 || !r.variant) continue;
            courseBest.set(r.variant, Math.min(courseBest.get(r.variant) ?? Infinity, duration));
          }
          const courseBestText = Array.from(courseBest.entries()).sort((a,b)=>a[1]-b[1]).slice(0,4)
            .map(([name,ms])=>esc(name) + ' ' + formatDuration(ms)).join(' · ') || 'No timed sessions yet';
          box.innerHTML = `<b>${stats.races}</b> recent races · <b>${stats.wins}</b> wins (${stats.races ? Math.round(stats.wins * 100 / stats.races) : 0}% win rate) · <b>${stats.podiums}</b> Top 3 finishes<br>
            <b>${stats.laps}</b> completed laps · <b>${stats.overtakes}</b> overtakes<br>
            <b>${uniqueCourses}</b> distinct variants · best finish <b>${best === null ? '—' : 'P' + best}</b> · average finish <b>${average}</b><br>
            Observed session duration: average <b>${averageDuration}</b> · shortest <b>${shortestDuration}</b><br>
            <small class="muted">Durations use the client's wall clock, not the game's official timer. Shortest observed session by course: ${courseBestText}.</small><br>
            <b>${checked}/${total}</b> locations checked (${completion}%)<br>
            Milestones across computers: <b>${stats.totals?.races || 0}</b> finishes ·
            <b>${stats.totals?.laps || 0}</b> laps · <b>${stats.totals?.overtakes || 0}</b> overtakes`;
          const recent = stats.records.slice().sort((a, b) => (b.recordedAt || 0) - (a.recordedAt || 0)).slice(0, 20);
          list.innerHTML = recent.length ? recent.map((r) => {
            const date = r.recordedAt ? new Date(r.recordedAt).toLocaleString() : 'Unknown date';
            return `<li><span><b>${esc(r.variant || 'Unknown course')}</b><br><small>${esc(r.car || 'Unknown car')} · ${esc(date)}</small></span><b>P${Number(r.position) || '?'}</b></li>`;
          }).join('') : '<li>No synchronized races yet.</li>';
    };
  };
})();

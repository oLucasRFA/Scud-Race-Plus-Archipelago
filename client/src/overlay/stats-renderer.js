'use strict';
(() => {
  const ScudAP = window.ScudAP;
  if (!ScudAP) return;
  ScudAP.createStatsRenderer = function ({ client, root, esc }) {
    const $ = id => root.getElementById(id);
    return function renderStats() {
      const box = $('statsSummary'), list = $('raceHistory');
      if (!client.isConnected) {
        box.textContent = 'Connect to Archipelago to load synchronized race history.';
        list.innerHTML = '<li>No synchronized races yet.</li>';
        return;
      }
      const stats = client.getSharedProgress ? client.getSharedProgress()
        : { records: [], races: 0, wins: 0, podiums: 0, laps: 0, overtakes: 0, totals: {} };
      const checked = client.checked ? client.checked.size : 0;
      const total = checked + (client.missing ? client.missing.size : 0);
      const completion = total ? Math.round(checked * 100 / total) : 0;
      const best = stats.records.length ? Math.min(...stats.records.map(record => Number(record.position) || 40)) : null;
      const average = stats.records.length
        ? (stats.records.reduce((sum, record) => sum + (Number(record.position) || 0), 0) / stats.records.length).toFixed(1) : '—';
      const uniqueCourses = new Set(stats.records.map(record => record.variant).filter(Boolean)).size;
      const durations = stats.records.filter(record => record.durationMs !== null && record.durationMs !== undefined)
        .map(record => Number(record.durationMs)).filter(value => Number.isFinite(value) && value >= 0);
      const formatDuration = ms => {
        const seconds = Math.floor(ms / 1000);
        return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
      };
      const averageDuration = durations.length ? formatDuration(durations.reduce((a, b) => a + b, 0) / durations.length) : '—';
      const shortestDuration = durations.length ? formatDuration(Math.min(...durations)) : '—';
      const tiles = [
        ['races', '🏁', 'Races', stats.races, 'Completed sessions'],
        ['wins', '🥇', 'Wins', stats.wins, 'First-place finishes'],
        ['podiums', '🏆', 'Top 3', stats.podiums, 'Podium finishes'],
        ['laps', '↻', 'Laps', stats.laps, 'Completed laps'],
        ['overtakes', '↗', 'Overtakes', stats.overtakes, 'Cars passed'],
        ['checks', '✓', 'Checks', checked + '/' + total, completion + '% complete'],
      ];
      box.innerHTML = '<div class="stats-tiles">' + tiles.map(tile =>
        '<div class="stats-tile stats-' + tile[0] + '">' +
        '<span class="stats-icon" aria-hidden="true">' + tile[1] + '</span>' +
        '<span class="stats-tile-copy"><small>' + tile[2] + '</small><strong>' + tile[3] +
        '</strong><em>' + tile[4] + '</em></span></div>').join('') + '</div>' +
        '<div class="stats-footline"><span>Best finish <b>' + (best === null ? '—' : 'P' + best) +
        '</b></span><span>Average finish <b>' + average + '</b></span><span>Courses <b>' + uniqueCourses + '</b></span></div>' +
        '<div class="stats-footline"><span>Average observed session <b>' + averageDuration +
        '</b></span><span>Shortest observed session <b>' + shortestDuration + '</b></span></div>' +
        '<small class="muted">Session durations use the client clock, not the game timer. Milestone totals are shared across devices.</small>';
      const recent = stats.records.slice().sort((a, b) => (b.recordedAt || 0) - (a.recordedAt || 0)).slice(0, 20);
      list.innerHTML = recent.length ? recent.map(record => {
        const date = record.recordedAt ? new Date(record.recordedAt).toLocaleString() : 'Unknown date';
        return '<li><span><b>' + esc(record.variant || 'Unknown course') + '</b><br><small>' +
          esc(record.car || 'Unknown car') + ' · ' + esc(date) + '</small></span><b>P' +
          (Number(record.position) || '?') + '</b></li>';
      }).join('') : '<li>No synchronized races yet.</li>';
    };
  };
})();

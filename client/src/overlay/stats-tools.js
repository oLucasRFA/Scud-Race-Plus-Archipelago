'use strict';
(() => {
  const AP = window.ScudAP;
  const host = document.getElementById('scudap-host');
  const root = host && host.shadowRoot;
  if (!AP || !root || !AP.client) return;
  const client = AP.client;
  const tab = root.querySelector('.tab[data-tab="stats"]');
  const panel = root.querySelector('.panel');
  if (!tab || !panel) return;
  const box = document.createElement('section');
  box.className = 'info-card';
  box.innerHTML = '<div class="card-heading"><h4>Export and compare</h4><span>RACE DATA</span></div>' +
    '<div class="row"><button class="btn sec" id="exportCsv" type="button">Export CSV</button>' +
    '<button class="btn sec" id="exportJson" type="button">Export JSON</button></div>' +
    '<div class="card-heading" style="margin-top:12px"><h4>Multiworld standings</h4><span>SCUD RACE SLOTS</span></div>' +
    '<div id="playerComparison" class="muted">Connect to compare Scud Race players in this team.</div>';
  tab.appendChild(box);
  const recordsBox = document.createElement('section');
  recordsBox.className = 'info-card';
  recordsBox.innerHTML = '<div class="card-heading"><h4>Personal records</h4></div><div style="white-space:pre-line"></div>';
  tab.appendChild(recordsBox);
  function renderRecords() {
    const timing = AP.timing;
    const groups = timing.best(client.isConnected ? client.getSharedProgress().records : []);
    const lines = [];
    for (const {race:r, lap} of groups.values()) {
      lines.push([r.variant, r.car, r.transmission || 'Any', r.lapTicks.length + ' laps'].join(' · ') +
        '\nBest race ' + timing.format(r.raceTicks) + ' · Best lap ' + timing.format(lap));
    }
    recordsBox.lastElementChild.textContent = lines.join('\n\n') || 'Complete a timed race to set a record.';
  }
  function getRecords(data) {
    const records = [];
    if (!data || typeof data !== 'object') return records;
    for (const [key, value] of Object.entries(data)) {
      if (key.startsWith('_history_') && Array.isArray(value)) records.push(...value);
      else if (!key.startsWith('_') && value && typeof value === 'object' && value.id
          && Number.isFinite(Number(value.position))) records.push(value);
    }
    const unique = new Map(records.filter(r => r && r.id).map(r => [String(r.id), r]));
    return Array.from(unique.values()).sort((a, b) => (a.recordedAt || 0) - (b.recordedAt || 0));
  }
  function getTotals(data) {
    const result = { overtakes: 0, laps: 0, races: 0 };
    if (!data || typeof data !== 'object') return result;
    for (const kind of Object.keys(result)) {
      let sum = 0;
      for (const [key, value] of Object.entries(data)) {
        if (key.startsWith('_device_') && !key.includes('_baseline_') && key.endsWith('_' + kind)) {
          sum += Math.max(0, Number(value) || 0);
        }
      }
      const legacy = Math.max(Number(data['_total_' + kind]) || 0, Number(data._totals && data._totals[kind]) || 0);
      const base = Number.isFinite(Number(data['_legacy_base_' + kind])) ? Number(data['_legacy_base_' + kind]) : legacy;
      result[kind] = Math.max(legacy, base) + sum;
    }
    return result;
  }
  function stats(data) {
    const records = getRecords(data);
    return { races: records.length, wins: records.filter(r => Number(r.position) === 1).length,
      podiums: records.filter(r => Number(r.position) <= 3).length, totals: getTotals(data) };
  }
  const ranking = document.createElement('section');
  ranking.className = 'info-card';
  ranking.innerHTML = '<div class="card-heading"><h4>Time trials</h4><span>TEAM</span></div>' +
    '<select aria-label="Time trial class"></select><div style="white-space:pre-line"></div>';
  tab.appendChild(ranking);
  const category = ranking.querySelector('select');
  let boards = new Map();
  function showBoard() {
    const entries = boards.get(category.value) || [];
    let rank = 0;
    const rows = entries.map(({name,race,lap},index) => {
      const gap = race.raceTicks - entries[0].race.raceTicks;
      if (!index || entries[index-1].race.raceTicks !== race.raceTicks) rank = index + 1;
      return rank + '. ' + name + ' · ' + AP.timing.format(race.raceTicks) +
        (gap ? ' (+' + AP.timing.format(gap) + ')' : '') + ' · Lap ' + AP.timing.format(lap);
    });
    ranking.lastElementChild.textContent = rows.join('\n') || 'No timed finishes in this team yet.';
    category.hidden = !entries.length;
  }
  category.onchange = showBoard;
  function teamData() {
    if (!client.isConnected) return [];
    const slots = new Map([[client.slot, client.sharedProgress || {}]]);
    for (const {slot,key} of requestedKeys) {
      if (slot !== client.slot && remote.has(key)) slots.set(slot,remote.get(key));
    }
    return Array.from(slots, ([slot,data]) => ({slot,name:client.playerName(slot),data}));
  }
  function updateBoards() {
    const players = teamData();
    const before = category.value;
    boards = AP.timing.standings(players.map(({slot,name,data}) => ({slot,name,records:getRecords(data)})));
    category.replaceChildren();
    for (const [k, entries] of boards) {
      const r = entries[0].race;
      const label = [r.variant, r.car, r.transmission || 'Any', r.lapTicks.length + ' laps'].join(' · ');
      category.add(new Option(label, k));
    }
    if (boards.has(before)) category.value = before;
    showBoard();
  }
  const remote = new Map();
  let requestedKeys = [];
  function isComparisonVisible() {
    return panel.classList.contains('open') && tab.classList.contains('active');
  }
  function renderComparison() {
    if (!isComparisonVisible()) return;
    renderRecords();
    updateBoards();
    const target = box.querySelector('#playerComparison');
    if (!client.isConnected) { target.textContent = 'Connect to compare Scud Race players in this team.'; return; }
    const rows = [{ name: client.playerName(client.slot), ...stats(client.sharedProgress || {}) }];
    for (const player of requestedKeys) {
      if (player.slot === client.slot) continue;
      const data = remote.get(player.key);
      rows.push(data ? { name: client.playerName(player.slot), ...stats(data) }
        : { name: client.playerName(player.slot), waiting: true });
    }
    const table = document.createElement('table');
    table.className = 'list';
    const thead = document.createElement('thead');
    const header = document.createElement('tr');
    for (const label of ['Player', 'Races', 'Wins', 'Top 3', 'Laps', 'Overtakes']) {
      const th = document.createElement('th'); th.textContent = label; header.appendChild(th);
    }
    thead.appendChild(header); table.appendChild(thead);
    const body = document.createElement('tbody');
    for (const row of rows) {
      const line = document.createElement('tr');
      const values = [row.name, row.waiting ? '…' : row.races, row.waiting ? '…' : row.wins,
        row.waiting ? '…' : row.podiums, row.waiting ? '…' : row.totals.laps,
        row.waiting ? '…' : row.totals.overtakes];
      for (const value of values) { const cell = document.createElement('td'); cell.textContent = String(value); line.appendChild(cell); }
      body.appendChild(line);
    }
    table.appendChild(body); target.replaceChildren(table);
    const note = document.createElement('small');
    note.className = 'muted';
    note.textContent = 'Race history and cumulative milestones are synchronized through Archipelago DataStorage.';
    target.appendChild(note);
  }
  function requestPlayerStats() {
    if (!isComparisonVisible() || !client.isConnected || !client.roomInfo || !client.roomInfo.seed_name) return;
    const players = (client.players || []).filter(player => Number(player.team) === Number(client.team)
      && player.slot !== undefined && player.slot !== null
      && client.gameOfPlayer(player.slot) === window.ScudAPData.GAME_NAME);
    const seed = client.roomInfo.seed_name;
    requestedKeys = players.map(player => ({ slot: player.slot,
      key: 'scudrace_progress_' + seed + '_' + client.team + '_' + player.slot }));
    const keys = requestedKeys.filter(player => player.slot !== client.slot).map(player => player.key);
    if (keys.length) client.send({ cmd: 'Get', keys: Array.from(new Set(keys)) });
    renderComparison();
  }
  function download(name, type, text) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  function csvCell(value) {
    const text = value === null || value === undefined ? '' : String(value);
    return '"' + text.replace(/"/g, '""') + '"';
  }
  function exportRecords(format) {
    const records = client.getSharedProgress ? client.getSharedProgress().records : [];
    const seed = client.roomInfo && client.roomInfo.seed_name || 'offline';
    if (format === 'json') {
      download('scudrace-' + seed + '-history.json', 'application/json',
        JSON.stringify({ seed, slot: client.slot, records }, null, 2));
      return;
    }
    const headers = ['id', 'recordedAt', 'variant', 'car', 'transmission', 'position', 'laps', 'overtakes', 'durationMs', 'raceTicks', 'lapTicks', 'deviceId'];
    const lines = [headers.join(','), ...records.map(record => headers.map(key => csvCell(record[key])).join(','))];
    download('scudrace-' + seed + '-history.csv', 'text/csv;charset=utf-8', '\ufeff' + lines.join('\r\n'));
  }
  box.querySelector('#exportCsv').addEventListener('click', () => exportRecords('csv'));
  box.querySelector('#exportJson').addEventListener('click', () => exportRecords('json'));
  let refreshTimer = null;
  let pollTimer = null;
  function syncStandingsPolling() {
    const visible = isComparisonVisible() && client.isConnected;
    if (visible && pollTimer === null) {
      requestPlayerStats();
      pollTimer = setInterval(requestPlayerStats, 30000);
    } else if (!visible && pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }
  const visibilityObserver = new MutationObserver(syncStandingsPolling);
  visibilityObserver.observe(panel, { attributes: true, attributeFilter: ['class'] });
  visibilityObserver.observe(tab, { attributes: true, attributeFilter: ['class'] });

  client.on('connected', () => { remote.clear(); syncStandingsPolling(); });
  client.on('disconnected', () => { remote.clear(); requestedKeys = []; syncStandingsPolling(); renderComparison(); });
  client.on('retrieved', keys => {
    for (const player of requestedKeys) {
      if (Object.prototype.hasOwnProperty.call(keys, player.key)) remote.set(player.key, keys[player.key] || {});
    }
    renderComparison();
  });
  client.on('progress', () => {
    if (!isComparisonVisible() || refreshTimer) return;
    refreshTimer = setTimeout(() => { refreshTimer = null; renderComparison(); }, 500);
  });
  client.on('items', renderComparison);
  syncStandingsPolling();
})();

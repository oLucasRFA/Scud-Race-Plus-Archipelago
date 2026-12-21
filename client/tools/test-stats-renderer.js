'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/overlay/stats-renderer.js'), 'utf8');
const window = { ScudAP: {} };
vm.runInNewContext(source, { window });
const elements = { statsSummary: { textContent: '', innerHTML: '' }, raceHistory: { textContent: '', innerHTML: '' } };
const root = { getElementById(id) { return elements[id]; } };
const client = {
  isConnected: false, checked: new Set(), missing: new Set(),
  getSharedProgress() { return { records: [], races: 0, wins: 0, podiums: 0, laps: 0, overtakes: 0, totals: {} }; },
};
const render = window.ScudAP.createStatsRenderer({ client, root, esc: value => String(value) });
render();
assert.match(elements.statsSummary.textContent, /Connect to Archipelago/);
assert.match(elements.raceHistory.innerHTML, /No synchronized races/);
client.isConnected = true;
client.checked = new Set([1, 2]);
client.missing = new Set([3, 4]);
client.getSharedProgress = () => ({
  records: [
    { id: 'a', recordedAt: 1000, variant: 'Expert Reverse', car: 'Ferrari F40', position: 1, durationMs: 92000 },
    { id: 'b', recordedAt: 2000, variant: 'Medium', car: 'Porsche 911 GT2', position: 3, durationMs: 88000 },
  ],
  races: 2, wins: 1, podiums: 2, laps: 12, overtakes: 40, totals: { races: 2, laps: 12, overtakes: 40 },
});
render();
assert.match(elements.statsSummary.innerHTML, /stats-tiles/);
assert.match(elements.statsSummary.innerHTML, /stats-wins/);
assert.match(elements.statsSummary.innerHTML, /50% complete/);
assert.match(elements.statsSummary.innerHTML, /Average finish/);
assert.match(elements.statsSummary.innerHTML, /Average observed session/);
assert.match(elements.raceHistory.innerHTML, /Expert Reverse/);
assert.match(elements.raceHistory.innerHTML, /Ferrari F40/);
console.log('ok: high-contrast session progress tiles and race history');

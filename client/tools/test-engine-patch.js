'use strict';
// The RAM-pointer patch must still apply to the game version pinned in game-source.json.
// Needs client/game (npm run fetch-game). Skipped locally if the game is missing; CI fetches it first.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { patchEngineWorker, NEEDLE } = require('../src/engine-patch');

const file = path.join(__dirname, '..', 'game', 'engine-worker.js');
if (!fs.existsSync(file)) {
  if (process.env.CI) { console.error('client/game is missing: run "npm run fetch-game" first'); process.exit(1); }
  console.log('skipped: client/game not found (run "npm run fetch-game" to enable this test)');
  process.exit(0);
}
const src = fs.readFileSync(file, 'utf8');
assert.strictEqual(src.split(NEEDLE).length - 1, 1, `"${NEEDLE}" must appear exactly once in the game's engine-worker.js (game version changed?)`);
const out = patchEngineWorker(src);
assert(out.includes(NEEDLE + ' __scudRamProbe();'), 'probe is called from present()');
assert(out.startsWith('\n// --- ScudRaceAP'), 'probe is declared first');
new vm.Script(out, { filename: 'engine-worker.patched.js' });   // still valid JavaScript
const { patchEngineHost, INPUT_WRITE } = require('../src/engine-patch');
const host = fs.readFileSync(path.join(__dirname, '..', 'game', 'engine-host.js'), 'utf8');
assert.equal(host.split(INPUT_WRITE).length, 2);
const patched = patchEngineHost(host);
assert(patched.includes('window.ScudAP?.game?.filterInput?.(heap, this.inputPtr)'));
assert(!out.includes('scudLocks'));
console.log('ok: pinned engine host filters input and the worker only reports RAM');

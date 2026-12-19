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
assert(out.includes('__scudLocks = d.scudLocks'), 'start message installs the permission word');
const { RAM_PROBE } = require('../src/engine-patch');
const ram = new Uint8Array(0x190000 + 1).subarray(1);
const locks = new Int32Array(new SharedArrayBuffer(4));
const context = vm.createContext({
  M: { _dayto_web_ram_ptr: () => 1, wasmMemory: ram }, self: { postMessage() {} }, locks,
});
const tick = vm.runInContext(RAM_PROBE + '\n__scudLocks = locks; __scudRamProbe;', context);
locks[0] = (1 << 3) | (1 << 12) | (1 << 14);
ram[0x104004] = 17;
ram[0x1804da] = 255;
tick();
for (const offset of [0x1804db, 0x1804dc, 0x10faa4]) assert.equal(ram[offset], 3);
assert.equal(ram[0x104f47], 0);
ram[0x1804da] = ram[0x104f47] = 4;
tick();
assert.equal(ram[0x104f47], 7);
assert.equal(ram[0x1804da], 7);
assert.equal(ram[0x104f46], 0);
ram[0x1804df] = 1;
tick();
assert.equal(ram[0x104f46], 1);
ram[0x104004] = 21;
ram[0x104f46] = 0;
tick();
assert.equal(ram[0x104f46], 0, 'race memory stays untouched');
ram[0x104004] = 17;
locks[0] = 0;
tick();
assert.equal(ram[0x104f46], 0, 'disconnect releases the selector');
console.log('ok: engine-worker.js patch and phase-scoped permission mask');

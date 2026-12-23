'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const controls = { '#benchStart': {}, '#benchStop': {}, '#benchStatus': {} };
let phase = 17;
let open = false;
let reset;
const overlay = { hidden: true };
const panel = { classList: { contains: () => open } };
const tab = { appendChild() {} };
const root = { querySelector: name => name === '.panel' ? panel : tab };
const card = { querySelector: name => controls[name], dispatchEvent() {} };
const host = { fields: 0 };
const ap = {
  engine: { ram: 1, memory: {} },
  mem: { read() {
    if (phase === null) throw Error('RAM not available');
    return phase;
  } },
};
let timers = 0;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/overlay/benchmark.js'), 'utf8'), {
  window: { ScudAP: ap, __scud: { host } },
  document: {
    createElement: () => card,
    getElementById: name => name === 'overlay' ? overlay : { shadowRoot: root },
    addEventListener() {}, removeEventListener() {},
  },
  MutationObserver: class {
    constructor(fn) { reset = fn; }
    observe() {}
    disconnect() {}
  },
  CustomEvent: class {},
  setInterval() { timers++; },
  clearInterval() { timers--; },
});
function frame(now) {
  host.fields++;
  ap.raceProbe({ now, targetWidth: 640, targetHeight: 480,
    targetBytes: 1048576, drawBufferBytes: 524288, cpuMs: 3 });
}
function start() { controls['#benchStart'].onclick(); }
function stop() { controls['#benchStop'].onclick(); }
assert.equal(timers, 0);
start();
frame(0);
frame(500);
stop();
assert.equal(ap.benchmark.report, null);
assert.equal(timers, 0);

start();
phase = 21;
frame(0);
frame(10);
host.paused = true;
frame(100);
host.paused = false;
frame(1000);
frame(1020);
open = true;
frame(1100);
open = false;
frame(2010);
reset(); // A menu opened and closed without any frame being submitted.
frame(5000);
frame(5030);
phase = null;
frame(5100);
phase = 21;
frame(6000);
frame(6040);
phase = 22;
frame(6100);
const { reason, summary } = ap.benchmark.report;
assert.equal(reason, 'race ended');
assert.equal(summary.frames, 4);
assert.equal(summary.durationMs, 100);
assert.equal(summary.fps, 40);
assert.equal(summary.simulationHz, 40);
assert.equal(summary.p50Ms, 20);
assert.equal(summary.p95Ms, 40);
assert.equal(summary.p99Ms, 40);
assert.equal(summary.low1, 25);
assert.equal(summary.targetPeakMiB, 1.5);
assert.equal(ap.raceProbe, null);
assert.equal(timers, 0);

phase = 21;
start();
frame(0);
frame(29999);
assert.equal(ap.benchmark.report, null);
frame(30000);
assert.equal(ap.benchmark.report.reason, 'complete');
assert.equal(ap.raceProbe, null);
assert.equal(timers, 0);
assert.equal(controls['#benchStart'].disabled, false);
console.log('Race benchmark tests passed');

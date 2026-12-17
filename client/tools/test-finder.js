'use strict';
// Tests the guided finder's analysis with synthetic RAM (no game needed).  node tools/test-finder.js
const assert = require('assert');
const { analyze } = require('../src/overlay/ap-finder.js');

const SIZE = 1 << 20;
let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const base = () => { const b = new Uint8Array(SIZE); for (let i = 0; i < SIZE; i++) b[i] = (rnd() * 256) | 0; return b; };   // constant noise: the same in every capture
const CURSOR = 0x4321, MIRROR = 0x5000, SLOW = 0x6000, FAST = 0x7000, DECOY = 0x8000;
const unstable = new Uint8Array(SIZE);
let tick = 0;

function capture(b, option, optValues) {
  const s = b.slice();
  s[CURSOR] = optValues[option]; s[MIRROR] = optValues[option];
  s[SLOW] = tick + 10;              // changes between captures but is steady during the idle check: looks like a cursor if each option is captured once
  s[FAST] = tick & 255;              // changes every capture and also while idle -> must be dropped by the idle check
  s[DECOY] = [100, 200, 50, 7, 33][option];   // injective but large random values: valid candidate, must rank below the cursor
  tick++;
  unstable[FAST] = 1;                // what capture() does when the idle snapshot differs
  return { group: option, snap: s };
}

const b = base();
const courseVals = [0, 1, 2, 3, 4];

// 1) three different options, each once: cursor found, fast counter dropped
let caps = [0, 1, 2].map((o) => capture(b, o, courseVals));
let r = analyze(caps, unstable, { kind: 'values', minGroups: 3 });
let offs = r.candidates.map((c) => c.off);
assert(offs.includes(CURSOR) && offs.includes(MIRROR), 'cursor and its mirror are candidates');
assert(!offs.includes(FAST), 'idle-unstable byte dropped');
assert(offs.includes(SLOW), 'slow counter still passes with no repeats (this is why the UI asks for a repeat)');
assert.strictEqual(r.hasRepeat, false);
const rank = (off) => offs.indexOf(off);
assert(rank(CURSOR) < rank(DECOY), 'small consecutive values rank above random-looking ones');
console.log('ok 1: found cursor (rank', rank(CURSOR), 'of', offs.length, ') and mirror; copies =', r.candidates.find((c) => c.off === CURSOR).copies);

// 2) repeat one option later: the slow counter is eliminated
caps.push(capture(b, 0, courseVals));
r = analyze(caps, unstable, { kind: 'values', minGroups: 3 });
offs = r.candidates.map((c) => c.off);
assert(!offs.includes(SLOW), 'a repeated option removes the slow counter');
assert(offs.includes(CURSOR) && r.hasRepeat);
console.log('ok 2: repeat removes slow counter; candidates left =', offs.length);

// 3) not enough options yet
r = analyze(caps.slice(0, 2), unstable, { kind: 'values', minGroups: 3 });
assert.strictEqual(r.needMore, 1); assert.strictEqual(r.candidates.length, 0);
console.log('ok 3: asks for 1 more option');

// 4) flag: off must be 0, on non-zero
const FLAG = 0x9000, NOTFLAG = 0x9100;
const flagCap = (state) => { const s = b.slice(); s[FLAG] = state ? 1 : 0; s[NOTFLAG] = state ? 7 : 3; return { group: state, snap: s }; };
r = analyze([flagCap(0), flagCap(1), flagCap(0), flagCap(1)], null, { kind: 'flag', minGroups: 2 });
offs = r.candidates.map((c) => c.off);
assert.strictEqual(offs[0], FLAG, 'flag ranks first'); assert(!offs.includes(NOTFLAG), 'off value 3 is not a flag');
console.log('ok 4: flag found; total =', r.total);

// 5) transmission: only 2 options are enough
const T = 0xA000;
const tcap = (o) => { const s = b.slice(); s[T] = o; return { group: o, snap: s }; };
r = analyze([tcap(0), tcap(1), tcap(0), tcap(1)], null, { kind: 'values', minGroups: 2 });
assert.strictEqual(r.candidates[0].off, T);
console.log('ok 5: 2-option cursor found');
console.log('all finder tests passed');

/*
 * ap-mem.js — Direct access to the engine's memory from the page.
 *
 * The engine (engine-worker.js + its pthreads) shares one WebAssembly.Memory
 * backed by a SharedArrayBuffer. ap-inject.js captures it from the engine's
 * 'ready' message, together with the arcade RAM pointer (_dayto_web_ram_ptr).
 * Everything here runs on the page's main thread, which keeps working while
 * the engine runs (the engine worker itself never answers messages again).
 *
 * Regions:
 *   'ram'  — the arcade RAM, from ScudAP.engine.ram. Offsets are relative to
 *            it, so they stay valid when the engine allocates differently
 *            (recommended for addresses.json).
 *   'heap' — the whole WebAssembly memory (absolute offsets; debugging).
 *
 * The RAM size is not exported by the engine: RAM_SIZE (8 MiB, the Model 3
 * main RAM) is an assumption and is clamped to the memory size. Byte order:
 * RAM holds the guest's bytes in guest (big-endian) order, so the offset is the
 * arcade address and the *be types are the right ones. Checked by finding the
 * game's own text in RAM in plain order ("FREE PLAY" at 0x80814, "COURSE" at
 * 0x8188b). The little-endian types stay in the scanner for debugging.
 *
 * API (ScudAP.mem): ready(), info(), read(), write(), peek(), scanFirst(),
 * scanSnapshot(), scanNext(), scanReset(), setGuards(), phase(), snapshotRam().
 */
(function () {
  'use strict';

  const ScudAP = window.ScudAP;
  const E = ScudAP.engine;

  const RAM_SIZE = 8 * 1024 * 1024;
  const TYPE_SIZE = { u8: 1, i8: 1, u16le: 2, u16be: 2, i16le: 2, i16be: 2, u32le: 4, u32be: 4, i32le: 4, i32be: 4, f32le: 4, f32be: 4 };

  // ---- typed read/write -----------------------------------------------------
  function readTyped(dv, off, type) {
    switch (type) {
      case 'u8': return dv.getUint8(off);
      case 'i8': return dv.getInt8(off);
      case 'u16le': return dv.getUint16(off, true);
      case 'u16be': return dv.getUint16(off, false);
      case 'i16le': return dv.getInt16(off, true);
      case 'i16be': return dv.getInt16(off, false);
      case 'u32le': return dv.getUint32(off, true);
      case 'u32be': return dv.getUint32(off, false);
      case 'i32le': return dv.getInt32(off, true);
      case 'i32be': return dv.getInt32(off, false);
      case 'f32le': return dv.getFloat32(off, true);
      case 'f32be': return dv.getFloat32(off, false);
      default: throw new Error(`invalid type: ${type}`);
    }
  }

  function writeTyped(dv, off, type, v) {
    switch (type) {
      case 'u8': case 'i8': dv.setUint8(off, v & 0xff); break;
      case 'u16le': case 'i16le': dv.setUint16(off, v & 0xffff, true); break;
      case 'u16be': case 'i16be': dv.setUint16(off, v & 0xffff, false); break;
      case 'u32le': case 'i32le': dv.setUint32(off, v >>> 0, true); break;
      case 'u32be': case 'i32be': dv.setUint32(off, v >>> 0, false); break;
      case 'f32le': dv.setFloat32(off, v, true); break;
      case 'f32be': dv.setFloat32(off, v, false); break;
      default: throw new Error(`invalid type: ${type}`);
    }
  }

  // ---- regions ----------------------------------------------------------------
  // memory.buffer changes object when the memory grows: always take it fresh.
  let dvBuffer = null, dvCache = null;
  function view() {
    if (!E.memory) throw new Error('engine memory not available yet (load the ROM and start a session)');
    const buf = E.memory.buffer;
    if (buf !== dvBuffer) { dvBuffer = buf; dvCache = new DataView(buf); }
    return dvCache;
  }

  /** {dv, start, size} of a region; offsets passed to the API are relative to start. */
  function region(name) {
    const dv = view();
    if (name === 'heap') return { dv, start: 0, size: dv.byteLength };
    if (name !== 'ram') throw new Error(`unknown region: ${name}`);
    if (!E.ram) throw new Error('arcade RAM pointer not reported by the engine');
    return { dv, start: E.ram, size: Math.max(0, Math.min(RAM_SIZE, dv.byteLength - E.ram)) };
  }

  function checkRange(r, off, type) {
    if (!(off >= 0) || off + TYPE_SIZE[type] > r.size) throw new Error(`offset 0x${Number(off).toString(16)} outside ${r.size} bytes`);
  }

  // ---- scanner ----------------------------------------------------------------
  const MAX_CANDIDATES = 2_000_000;
  // scan = { base, type, size, align, offs: Uint32Array|null, prev, before, snapshot }
  let scan = null;

  /** First scan: every aligned offset whose value equals `value`. */
  function scanFirst({ base = 'ram', type, value, start = 0, end, align }) {
    const r = region(base), size = TYPE_SIZE[type];
    align = align || size;
    const last = Math.min(end || r.size, r.size) - size;
    const offs = [], prev = [], isFloat = type.startsWith('f');
    for (let o = start - (start % align); o <= last; o += align) {
      const v = readTyped(r.dv, r.start + o, type);
      if (isFloat ? Math.abs(v - value) < 1e-4 : v === value) {
        offs.push(o); prev.push(v);
        if (offs.length >= MAX_CANDIDATES) break;
      }
    }
    scan = { base, type, size, align, offs: Uint32Array.from(offs), prev: Float64Array.from(prev), before: null, snapshot: null };
    return summary();
  }

  /** "Unknown initial value" scan: copies the region to compare later. */
  function scanSnapshot({ base = 'ram', type, start = 0, end, align }) {
    const r = region(base), size = TYPE_SIZE[type];
    end = Math.min(end || r.size, r.size);
    const copy = new Uint8Array(end - start);
    copy.set(new Uint8Array(r.dv.buffer, r.start + start, end - start));
    scan = { base, type, size, align: align || size, offs: null, prev: null, before: null, snapshot: { copy, start, end } };
    return { count: Math.floor((end - start) / (align || size)), sample: [], snapshot: true };
  }

  function passes(mode, cur, old, value, isFloat) {
    const eq = (a, b) => (isFloat ? Math.abs(a - b) < 1e-4 : a === b);
    switch (mode) {
      case 'eq': return eq(cur, value);
      case 'neq': return !eq(cur, value);
      case 'changed': return !eq(cur, old);
      case 'unchanged': return eq(cur, old);
      case 'inc': return cur > old;
      case 'dec': return cur < old;
      default: throw new Error(`invalid mode: ${mode}`);
    }
  }

  /** Narrows the current candidates (or the snapshot range) using `mode`. */
  function scanNext({ mode, value }) {
    if (!scan) throw new Error('no active scan');
    const r = region(scan.base), isFloat = scan.type.startsWith('f');
    const offs = [], prev = [], before = [];
    if (scan.snapshot) {
      const { copy, start, end } = scan.snapshot, sdv = new DataView(copy.buffer);
      for (let o = start + ((scan.align - (start % scan.align)) % scan.align); o <= end - scan.size; o += scan.align) {
        const old = readTyped(sdv, o - start, scan.type), cur = readTyped(r.dv, r.start + o, scan.type);
        if (passes(mode, cur, old, value, isFloat)) {
          offs.push(o); prev.push(cur); before.push(old);
          if (offs.length >= MAX_CANDIDATES) break;
        }
      }
      scan.snapshot = null;
    } else {
      for (let i = 0; i < scan.offs.length; i++) {
        const o = scan.offs[i];
        if (o + scan.size > r.size) continue;
        const cur = readTyped(r.dv, r.start + o, scan.type);
        if (passes(mode, cur, scan.prev[i], value, isFloat)) { offs.push(o); prev.push(cur); before.push(scan.prev[i]); }
      }
    }
    scan.offs = Uint32Array.from(offs);
    scan.prev = Float64Array.from(prev);
    scan.before = Float64Array.from(before); // display only ("before" column)
    return summary();
  }

  /** Candidate count plus a sample of up to 200 results for the UI. */
  function summary() {
    const sample = [];
    if (scan && scan.offs) {
      const r = region(scan.base), n = Math.min(scan.offs.length, 200);
      for (let i = 0; i < n; i++) {
        const o = scan.offs[i];
        sample.push({ off: o, value: readTyped(r.dv, r.start + o, scan.type), prev: scan.before ? scan.before[i] : scan.prev[i] });
      }
    }
    return { count: scan && scan.offs ? scan.offs.length : 0, sample, type: scan && scan.type, base: scan && scan.base };
  }

  // ---- guards (locks) ------------------------------------------------------------
  // guard = { key, base, off, type, allowed: number[] }
  // If the current value is not in "allowed", move it to the nearest allowed
  // value in the direction the player was moving (skipping locked entries).
  const guards = new Map(), guardLast = new Map();
  let guardTimer = null, guardHits = 0;

  function pickAllowed(cur, last, allowed) {
    if (!allowed.length) return null;
    const sorted = allowed.slice().sort((a, b) => a - b);
    if (last === undefined || cur >= last) {
      for (const v of sorted) if (v > cur) return v;
      return sorted[0]; // wrap around
    }
    for (let i = sorted.length - 1; i >= 0; i--) if (sorted[i] < cur) return sorted[i];
    return sorted[sorted.length - 1];
  }

  function guardTick() {
    for (const g of guards.values()) {
      try {
        const r = region(g.base);
        if (g.off + TYPE_SIZE[g.type] > r.size) continue;
        const cur = readTyped(r.dv, r.start + g.off, g.type);
        if (g.allowed.includes(cur)) { guardLast.set(g.key, cur); continue; }
        const next = pickAllowed(cur, guardLast.get(g.key), g.allowed);
        if (next !== null) { writeTyped(r.dv, r.start + g.off, g.type, next); guardLast.set(g.key, next); guardHits++; }
      } catch (_) { /* memory not available yet */ }
    }
  }

  /** Replaces the whole guard set; starts/stops the 8 ms timer as needed. */
  function setGuards(list) {
    const keys = new Set();
    for (const g of list || []) { guards.set(g.key, g); keys.add(g.key); }
    for (const k of Array.from(guards.keys())) if (!keys.has(k)) { guards.delete(k); guardLast.delete(k); }
    if (guards.size && !guardTimer) guardTimer = setInterval(guardTick, 8);
    if (!guards.size && guardTimer) { clearInterval(guardTimer); guardTimer = null; }
    const hits = guardHits; guardHits = 0;
    return { active: guards.size, hits };
  }

  // ---- engine diagnostics -------------------------------------------------------
  // WebControl block (engine-host.js CTL): word 8 = engine field counter, word 20 =
  // link game phase (dayto_central_game_phase): bit 24 valid, byte 0 = game phase
  // (link block byte 4), byte 1 = racing (block byte 211), byte 2 = block byte 19
  // (0 in attract). Documented by the game's code for linked play; whether it is
  // filled in single play is unknown — the Memory tab shows it so it can be checked.
  function control() {
    if (!E.memory || !E.control) return null;
    return new Int32Array(E.memory.buffer, E.control, 32);
  }

  function phase() {
    const ctl = control();
    if (!ctl) return null;
    const p = Atomics.load(ctl, 20) >>> 0;
    return { raw: p, valid: !!(p & 0x1000000), phase: p & 255, racing: (p >>> 8) & 255, attractByte: (p >>> 16) & 255, field: Atomics.load(ctl, 8) >>> 0 };
  }

  ScudAP.mem = {
    TYPE_SIZE,
    ready: () => !!E.memory && !!E.ram,
    info() {
      if (!E.memory) return { ready: false };
      const r = E.ram ? region('ram') : null;
      return { ready: true, ram: E.ram, ramSize: r ? r.size : 0, heapSize: E.memory.buffer.byteLength, env: E.env, racing: E.racing, racingEvents: E.racingEvents };
    },
    read(base, off, type) { const r = region(base); checkRange(r, off, type); return readTyped(r.dv, r.start + off, type); },
    write(base, off, type, value) { const r = region(base); checkRange(r, off, type); writeTyped(r.dv, r.start + off, type, value); },
    peek(base, off, len = 64) {
      const r = region(base), n = Math.max(0, Math.min(len, 4096, r.size - off));
      return Array.from(new Uint8Array(r.dv.buffer, r.start + off, n));
    },
    scanFirst, scanSnapshot, scanNext,
    /** Copy of the whole arcade RAM (Uint8Array), for the guided finder. */
    snapshotRam() {
      const r = region('ram');
      return new Uint8Array(r.dv.buffer, r.start, r.size).slice();
    },
    scanReset() { scan = null; return true; },
    setGuards,
    phase,
  };
})();

/*
 * engine-patch.js — Small, pure transformation applied to the game's engine-worker.js
 * when the local server serves it (see main.js). Kept apart from Electron so that it can
 * be tested against the real game file: tools/test-engine-patch.js.
 *
 * Why: the stock worker reads the arcade RAM pointer once, in its 'ready' message, which
 * is sent BEFORE main() has set the machine up, so the pointer is still 0. present()
 * runs on the worker thread once per field, so the pointer is re-read there and posted
 * as {t: 'ram', ram} as soon as it becomes valid (ap-inject.js listens to it).
 */
'use strict';

const NEEDLE = 'present(packet, field) {';

// Runs in the pinned engine worker, before the next field can confirm a choice.
// Bits 0..4 are courses, 5..12 vehicles and 13..14 transmissions.
function createSelectionGuard() {
  const tracks = [4, 0, 2, 1, 3];
  const vehicles = [4, 5, 6, 7];
  const secret = [0, 1, 2, 3];
  const gears = [0, 1];
  let prevTrack, prevCar;
  function choose(order, current, previous, mask) {
    if (mask & (1 << current)) return current;
    const index = order.indexOf(current);
    const step = previous === order[(index + 1) % order.length] ? -1 : 1;
    for (let i = 1; i <= order.length; i++) {
      const next = order[(index + step * i + order.length) % order.length];
      if (mask & (1 << next)) return next;
    }
    return current;
  }
  return (ram, mask) => {
    if (!mask || ram[0x104004] !== 17) {
      prevCar = prevTrack = undefined;
      return;
    }
    // The displayed course is a copy. Correct both the menu cursor and target.
    const raw = ram[0x1804db];
    if (raw > 4) return;
    const track = choose(tracks, raw, prevTrack, mask & 31);
    if (track !== raw || !(mask & (1 << ram[0x1804dc]))) {
      ram[0x1804db] = ram[0x1804dc] = ram[0x10faa4] = track;
    }
    if (ram[0x10faa4] !== track) ram[0x10faa4] = track;
    prevTrack = track;

    // 0xff is the course screen, before the vehicle selector is initialized.
    if (ram[0x1804da] === 255) return;
    const current = ram[0x104f47];
    const allowed = (mask >>> 5) & 255;
    if (current <= 7) {
      const hidden = current < 4 && track === 4 && (allowed & 15);
      const car = choose(hidden ? secret : vehicles, current, prevCar, allowed & (hidden ? 15 : 240));
      if (car !== current) ram[0x1804da] = ram[0x104f47] = car;
      prevCar = car;
    }
    if (ram[0x1804df] === 1 && ram[0x104f46] <= 1) {
      ram[0x104f46] = choose(gears, ram[0x104f46], undefined, mask >>> 13);
    }
  };
}

const RAM_PROBE = `
// --- ScudRaceAP: re-report the arcade RAM pointer once main() has allocated it ---
let __scudRamLast = 0, __scudLocks = null;
const __scudGuard = (${createSelectionGuard.toString()})();
function __scudRamProbe() {
  try {
    const r = (M && M._dayto_web_ram_ptr ? M._dayto_web_ram_ptr() : 0) >>> 0;
    if (r && r !== __scudRamLast) { __scudRamLast = r; self.postMessage({ t: 'ram', ram: r }); }
    if (r && __scudLocks) {
      const mask = Atomics.load(__scudLocks, 0);
      if (mask) __scudGuard(new Uint8Array(M.wasmMemory.buffer, r, 0x190000), mask);
    }
  } catch (_) { /* module not ready */ }
}
`;

/** Returns the patched source, or the original (with a warning) if the game changed. */
function patchEngineWorker(src) {
  const needle = NEEDLE;
  if (!src.includes(needle)) {
    console.warn('[ScudAP] engine-worker.js: present() not found; RAM pointer fix not applied');
    return src;
  }
  const start = "if (d.t === 'start') {";
  return RAM_PROBE + src.replace(needle, needle + ' __scudRamProbe();')
    .replace(start, start + ' __scudLocks = d.scudLocks || null;');
}

module.exports = { patchEngineWorker, RAM_PROBE, NEEDLE, createSelectionGuard };

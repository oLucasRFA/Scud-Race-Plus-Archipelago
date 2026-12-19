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

const RAM_PROBE = `
// --- ScudRaceAP: re-report the arcade RAM pointer once main() has allocated it ---
let __scudRamLast = 0;
function __scudRamProbe() {
  try {
    const r = (M && M._dayto_web_ram_ptr ? M._dayto_web_ram_ptr() : 0) >>> 0;
    if (r && r !== __scudRamLast) { __scudRamLast = r; self.postMessage({ t: 'ram', ram: r }); }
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
  return RAM_PROBE + src.replace(needle, needle + ' __scudRamProbe();');
}

const INPUT_WRITE = 'if (this.input) this.input.write(heap, this.inputPtr);';
function patchEngineHost(src) {
  return src.replace(INPUT_WRITE, `if (this.input) {
      this.input.write(heap, this.inputPtr);
      window.ScudAP?.game?.filterInput?.(heap, this.inputPtr);
    }`);
}

module.exports = { patchEngineHost, INPUT_WRITE, patchEngineWorker, RAM_PROBE, NEEDLE };

/*
 * ap-inject.js — First script on the page (inserted at the top of <head> by
 * the local server). Runs BEFORE any game code.
 *
 *  1. Replaces window.Worker with a subclass that observes the engine worker
 *     (engine-worker.js) without changing anything it does:
 *       - worker -> page {t:'ready', memory, ram, control, input, ...}:
 *         the engine's shared WebAssembly.Memory and its pointers, including
 *         the arcade RAM (_dayto_web_ram_ptr). Stored in ScudAP.engine.
 *       - page -> worker {t:'start', env}: the engine options of the session
 *         (DAYTO_REVERSE, DAYTO_SECRET_CARS, ...). ScudAP.onEngineStart(env)
 *         may adjust them before the engine boots (Reverse lock).
 *       - worker -> page {t:'link', op:'racing', on}: race phase reported by
 *         the engine's link code (diagnostics).
 *     Why not a hook inside the worker: once main() runs, engine-worker.js
 *     never returns to its event loop (see its header comment), so it can no
 *     longer answer messages. The memory is a SharedArrayBuffer, so the page
 *     reads and writes it directly instead (ap-mem.js).
 *  2. Prevents keys typed in the Archipelago panel from reaching the game.
 *  3. Loads the remaining layer scripts (data, memory, AP client, game, UI).
 */
(function () {
  'use strict';
  if (window.ScudAP) return;

  const ScudAP = (window.ScudAP = { version: document.currentScript?.dataset.clientVersion });

  // What the engine announced (filled by the Worker hook below).
  ScudAP.engine = {
    memory: null,    // WebAssembly.Memory (shared)
    ram: 0,          // byte offset of the arcade RAM inside memory.buffer
    control: 0,      // WebControl block (engine-host.js CTL)
    input: 0,        // input record (input.js Controls.write)
    env: null,       // engine options passed at start
    startedAt: 0,
    racing: null,    // last link 'racing' report (null = never reported)
    racingEvents: 0,
  };
  ScudAP.onEngineStart = () => {}; // replaced by ap-game.js

  // ---- 1. Worker hook -------------------------------------------------------
  const NativeWorker = window.Worker;

  class HookedWorker extends NativeWorker {
    constructor(url, options) {
      super(url, options);
      this.addEventListener('message', (e) => {
        const d = e.data;
        if (!d || typeof d !== 'object') return;
        if (d.t === 'ready' && d.memory) {
          Object.assign(ScudAP.engine, { memory: d.memory, ram: d.ram >>> 0, control: d.control >>> 0, input: d.input >>> 0 });
          console.log(`[ScudAP] engine memory captured: RAM at 0x${(d.ram >>> 0).toString(16)}`);
        } else if (d.t === 'ram') {
          ScudAP.engine.ram = d.ram >>> 0;
          console.log(`[ScudAP] arcade RAM pointer: 0x${(d.ram >>> 0).toString(16)}`);
        } else if (d.t === 'link' && d.op === 'racing') {
          ScudAP.engine.racing = !!d.on;
          ScudAP.engine.racingEvents++;
        }
      });
    }

    postMessage(msg, transfer) {
      if (msg && typeof msg === 'object' && msg.t === 'start' && msg.env && typeof msg.env === 'object') {
        // Mutating env here changes what the engine receives (it is cloned on send).
        try { ScudAP.onEngineStart(msg.env); } catch (e) { console.error('[ScudAP] onEngineStart', e); }
        ScudAP.engine.env = { ...msg.env };
        ScudAP.engine.startedAt = Date.now();
        // main() blocks the worker event loop. Share one atomic permission word.
        ScudAP.engine.selectionLocks = null;
        if (!msg.env.DAYTO_CENTRAL_NODES && typeof SharedArrayBuffer !== 'undefined') {
          const locks = new Int32Array(new SharedArrayBuffer(4));
          ScudAP.engine.selectionLocks = locks;
          msg = { ...msg, scudLocks: locks };
        }
      }
      return transfer === undefined ? super.postMessage(msg) : super.postMessage(msg, transfer);
    }
  }
  window.Worker = HookedWorker;

  // ---- 2. Keyboard: the panel does not "leak" keys to the game -------------
  // This capture listener on window is the FIRST to see any key. If focus is
  // inside the panel, we stop propagation (the game never sees the key) and
  // hand the event to the UI. Typing still works because text insertion is the
  // browser's default action (which is not cancelled).
  ScudAP.isOverlayEvent = () => false; // replaced by the UI
  ScudAP.onOverlayKey = () => {};      // replaced by the UI
  ScudAP.onGlobalKey = () => false;    // global shortcuts (F9...) — true = consumed
  ['keydown', 'keyup', 'keypress'].forEach((type) => {
    window.addEventListener(type, (e) => {
      if (type === 'keydown' && ScudAP.onGlobalKey(e)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (ScudAP.isOverlayEvent(e)) {
        e.stopImmediatePropagation();
        if (type === 'keydown') ScudAP.onOverlayKey(e);
      }
    }, true);
  });

  // ---- 3. Load the rest of the layer ---------------------------------------
  const scripts = ['ap-data.js', 'ap-mem.js', 'ap-client.js', 'ap-game.js', 'ap-ui.js'];
  for (const s of scripts) {
    const el = document.createElement('script');
    el.src = `/ap/${s}`;
    el.async = false; // preserve execution order
    document.head.appendChild(el);
  }
})();

'use strict';
// Loads overlay files into a simulated browser global (no Electron, no game), so the
// rules in ap-client.js / ap-game.js can be tested with plain Node.
const vm = require('vm');
const fs = require('fs');
const path = require('path');

const OVERLAY = path.join(__dirname, '..', 'src', 'overlay');

function createEnv() {
  const store = new Map();
  const intervals = [];
  class FakeWebSocket {}
  FakeWebSocket.OPEN = 1;
  const g = {
    console, setTimeout, clearTimeout,
    setInterval: (fn) => { intervals.push(fn); return intervals.length; },   // never fires by itself: tests call game.poll()
    clearInterval() {},
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
    },
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000000' },
    document: { getElementById: () => null },
    WebSocket: FakeWebSocket,
    Event: class {},
    fetch: async () => ({ ok: true, json: async () => ({}) }),
    ScudAP: { engine: {} },
  };
  g.window = g; g.self = g;
  vm.createContext(g);
  const load = (name) => vm.runInContext(fs.readFileSync(path.join(OVERLAY, name), 'utf8'), g, { filename: name });
  return { g, store, intervals, load };
}

module.exports = { createEnv };

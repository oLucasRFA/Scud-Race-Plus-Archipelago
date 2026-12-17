'use strict';
// Offline check queue is scoped to seed + slot.  node tools/test-client.js
const assert = require('assert');
const { createEnv } = require('./harness');

const env = createEnv();
env.load('ap-data.js');
env.load('ap-client.js');
const c = env.g.ScudAP.client;
const sent = [];
c.send = (...p) => sent.push(...p);
const connected = (seed, missing) => {
  c.roomInfo = { seed_name: seed };
  c.creds = { server: 'localhost', slot: 'Player' };
  c.on_Connected({ slot: 1, team: 0, players: [], slot_info: {}, slot_data: {}, checked_locations: [], missing_locations: missing });
};
const checkPackets = () => sent.filter((p) => p.cmd === 'LocationChecks');

// Connected to seed A, then the connection drops and two checks are made offline.
connected('AAA', [10, 11, 12]);
c.setState('disconnected');
assert.strictEqual(c.sendChecks([10, 11]), 2);
assert(env.store.has('scudap.pending.AAA.Player'), 'queued under seed + slot');
assert(!env.store.has('scudap.pendingChecks'), 'no global queue any more');

// A different seed of the same game must not receive them.
sent.length = 0;
connected('BBB', [10, 11, 12]);
assert.strictEqual(checkPackets().length, 0, 'seed B receives nothing from seed A');
assert(env.store.has('scudap.pending.AAA.Player'), 'seed A queue is kept');

// Back to seed A: they are sent.
c.setState('disconnected');
sent.length = 0;
connected('AAA', [10, 11, 12]);
assert.strictEqual(JSON.stringify(checkPackets().map((p) => p.locations)), '[[10,11]]', 'seed A receives its own checks');
assert(!env.store.has('scudap.pending.AAA.Player'), 'queue cleared after sending');
console.log('ok: offline queue is per seed and slot');

// The v0.5 global queue is discarded, never replayed into another seed.
env.store.set('scudap.pendingChecks', JSON.stringify([10, 11]));
c.setState('disconnected');
sent.length = 0;
connected('CCC', [10, 11, 12]);
assert.strictEqual(checkPackets().length, 0);
assert(!env.store.has('scudap.pendingChecks'));
console.log('ok: legacy global queue dropped');

// lastConnection keeps the seed of the same server+slot only (real flow: connect() then Connected).
c.tryUrls = () => {};
c.connect({ server: 'localhost', slot: 'Player', password: '' });
connected('CCC', [10, 11, 12]);
assert.strictEqual(c.lastConnection().seed, 'CCC', 'seed stored once connected');
c.connect({ server: 'localhost', slot: 'Player', password: '' });
assert.strictEqual(c.lastConnection().seed, 'CCC', 'same server+slot keeps the seed');
c.connect({ server: 'other:38281', slot: 'Player', password: '' });
assert.strictEqual(c.lastConnection().seed, undefined, 'another server forgets it');
console.log('ok: lastConnection seed handling');
console.log('all client tests passed');

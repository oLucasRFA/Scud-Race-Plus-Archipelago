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
const progressEvents = [];
c.on('progress', (summary, meta) => progressEvents.push(meta));
assert.deepStrictEqual(Array.from(c.constructor.candidateUrls('archipelago.gg:38281')), ['wss://archipelago.gg:38281']);
assert.deepStrictEqual(Array.from(c.constructor.candidateUrls('192.168.1.20:38281')), ['ws://192.168.1.20:38281']);
assert.deepStrictEqual(Array.from(c.constructor.candidateUrls('[::1]:38281')), ['ws://[::1]:38281']);
assert.deepStrictEqual(Array.from(c.constructor.candidateUrls('[fd00::2]:38281')), ['wss://[fd00::2]:38281']);
const retries=[];
c.scheduleReconnect=()=>retries.push('retry');
c.manualClose=false;
c.tryUrls(['wss://public.example:38281'],0);
const openingSocket=env.g.WebSocket.instances[env.g.WebSocket.instances.length-1];
openingSocket.open();
openingSocket.close(); // Drops before RoomInfo / Connected.
assert.strictEqual(retries.length,1,'an unexpected handshake-time close is retried');
c.tryUrls(['wss://public.example:38281'],0);
const manualSocket=env.g.WebSocket.instances[env.g.WebSocket.instances.length-1];
c.disconnect();
manualSocket.close();
assert.strictEqual(retries.length,1,'manual disconnect does not reconnect');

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
assert(env.store.has('scudap.pending.AAA.Player'), 'checks remain pending until server acknowledgement');
c.on_RoomUpdate({ checked_locations: [10, 11] });
assert(!env.store.has('scudap.pending.AAA.Player'), 'queue clears only after server acknowledgement');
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
// Shared race history is restored from Archipelago DataStorage and merged with local records.
sent.length = 0;
connected('SYNC-SEED', [10, 11, 12]);
const getPacket = sent.find((p) => p.cmd === 'Get');
assert(sent.some(packet => packet.cmd === 'SetNotify' && packet.keys.includes('_read_hints_0_1')),
  'the client subscribes to server-side hint changes');
assert(getPacket, 'connect requests shared progress');
assert.strictEqual(getPacket.keys[0], 'scudrace_progress_SYNC-SEED_0_1');
c.recordRace({ id: 'early1', variant: 'Beginner', position: 3, laps: 1, overtakes: 1 });
assert(env.store.has('scudap.SYNC-SEED.1.sharedProgress'), 'race is persisted before the first DataStorage response');
c.on_Retrieved({ keys: { [getPacket.keys[0]]: { remote1: { id: 'remote1', variant: 'Expert', position: 1, laps: 2, overtakes: 3, recordedAt: 100 } } } });
assert.strictEqual(c.getSharedProgress().races, 2, 'early local race merges with server history');
assert.strictEqual(c.getSharedProgress().wins, 1);
const cachedSummary = c.getSharedProgress();
assert.strictEqual(c.getSharedProgress(), cachedSummary, 'unchanged shared progress reuses the derived stats snapshot');
c.recordRace({ id: 'local1', variant: 'Medium', position: 2, laps: 1, overtakes: 4 });
const refreshedSummary = c.getSharedProgress();
assert.notStrictEqual(refreshedSummary, cachedSummary, 'new race data invalidates the derived stats snapshot');
assert.strictEqual(c.getSharedProgress(), refreshedSummary, 'the refreshed snapshot is cached until the next mutation');
assert.strictEqual(refreshedSummary.races, 3);
assert(sent.some((p) => p.cmd === 'Set' && p.operations[0].operation === 'update'), 'new race is uploaded with idempotent dictionary update');
c.updateSharedTotals('overtakes', 125);
assert.equal(c.getSharedProgress().totals.overtakes, 125);
assert.equal(progressEvents.at(-1)?.source, 'local', 'locally updated counters are marked local');
assert.strictEqual(c.flushSharedProgressWrite(), true, 'batched counters can be flushed on demand');
assert(sent.some((p) => p.cmd === 'Set' && Object.keys(p.operations[0].value).some(k => k.startsWith('_device_') && k.endsWith('_overtakes'))),
  'cumulative totals are uploaded under a per-device counter key');
c.on_Retrieved({ keys: { [getPacket.keys[0]]: {
  _device_remote_overtakes: 50,
  _device_remote_laps: 7,
  _device_remote_races: 2,
} } });
assert.equal(c.getSharedProgress().totals.overtakes, 175, 'per-device counters add concurrent progress instead of taking max');
assert.equal(progressEvents.at(-1)?.source, 'remote');
assert.equal(progressEvents.at(-1)?.remoteAdvanced, true, 'another device counter is identified as remote progress');
assert.equal(c.getSharedProgress().totals.laps, 7);
assert.equal(c.getSharedProgress().totals.races, 2);
c.on_Retrieved({ keys: { [getPacket.keys[0]]: {
  remote1: { id: 'remote1', variant: 'Expert', position: 1, laps: 2, overtakes: 3, recordedAt: 100 },
  remote2: { id: 'remote2', variant: 'Medium', position: 4, laps: 5, overtakes: 8, recordedAt: 200 },
  _device_remote_overtakes: 50, _device_remote_laps: 7, _device_remote_races: 2,
  _total_overtakes: 200, _total_laps: 15, _total_races: 9,
  _totals: { overtakes: 200, laps: 15, races: 9 },
} } });
assert.equal(c.getSharedProgress().races, 4, 'race history merges remote and local records');
assert.equal(c.getSharedProgress().totals.overtakes, 375,
  'legacy aggregate and per-device increments are both preserved');
assert.equal(c.getSharedProgress().totals.laps, 22);
assert.equal(c.getSharedProgress().totals.races, 11);
c.on_Retrieved({ keys: { [getPacket.keys[0]]: {
  _device_remote_overtakes: 50, _device_remote_laps: 7, _device_remote_races: 2,
  _total_overtakes: 210, _total_laps: 17, _total_races: 10,
  _totals: { overtakes: 210, laps: 17, races: 10 },
} } });
assert.equal(c.getSharedProgress().totals.overtakes, 385,
  'a legacy client can advance its aggregate without masking new-device increments');
assert.equal(c.getSharedProgress().totals.laps, 24);
assert.equal(c.getSharedProgress().totals.races, 12);

// Local progress accumulated before the first DataStorage response must not
// disappear when it exceeds a legacy aggregate already stored on the server.
c.sharedProgress = {};
c.sharedProgressLoaded = false;
c.sharedProgressKeyValue = 'scudrace_progress_migration';
c.updateSharedTotals('laps', 150);
c.on_Retrieved({ keys: { scudrace_progress_migration: {
  _legacy_base_laps: 100, _total_laps: 100, _totals: { laps: 100 },
} } });
assert.equal(c.getSharedProgress().totals.laps, 150,
  'pre-response local progress above the legacy base is preserved');
assert.equal(c.sharedProgress[c.deviceCounterKey('laps')], 50);
assert.equal(c.sharedProgress[c.deviceCounterKey('laps').replace('laps','baseline_laps')], 100);
c.updateSharedTotals('laps', 151);
assert.equal(c.getSharedProgress().totals.laps, 151,
  'subsequent local increments continue above the migrated baseline');

// CreateHints is the official server-side Archipelago hint protocol.
sent.length = 0;
connected('HINT-SEED', [10, 11, 12]);
assert.equal(c.createServerHint(7002, 4), true);
const hintPacket = sent.find(packet => packet.cmd === 'CreateHints');
assert.equal(hintPacket.cmd, 'CreateHints');
assert.deepEqual(Array.from(hintPacket.locations), [7002]);
assert.equal(hintPacket.player, 4);
assert.equal(hintPacket.status, 30);
assert.equal(c.addCoinHint({ player: 4, location: 7002, item: 'Podium' }), true);
assert.equal(c.addCoinHint({ player: 4, location: 7002, item: 'Podium' }), false,
  'the same location cannot spend another Scud Coin on a duplicate hint');
assert.equal(c.sharedProgress['_coin_hints_' + c.deviceId].length, 1);
const standardHintText = "[Hint]: Racer's Podium is at Expert: Top 5 in Player 4's World. [Priority]";
c.on_PrintJSON({ type: 'Hint', receiving: 1,
  item: { item: 4321, location: 7002, player: 4, flags: 1 }, found: false,
  data: [{ type: 'text', text: standardHintText }] });
const mirrored = sent.filter(packet => packet.cmd === 'Say' && packet.text === standardHintText);
assert.equal(mirrored.length, 1, 'a server-confirmed hint is mirrored with official wording');
assert.equal(c.sharedProgress['_coin_hints_' + c.deviceId][0].announced, true);
let printed = 0;
c.on('print', () => printed++);
c.on_PrintJSON({ type: 'Chat', message: standardHintText,
  data: [{ type: 'text', text: standardHintText }] });
assert.equal(printed, 0, 'the originating slot does not show both the Hint and chat echo');
console.log('ok: Scud Coins create official priority hints and broadcast server wording globally');

// A device keeps a bounded recent history while preserving its own cumulative counters.
for (let i=0;i<205;i++) c.recordRace({id:'bounded-'+i,variant:'Medium',position:5,laps:0,overtakes:0});
assert(c.getSharedProgress().records.filter(r=>r.deviceId===c.deviceId).length<=200,
  'each installation retains no more than 200 recent race records');
console.log('ok: shared race history, personal stats and cumulative milestone sync');

console.log('all client tests passed');

c.state = 'connected';
c.sharedProgress = {};
c.sharedProgressKeyValue = 'test-uses';
c.sharedProgressLoaded = false;
c.items = [{item:31}];
c.itemName = () => 'DeathLink Shield';
assert.equal(c.consumePower('DeathLink Shield'), false);
c.sharedProgressLoaded = true;
assert.equal(c.consumePower('DeathLink Shield'), true);
c.items = [{item:31}];
assert.equal(c.consumePower('DeathLink Shield'), false, 'replay cannot replenish a charge');
console.log('ok: one use per synchronized inventory index');

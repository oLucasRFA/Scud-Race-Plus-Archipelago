'use strict';
// Replay selected single-player RAM samples through the real overlay and AP packet builder.
const assert = require('node:assert/strict');
const { createEnv } = require('./harness');
const map = require('../src/overlay/addresses.json');
assert.equal(map.gameRef, require('../game-source.json').ref);

const env = createEnv();
const { ScudAP: ap } = env.g;
ap.engine.memory = new WebAssembly.Memory({ initial: 40, maximum: 40, shared: true });
ap.engine.ram = 4096;
const ram = new Uint8Array(ap.engine.memory.buffer, ap.engine.ram);
ap.ui = { log() {}, toast() {}, refresh() {}, wantsLive: () => false };
for (const file of ['ap-data.js', 'ap-mem.js', 'ap-client.js', 'ap-game.js']) env.load(file);
const { game, client } = ap;
assert.equal(typeof game.raceStatus, 'undefined', 'the retired memory diagnostic is not exposed by the game API');
const D = env.g.ScudAPData;
game.addresses = game.normalizeAddresses(map);
const locations = D.allLocationNames();
const ids = Object.fromEntries(locations.map((name, i) => [name, i + 1]));
const checks = [];
client.send = (...packets) => {
  for (const p of packets) if (p.cmd === 'LocationChecks') checks.push(...p.locations.map(id => locations[id - 1]));
};
client.roomInfo = { seed_name: 'replay' };
client.creds = { server: 'localhost', slot: 'Player' };
client.on_Connected({ slot: 1, team: 0, missing_locations: Object.values(ids),
  slot_data: { courses: D.COURSES, goal: 'win_all_courses', car_checks: 'per_car', transmission_checks: true } });
const inventory = [...D.COURSES.map(D.courseItem), ...D.GT_CARS.map(D.carItem), ...D.TRANSMISSIONS.map(D.transmissionItem)];
client.storeGame(D.GAME_NAME, {
  location_name_to_id: ids,
  item_name_to_id: Object.fromEntries(inventory.map((name, i) => [name, i + 1])),
});

function sample(phase, rank, laps, result = 0) {
  ram[0x104004] = phase;
  ram[0x1812d4] = rank;
  ram[0x181298] = laps;
  ram[0x10525c] = result;
  game.poll();
  assert.equal(game.memoryError, null);
}
ram[0x10faa4] = 4;
ram[0x104f47] = 5;
ram[0x104f46] = 0;
sample(5, 38, 0); // attract
sample(17, 38, 0); // selection
sample(19, 39, 0); // rolling start
assert.equal(game.race, null);
sample(21, 39, 0);
assert.equal(game.race, null, 'the first inventory is still in flight');
client.on_ReceivedItems({ index: 0, items: inventory.map((_, i) => ({ item: i + 1, player: 0 })) });
sample(21, 39, 0);
sample(21, 37, 0);
assert.deepEqual(checks, [D.locOvertakes(1), D.locOvertakes(2)], 'passes sent before time up');
sample(21, 39, 0);
sample(26, 0, 0); // time up, ignore stale/reset rank
sample(27, 0, 0);
assert.deepEqual(checks, [D.locOvertakes(1), D.locOvertakes(2)]);
sample(17, 38, 0);
sample(21, 39, 0);
sample(21, 255, 0); // invalid rank
sample(22, 39, 1); // single transition field before phase 23
sample(23, 39, 1, 39);
sample(23, 39, 1, 39);
sample(23, 39, 1, 39);
sample(27, 39, 1, 39);
assert.deepEqual(checks.slice(2), [D.locLaps(1), D.locFinish('Super Beginner'),
  D.locCarAny('Dodge Viper GTS-R'), D.locTransmission('Automatic')]);
ram[0x10faa4] = 0;
ram[0x104f47] = 4;
sample(17, 38, 0);
sample(21, 39, 0);
sample(21, 38, 1);
sample(21, 37, 2);
sample(21, 37, 3);
assert.deepEqual(checks.slice(6), [D.locLaps(2), D.locLaps(3)], 'laps sent before the finish');
sample(23, 37, 4, 37); // normal polling can skip phase 22
sample(23, 1, 4, 37); // live position may drift after the line
sample(23, 1, 4, 37);
sample(27, 1, 4, 37);
assert.deepEqual(checks.slice(6), [D.locLaps(2), D.locLaps(3), D.locLaps(4),
  D.locFinish('Beginner (Day)'), D.locCarAny('Porsche 911 GT2')]);
const before = checks.length;
client.slotData.lap_checks = client.slotData.overtake_checks = false;
sample(17, 38, 0);
sample(21, 39, 0);
sample(21, 0, 5);
sample(23, 0, 6);
sample(27, 0, 6);
assert.deepEqual(checks.slice(before), [D.locTop3('Beginner (Day)'), D.locFirst('Beginner (Day)')]);
client.slotData.lap_checks = client.slotData.overtake_checks = true;
game.held.delete(D.courseItem('Beginner (Day)'));
sample(17, 38, 0);
sample(21, 39, 0);
sample(21, 0, 5);
sample(23, 0, 6);
sample(27, 0, 6);
assert.equal(checks.length, before + 2, 'locked content cannot earn milestones');

// Super Beginner, six laps with extra time. Raw rank 13 at the line, 19 by results.
// Acknowledge checks from the previous replay before resetting the synthetic room state.
client.acknowledgeChecks(Object.values(ids));
client.checked.clear();
client.missing = new Set(Object.values(ids));
checks.length = 0;
ram[0x10faa4] = 4;
ram[0x104f47] = 5;
sample(17, 38, 0);
sample(19, 39, 0);
sample(21, 39, 0);
sample(21, 23, 0);
sample(21, 16, 1);
sample(21, 14, 3);
sample(21, 13, 5);
sample(23, 13, 6, 13);
sample(23, 15, 6, 13);
sample(23, 15, 6, 13);
sample(27, 17, 6, 13);
sample(29, 19, 6, 13);
assert.deepEqual(checks, [
  ...Array.from({ length: 7 }, (_, i) => D.locOvertakes(i + 1)),
  ...Array.from({ length: 5 }, (_, i) => D.locLaps(i + 1)),
  D.locFinish('Super Beginner'), D.locCarAny('Dodge Viper GTS-R'), D.locTransmission('Automatic'),
]);
console.log('ok: bundled RAM map to LocationChecks, including time up and both finish transitions');

// Cumulative seeds use the thresholds supplied by the APWorld.
const slotData = {
  courses: D.COURSES, starting_course: 'Beginner (Day)', starting_car: 'Porsche 911 GT2',
  starting_transmission: 'Automatic', overtake_milestones: [20, 40, 60], lap_milestones: [5, 10],
};
function connect(seed, slot = 1, checked = []) {
  checks.length = 0;
  client.roomInfo.seed_name = seed;
  client.on_Connected({ slot, team: 0, slot_data: slotData, checked_locations: checked,
    missing_locations: Object.values(ids).filter(id => !checked.includes(id)) });
  client.on_ReceivedItems({ index: 0, items: [] });
}
ram[0x10faa4] = 0;
ram[0x104f47] = 4;
connect('season');
sample(17, 39, 0);
sample(21, 39, 0);
sample(21, 25, 3);
sample(26, 0, 0);
assert.deepEqual(checks, []);
sample(17, 39, 0);
sample(21, 39, 0);
sample(21, 33, 2);
assert.deepEqual(checks, [D.locOvertakes(20), D.locLaps(5)]);
connect('season', 1, checks.map(name => ids[name]));
sample(21, 33, 2);
sample(21, 4, 3); // currently fifth, no placement until the finish
assert.deepEqual(checks, [D.locOvertakes(40)]);
sample(23, 7, 4, 7);
sample(23, 7, 4, 7);
sample(23, 7, 4, 7);
assert.deepEqual(checks.slice(1), [D.locFinish('Beginner (Day)'), ...[20, 15, 10].map(n => D.locTop('Beginner (Day)', n))]);
connect('season', 2);
connect('other');
sample(21, 39, 0);
sample(21, 0, 5);
sample(23, 0, 6, 0);
sample(23, 0, 6, 0);
sample(23, 0, 6, 0);
assert.deepEqual(checks, [D.locOvertakes(20), D.locLaps(5), D.locFinish('Beginner (Day)'),
  ...[20, 15, 10, 5, 4, 3, 2].map(n => D.locTop('Beginner (Day)', n)), D.locFirst('Beginner (Day)')]);
console.log('ok: cumulative thresholds, time up, reconnect, slot isolation and finish-only positions');

const heap = new Uint8Array(ap.engine.memory.buffer);
function input(steer = 128) {
  heap[4] = steer;
  heap[5] = 255;
  game.filterInput(heap, 0);
  return [heap[4], heap[5]];
}
let menu;
ap.ui.showSelection = value => { menu = value; };
slotData.hidden_locked = true;
connect('locks');
ram[0x1804db] = 3;
sample(17, 39, 0);
assert.equal(menu.key, 'course');
assert.deepEqual([...menu.cards], ['Super Beginner', null, 'Beginner (Night)', 'Medium', 'Expert']);
const originalCourseUnlocked = game.courseUnlocked;
let permissionReads = 0;
game.courseUnlocked = (...args) => { permissionReads++; return originalCourseUnlocked(...args); };
for (let i = 0; i < 10; i++) sample(17, 39, 0);
assert.equal(permissionReads, 0, 'an unchanged inventory should not rebuild permissions every poll');
ap.engine.env = { DAYTO_REVERSE: '1' };
sample(17, 39, 0);
assert.equal(menu.cards[1], 'Beginner (Day)', 'the reverse session must invalidate forward permissions');
ap.engine.env.DAYTO_REVERSE = '0';
sample(17, 39, 0);
assert.equal(menu.cards[1], null);
const originalCourses = game.addresses.courseValues;
game.addresses.courseValues = { ...originalCourses, 0: 'Expert', 3: 'Beginner (Day)' };
sample(17, 39, 0);
assert.equal(menu.cards[4], null, 'cursor remapping must invalidate cached permissions');
game.addresses.courseValues = originalCourses;
sample(17, 39, 0);
game.courseUnlocked = originalCourseUnlocked;
const beforeSteering = ram.slice();
for (let i = 0; i < 6; i++) assert.deepEqual(input(), [128, 0]);
assert.deepEqual(input(), [1, 0]);
assert.deepEqual(ram, beforeSteering, 'steering must leave all arcade RAM unchanged');
client.on_ReceivedItems({ index: 0, items: [{ item: inventory.indexOf(D.courseItem('Expert')) + 1 }] });
assert.equal(menu.cards[4], null);
assert.deepEqual(input(), [128, 255]);
ram[0x180337] = 4;
ram[0x1804df] = 1; // already set during the car confirmation animation
sample(17, 39, 0);
assert.equal(menu.key, 'car');
assert.deepEqual([...menu.cards], [null, 'Ferrari F40', 'Dodge Viper GTS-R', 'McLaren F1 GTR']);
ram[0x180337] = 5;
ram[0x104f46] = 1;
sample(17, 39, 0);
assert.deepEqual([...menu.cards], [null, 'Manual']);
assert.equal(input()[1], 0);
sample(19, 39, 0);
assert.equal(menu, null);
assert.deepEqual(input(255), [255, 255]);
sample(17, 39, 0);
client.disconnect();
assert.equal(menu, null);
assert.deepEqual(input(255), [255, 255]);
console.log('ok: card order, read-only menu locks, item delivery and disconnect');

slotData.finish_race_milestones = [1, 3, 5];
ram[0x104f46] = 0;
connect('finishes');
for (const phase of [23, 26, 22, 23]) {
  sample(17, 39, 0);
  sample(21, 39, 0);
  for (let i = 0; i < 6; i++) sample(phase, 32, 0, 32);
  sample(27, 32, 0);
}
assert.deepEqual(checks.filter(n => /^Finish [0-9]/.test(n)), ['Finish 1 Race', 'Finish 3 Races']);
connect('finishes', 1, checks.map(n => ids[n]));
connect('finishes', 2);
console.log('ok: repeat finishes, cooldown, time up, reconnect and slot isolation');

// DeathLink only expires the current race. Replays, finishes and menu
// deaths cannot carry over to another race or cause an echo.
const packets = [], notices = [];
client.send = (...ps) => packets.push(...ps);
ap.ui.toast = (text, kind) => { if (kind === 'death') notices.push(text); };
slotData.death_link = true;
connect('linked');
assert.equal(packets[0].cmd, 'ConnectUpdate');
assert.equal(packets[0].tags[0], 'DeathLink');
const bounce = (time, source = 'Other') => client.on_Bounced({ tags: ['DeathLink'], data: { time, source } });
const sent = () => packets.filter(p => p.cmd === 'Bounce');
const timer = () => ap.mem.read('ram', 0x104012, 'u16be');
ram[0x104f46] = 0;
ram[0x104012] = 12;
sample(17, 39, 0);
bounce(1);
assert.equal(timer(), 3072);
sample(21, 39, 0);
bounce(1);
bounce(2, 'Player');
assert.equal(timer(), 3072);
bounce(3);
assert.equal(timer(), 0);
assert.match(notices.at(-1), /Other died.*Time up/);
sample(27, 39, 0);
assert.equal(sent().length, 0);
ram[0x104012] = 12;
sample(21, 39, 0);
bounce(3);
assert.equal(timer(), 3072);
sample(26, 39, 0);
sample(27, 39, 0);
assert.equal(sent().length, 1);
assert.equal(sent()[0].tags[0], 'DeathLink');
assert.equal(sent()[0].data.source, 'Player');
assert(Number.isFinite(sent()[0].data.time));
assert.match(notices.at(-1), /Sent to linked players/);
sample(21, 39, 0);
sample(23, 3, 4, 3);
bounce(4);
assert.equal(timer(), 3072);
sample(27, 3, 4);
client.setDeathLink(false);
assert.equal(packets.at(-1).tags.length, 0);
connect('linked');
assert.equal(client.deathLink, false);
sample(21, 39, 0);
bounce(5);
assert.equal(timer(), 3072);
sample(27, 39, 0);
assert.equal(sent().length, 1);
console.log('ok: DeathLink timeout, remote death, duplicate suppression, finish and opt-out');

async function testSavedMaps() {
  await game.ready;
  let saved = { ...map, version: 2, fields: {} };
  env.g.fetch = async url => ({ ok: true, json: async () => url.startsWith('/ap-user/') ? saved : map });
  await game.loadAddresses();
  assert(game.capabilities().autoRace, 'old user map cannot suppress the bundled phase fields');
  assert.equal(saved.version, 2);
  saved = { ...map, gameRef: 'different build', fields: {} };
  await game.loadAddresses();
  assert(game.capabilities().autoRace);
  saved = { ...map, positionBase: 1 };
  await game.loadAddresses();
  assert.equal(game.addresses.positionBase, 1, 'compatible user map still wins');
  console.log('ok: saved map compatibility');
}
testSavedMaps().catch(err => { console.error(err); process.exitCode = 1; });

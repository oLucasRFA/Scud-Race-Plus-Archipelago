'use strict';
// Race detection and selection locks of ap-game.js, driven by simulated memory.  node tools/test-game.js
const assert = require('assert');
const { createEnv } = require('./harness');

const env = createEnv();
env.load('ap-data.js');
const D = env.g.ScudAPData;
const ScudAP = env.g.ScudAP;

// --- fake memory: offset -> value ------------------------------------------
const OFF = { course: 100, car: 101, trans: 102, inRace: 103, finished: 104, position: 105, currentPosition: 106, overtakeCounter: 107, currentLap: 108 };
const mv = {};
const set = (o) => Object.assign(mv, o);
let guards = [];
ScudAP.mem = {
  ready: () => true,
  TYPE_SIZE: { u8: 1, u16be: 2, u32be: 4 },
  read: (base, off) => mv[off] || 0,
  setGuards: (g) => { guards = JSON.parse(JSON.stringify(g)); return { hits: 0 }; },
};

// --- fake Archipelago client -------------------------------------------------
const ids = new Map();
D.allLocationNames().forEach((n, i) => ids.set(n, 5000 + i));
const sentIds = [];
const client = {
  isConnected: true, items: [], checked: new Set(), missing: new Set(ids.values()), slot: 1,
  slotData: { courses: D.COURSES, goal: 'win_all_courses', car_checks: 'none', transmission_checks: false, overtake_checks: true, lap_checks: true, reverse_mode: 'off', hidden_locked: false, transmission_randomized: true },
  itemName: (id) => `Item ${id}`, playerName: () => 'Me', locationId: (n) => ids.get(n),
  saveKey: (s) => `test.${s}`, on() {}, sendGoal() {},
  sendChecks(list) { sentIds.push(...list); list.forEach((id) => { this.checked.add(id); this.missing.delete(id); }); return list.length; },
};
ScudAP.client = client;
const logs = [];
ScudAP.ui = { toast() {}, log: (m) => logs.push(m), wantsLive: () => false, refresh() {} };

env.g.fetch = async () => ({ ok: true, json: async () => ({}) });
env.load('ap-game.js');
const game = ScudAP.game;

const field = (offset) => ({ base: 'ram', offset, type: 'u8' });
game.addresses = game.normalizeAddresses({
  fields: { courseCursor: field(OFF.course), carCursor: field(OFF.car), transmissionCursor: field(OFF.trans), inRace: field(OFF.inRace), finishedFlag: field(OFF.finished), finishPosition: field(OFF.position), currentPosition: field(OFF.currentPosition), overtakeCounter: field(OFF.overtakeCounter), currentLap: field(OFF.currentLap) },
  courseValues: { 0: 'Beginner (Day)', 2: 'Medium', 3: 'Expert' },
  carValues: { 0: 'Porsche 911 GT2', 1: 'Ferrari F40' },
  transmissionValues: { 0: 'Automatic', 1: 'Manual' },
  positionValues: { 0: '1st', 1: '2nd', 2: '3rd', 3: '4th', 4: '5th', 5: '6th', 6: '7th', 7: '8th' },
  overtakeValues: { 0: 'Overtakes 0', 1: 'Overtakes 1', 2: 'Overtakes 2', 3: 'Overtakes 3', 4: 'Overtakes 4' },
  lapValues: { 0: 'Lap 1', 1: 'Lap 2', 2: 'Lap 3' },
  positionBase: 0,   // 1st place = 0
});
const holdAll = () => { game.held = new Set([...D.COURSES.map(D.courseItem), ...D.GT_CARS.map(D.carItem), ...D.TRANSMISSIONS.map(D.transmissionItem)]); };
const names = (v, ...extra) => [D.locFinish(v), ...extra].map((n) => ids.get(n));
const resetRaceState = () => { Object.keys(mv).forEach((k) => delete mv[k]); sentIds.length = 0; game.race = null; game.lastSelection = null; };
const poll = (n = 1) => { for (let i = 0; i < n; i++) game.poll(); };

// 1) Selection locks: Expert is not unlocked -> only 0 and 2 are allowed on the course cursor.
holdAll(); game.held.delete(D.courseItem('Expert'));
poll();
const g = guards.find((x) => x.key === 'course');
assert(g, 'course guard exists');
assert.strictEqual(JSON.stringify(g.allowed), '[0,2]');
console.log('ok 1: locked course is excluded from the cursor guard');

// 2) The selection is read from the last menu poll, not from a possibly reset menu.
resetRaceState(); holdAll();
set({ [OFF.course]: 2, [OFF.car]: 1, [OFF.trans]: 1 });   // Medium, Ferrari F40, Manual
poll();
set({ [OFF.course]: 0, [OFF.car]: 0, [OFF.trans]: 0, [OFF.inRace]: 1 });   // menus wiped as the race loads
poll();
assert(game.race, 'race detected');
assert.strictEqual(game.race.variant, 'Medium');
assert.strictEqual(game.race.car, 'Ferrari F40');
assert.strictEqual(game.race.transmission, 'Manual');
assert(game.race.valid);
console.log('ok 2: race remembers the last menu selection');

// 3) The finish position is read once it is stable (it is written a few frames late).
set({ [OFF.finished]: 1, [OFF.position]: 4 });   // stale value: would be 5th
poll();
assert.strictEqual(sentIds.length, 0, 'nothing reported on the first read');
set({ [OFF.position]: 0 });                       // real value: 1st
poll(3);
assert.strictEqual(JSON.stringify(sentIds.slice().sort()), JSON.stringify(names('Medium', D.locTop3('Medium'), D.locFirst('Medium')).sort()), 'reported as 1st (finish + top 3 + 1st), not as 5th');
console.log('ok 3: final position settles before reporting');

// 4) Leaving the race screen right after the finish still reports the last read.
resetRaceState(); holdAll();
set({ [OFF.course]: 3, [OFF.car]: 0, [OFF.trans]: 0 }); poll();
set({ [OFF.inRace]: 1 }); poll();
set({ [OFF.finished]: 1, [OFF.position]: 1 }); poll();          // 2nd place
set({ [OFF.inRace]: 0, [OFF.finished]: 0 }); poll();            // back to the menus
assert.strictEqual(JSON.stringify(sentIds.slice().sort()), JSON.stringify(names('Expert', D.locTop3('Expert')).sort()), '2nd place: finish + top 3');
assert.strictEqual(game.race, null);
console.log('ok 4: leaving the race flushes the report');

// 5) A position that never settles is reported after the timeout.
resetRaceState(); holdAll();
set({ [OFF.course]: 0, [OFF.car]: 0, [OFF.trans]: 0 }); poll();
set({ [OFF.inRace]: 1 }); poll();
set({ [OFF.finished]: 1 });
for (let i = 0; i < 19; i++) { set({ [OFF.position]: i % 2 }); poll(); }
assert.strictEqual(sentIds.length, 0, 'still waiting after 19 polls');
set({ [OFF.position]: 7 }); poll();                              // 20th poll: reports 8th place
assert.strictEqual(JSON.stringify(sentIds), JSON.stringify(names('Beginner (Day)')), '8th place: finish only');
console.log('ok 5: unstable position is reported after the timeout');

// 6) A locked selection never sends checks.
resetRaceState(); holdAll(); game.held.delete(D.courseItem('Expert'));
set({ [OFF.course]: 3, [OFF.car]: 0, [OFF.trans]: 0 }); poll();
set({ [OFF.inRace]: 1 }); poll();
set({ [OFF.finished]: 1, [OFF.position]: 0 }); poll(5);
assert.strictEqual(sentIds.length, 0);
assert(game.race && !game.race.valid);
console.log('ok 6: locked course does not count');

// 7) Every place gained counts, including passing the same CPU again after it passed us.
resetRaceState(); holdAll();
game.addresses.fields.overtakeCounter = null; // exercise the HUD-position fallback
set({ [OFF.course]: 0, [OFF.car]: 0, [OFF.trans]: 0, [OFF.currentPosition]: 7 }); poll();
set({ [OFF.inRace]: 1 }); poll(); // 8th place baseline
set({ [OFF.currentPosition]: 6 }); poll(); // pass one car
set({ [OFF.currentPosition]: 7 }); poll(); // CPU passes us: no subtraction
set({ [OFF.currentPosition]: 6 }); poll(); // pass that CPU again
set({ [OFF.currentPosition]: 4 }); poll(); // gain two more places
assert.strictEqual(game.race.overtakes, 4);
const overtakeChecks = [1, 2, 3, 4].map((n) => ids.get(D.locOvertakes(n))).sort((a,b) => a-b);
assert.deepStrictEqual(sentIds.slice().sort((a,b) => a-b), overtakeChecks);
console.log('ok 7: repeat passes are counted, lost places never subtract');
game.addresses.fields.overtakeCounter = field(OFF.overtakeCounter);

// 8) Lap transitions send milestones once.
resetRaceState(); holdAll();
set({ [OFF.course]: 0, [OFF.car]: 0, [OFF.trans]: 0, [OFF.currentLap]: 0 }); poll();
set({ [OFF.inRace]: 1 }); poll(); // Lap 1 baseline
set({ [OFF.currentLap]: 1 }); poll(); // completed lap 1
set({ [OFF.currentLap]: 2 }); poll(); // completed lap 2
assert.strictEqual(game.race.completedLaps, 2);
const lapChecks = [1, 2].map((n) => ids.get(D.locLaps(n))).sort((a,b) => a-b);
assert.deepStrictEqual(sentIds.slice().sort((a,b) => a-b), lapChecks);
console.log('ok 8: completed laps trigger the matching milestones');

// 9) When mapped, the game's own counter takes precedence over rank inference.
resetRaceState(); holdAll();
[1, 2].forEach((n) => { const id = ids.get(D.locOvertakes(n)); client.missing.add(id); client.checked.delete(id); });
game.addresses.fields.currentPosition = null;
set({ [OFF.course]: 0, [OFF.car]: 0, [OFF.trans]: 0, [OFF.overtakeCounter]: 0 }); poll();
set({ [OFF.inRace]: 1 }); poll();
set({ [OFF.overtakeCounter]: 1 }); poll();
set({ [OFF.overtakeCounter]: 2 }); poll();
assert.strictEqual(game.race.overtakes, 2);
assert.deepStrictEqual(sentIds.slice().sort((a,b) => a-b), [1, 2].map((n) => ids.get(D.locOvertakes(n))).sort((a,b) => a-b));
console.log('ok 9: native overtake counter is preferred');

// 10) Podium goal items are suggested before ordinary course unlocks.
client.items = [{ item: 1 }];
client.itemName = (id) => id === 1 ? 'Scud Coin' : `Item ${id}`;
client.locationName = (id) => `Location ${id}`;
client.slotData = {
  goal: 'podium',
  coins_per_hint: 1,
  hint_targets: [
    { item: D.courseItem('Medium'), player: 1, location: 7001 },
    { item: D.PODIUM_ITEM, player: 1, location: 7002 },
  ],
};
game.held.clear();
const podiumHint = game.useCoinHint();
assert(podiumHint.ok, 'a Scud Coin hint should be available');
assert(podiumHint.text.startsWith('Podium is '), 'Podium progression should be hinted first');
console.log('ok 10: Podium goal items receive hint priority');

// 11) Custom Top 5 podium goal checks accept a 4th-place result.
resetRaceState(); holdAll();
client.checked.clear();
client.missing = new Set(ids.values());
client.slotData = { courses: D.COURSES, variants: D.COURSES, goal: 'podium',
  podium_position: 5, podium_required: 1, variants: ['Medium'],
  car_checks: 'off', transmission_checks: false,
  reverse_mode: 'off', hidden_locked: false, transmission_randomized: false };
const customPodium = game.reportRace({ variant: 'Medium', car: 'Porsche 911 GT2',
  transmission: 'Automatic', position: 4, source: 'manual' });
assert.equal(customPodium.error, undefined);
assert.deepStrictEqual(sentIds, [ids.get(D.locFinish('Medium')), ids.get(D.locTop('Medium', 5))],
  '4th place checks the finish and configured Top 5 location only');
assert.equal(game.goalProgress().done, true, 'the local goal display counts a configured Top 5 result');
assert.match(game.goalProgress().text, /Top 5/);
console.log('ok 11: configurable Top 5 podium accepts 4th place and advances goal');

async function testAddressProfiles() {
  env.load('memory-profiles.js');
  await game.memoryProfilesReady;
  env.store.remove('scudap.addressProfiles.v1');
  const gameRef = 'abcdef1234567890abcdef1234567890abcdef12';
  const baseMap = {
    version: 3, gameRef,
    fields: { courseCursor: field(OFF.course), carCursor: field(OFF.car) },
    courseValues: { 0: 'Beginner (Day)', 2: 'Medium' },
    carValues: { 0: 'Porsche 911 GT2' },
  };
  game.addresses = game.normalizeAddresses(baseMap);

  await game.saveAddressProfile('Default map');
  game.addresses.fields.courseCursor.offset = OFF.course + 10;
  await game.saveAddressProfile('Alternate layout');
  await game.useAddressProfile('Default map');
  assert.strictEqual(game.addresses.fields.courseCursor.offset, OFF.course,
    'loading a named profile restores its own field map');
  assert.strictEqual(game.activeAddressProfile, 'Default map');

  const exported = game.exportAddressProfiles();
  assert.strictEqual(Object.keys(exported.profiles).length, 2);
  await game.deleteAddressProfile('Alternate layout');
  assert.strictEqual(game.getAddressProfiles().length, 1);
  await game.importAddressProfiles(exported);
  assert.strictEqual(game.getAddressProfiles().length, 2,
    'import restores named profiles');

  const futureMap = { ...baseMap, version: 4, gameRef: '1234567890abcdef1234567890abcdef12345678' };
  await game.importAddressProfiles({ schema: 1, activeProfile: 'Future build', profiles: { 'Future build': futureMap } });
  const future = game.getAddressProfiles().find(profile => profile.name === 'Future build');
  assert(future && !future.compatible, 'profiles for other builds are retained but not selectable');
  await assert.rejects(() => game.useAddressProfile('Future build'), /different game revision/);
  console.log('ok: versioned memory profiles, import/export and game compatibility');
}

testAddressProfiles().then(() => console.log('all game tests passed')).catch(error => {
  console.error(error);
  process.exitCode = 1;
});

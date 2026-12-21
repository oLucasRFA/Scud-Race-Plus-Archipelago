'use strict';
const assert=require('node:assert/strict');
const E=require('../src/overlay/engagement-data');

const day='2026-12-21';
const next='2026-12-22';
const a=E.dailyChallenges(day),b=E.dailyChallenges(day),c=E.dailyChallenges(next);
assert.deepEqual(a.map(x=>x.id),b.map(x=>x.id),'daily set is stable for the same UTC date');
assert.equal(a.length,3,'exactly three daily challenges are selected');
assert.equal(new Set(a.map(x=>x.id)).size,3,'daily challenges are distinct');
assert(a.every(x=>E.TASKS.some(t=>t.id===x.id)),'daily tasks come from the supported catalog');
assert.notDeepEqual(a.map(x=>x.id),c.map(x=>x.id),'daily set rotates on a different date');

const utc=Date.parse(day+'T12:00:00.000Z');
const records=[
  {id:'r1',recordedAt:utc,position:1,variant:'Expert',car:'Porsche 911 GT2',transmission:'Manual',laps:7,overtakes:45},
  {id:'r2',recordedAt:utc+60000,position:2,variant:'Medium',car:'Ferrari F40',transmission:'Automatic',laps:5,overtakes:40},
  {id:'r3',recordedAt:utc-86400000,position:1,variant:'Beginner',car:'Dodge Viper GTS-R',transmission:'Manual',laps:7,overtakes:80},
  {id:'r4',recordedAt:utc+120000,position:4,variant:'Expert Reverse',car:'Cat',transmission:'Automatic',laps:0,overtakes:0},
];
const progress=E.dailyProgress(records,day);
assert(progress.every(x=>Number.isFinite(x.progress)&&x.progress>=0&&x.progress<=x.target),'daily progress stays within target bounds');
assert(progress.every(x=>x.complete===(x.progress>=x.target)),'daily completion is derived from progress');
const result=E.achievementProgress(records,{races:100,laps:100,overtakes:1000});
assert(result.find(x=>x.id==='hundred-races').complete,'race milestone achievements use synchronized totals');
assert(result.find(x=>x.id==='hundred-laps').complete,'lap milestone achievements use synchronized totals');
assert(result.find(x=>x.id==='thousand-overtakes').complete,'overtake milestone achievements use synchronized totals');
assert(result.find(x=>x.id==='first-win').complete,'win achievement reads a race result');
assert(result.find(x=>x.id==='all-gt-cars').progress===3,'car variety counts distinct GT cars, not hidden vehicles');
assert.throws(()=>E.dailyChallenges('not-a-date'));
console.log('ok: daily challenges and local achievement calculations');

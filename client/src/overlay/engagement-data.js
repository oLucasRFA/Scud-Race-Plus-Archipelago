'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ScudAPEngagement = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const TASKS = [
    { id:'three-races', title:'Complete 3 races', metric:'races', target:3 },
    { id:'win-one', title:'Win a race', metric:'wins', target:1 },
    { id:'podium-one', title:'Finish on the podium', metric:'podiums', target:1 },
    { id:'two-variants', title:'Race on 2 different course variants', metric:'variants', target:2 },
    { id:'eighty-overtakes', title:'Accumulate 80 overtakes', metric:'overtakes', target:80 },
    { id:'fifteen-laps', title:'Complete 15 laps', metric:'laps', target:15 },
    { id:'three-cars', title:'Drive 3 different GT cars', metric:'cars', target:3 },
    { id:'manual-finish', title:'Finish a race with Manual', metric:'manual', target:1 },
  ];

  const GT_CARS = new Set(['Porsche 911 GT2','Ferrari F40','Dodge Viper GTS-R','McLaren F1 GTR']);

  const ACHIEVEMENTS = [
    { id:'first-race', title:'Green Flag', description:'Finish your first race.', metric:'races', target:1 },
    { id:'first-win', title:'Winner', description:'Win your first race.', metric:'wins', target:1 },
    { id:'first-podium', title:'On the Podium', description:'Finish in the Top 3.', metric:'podiums', target:1 },
    { id:'five-variants', title:'Course Explorer', description:'Finish on five distinct course variants.', metric:'variants', target:5 },
    { id:'manual-driver', title:'Stick Shift', description:'Finish a race with Manual transmission.', metric:'manual', target:1 },
    { id:'all-gt-cars', title:'Four-Wheel Collector', description:'Finish a race with every GT car.', metric:'cars', target:4 },
    { id:'hundred-races', title:'Road Warrior', description:'Finish 100 races across your synchronized progress.', metric:'races', target:100 },
    { id:'hundred-wins', title:'Century of Wins', description:'Win 100 races.', metric:'wins', target:100 },
    { id:'hundred-laps', title:'Lap Specialist', description:'Complete 100 synchronized laps.', metric:'laps', target:100 },
    { id:'thousand-overtakes', title:'Traffic Breaker', description:'Accumulate 1,000 synchronized overtakes.', metric:'overtakes', target:1000 },
  ];

  function validRecords(records) {
    const unique = new Map();
    for (const record of Array.isArray(records) ? records : []) {
      if (!record || !record.id || !Number.isFinite(Number(record.position))) continue;
      unique.set(String(record.id), record);
    }
    return Array.from(unique.values());
  }

  function utcDateKey(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) throw new Error('Invalid date for daily challenge.');
    return date.toISOString().slice(0,10);
  }

  function dailyChallenges(day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Date must use YYYY-MM-DD.');
    let seed = 2166136261;
    for (const char of day) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
    const shuffled = TASKS.slice();
    for (let i=shuffled.length-1;i>0;i--) {
      seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
      const j = seed % (i+1);
      [shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];
    }
    return shuffled.slice(0,3).map(task=>({...task}));
  }

  function dailyProgress(records, day) {
    const all = validRecords(records);
    const start = Date.parse(day + 'T00:00:00.000Z');
    if (!Number.isFinite(start)) throw new Error('Invalid UTC date.');
    const end = start + 86400000;
    const today = all.filter(r => Number(r.recordedAt) >= start && Number(r.recordedAt) < end);
    const metrics = {
      races: today.length,
      wins: today.filter(r=>Number(r.position)===1).length,
      podiums: today.filter(r=>Number(r.position)>=1&&Number(r.position)<=3).length,
      variants: new Set(today.map(r=>r.variant).filter(Boolean)).size,
      overtakes: today.reduce((n,r)=>n+Math.max(0,Number(r.overtakes)||0),0),
      laps: today.reduce((n,r)=>n+Math.max(0,Number(r.laps)||0),0),
      cars: new Set(today.map(r=>r.car).filter(car=>GT_CARS.has(car))).size,
      manual: today.some(r=>String(r.transmission).toLowerCase()==='manual')?1:0,
    };
    return dailyChallenges(day).map(task=>{
      const progress = Number(metrics[task.metric]) || 0;
      return {...task,progress:Math.min(progress,task.target),complete:progress>=task.target};
    });
  }

  function achievementProgress(records, totals) {
    const all = validRecords(records);
    const safeTotals = totals && typeof totals === 'object' ? totals : {};
    const metrics = {
      races: Math.max(all.length, Number(safeTotals.races)||0),
      wins: all.filter(r=>Number(r.position)===1).length,
      podiums: all.filter(r=>Number(r.position)>=1&&Number(r.position)<=3).length,
      variants: new Set(all.map(r=>r.variant).filter(Boolean)).size,
      manual: all.some(r=>String(r.transmission).toLowerCase()==='manual')?1:0,
      cars: new Set(all.map(r=>r.car).filter(car=>GT_CARS.has(car))).size,
      laps: Math.max(0,Number(safeTotals.laps)||0),
      overtakes: Math.max(0,Number(safeTotals.overtakes)||0),
    };
    return ACHIEVEMENTS.map(item=>{
      const progress=Math.min(Number(metrics[item.metric])||0,item.target);
      return {...item,progress,complete:progress>=item.target};
    });
  }

  return {
    TASKS: TASKS.map(t=>({...t})),
    ACHIEVEMENTS: ACHIEVEMENTS.map(a=>({...a})),
    utcDateKey,
    dailyChallenges,
    dailyProgress,
    achievementProgress,
  };
});
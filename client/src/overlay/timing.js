'use strict';
(function (root) {
  const valid = n => Number.isSafeInteger(n) && n > 0 && n <= 57 * 3600;
  function readClock(read) {
    // Only a saved finish is eligible, never a timeout or a menu position.
    if (![22, 23].includes(read(0x104004, 'u8'))) return null;
    const count = read(0x181298, 'u8');
    if (!Number.isInteger(count) || count < 1 || count > 6) return null;
    const lapTicks = Array.from({length:count}, (_, i) => read(0x105284 + i * 4, 'u32be'));
    const raceTicks = read(0x10400c, 'u32be');
    const result = {lapTicks, raceTicks};
    return reliable(result) ? result : null;
  }
  function reliable(r) {
    return !!r && valid(r.raceTicks) && Array.isArray(r.lapTicks) &&
      r.lapTicks.length >= 1 && r.lapTicks.length <= 6 && r.lapTicks.every(valid) &&
      r.lapTicks.reduce((a,b) => a+b, 0) === r.raceTicks;
  }
  function format(ticks) {
    if (!valid(ticks)) return '—';
    const cs = Math.floor(ticks * 100 / 57);
    return Math.floor(cs / 6000) + ':' + String(Math.floor(cs / 100) % 60).padStart(2,'0') +
      '.' + String(cs % 100).padStart(2,'0');
  }
  function key(r) { return JSON.stringify([r.variant,r.car,r.transmission,r.lapTicks.length]); }
  function best(records) {
    const groups = new Map();
    for (const r of records) {
      if (!reliable(r)) continue;
      const k = key(r);
      const row = groups.get(k) || {race:r, lap:Infinity};
      if (row.race.raceTicks > r.raceTicks) row.race = r;
      row.lap = Math.min(row.lap, ...r.lapTicks);
      groups.set(k, row);
    }
    return groups;
  }
  function standings(players) {
    const boards = new Map();
    for (const {slot, name, records} of players) {
      for (const [k, {race, lap}] of best(records)) {
        if (!boards.has(k)) boards.set(k, []);
        boards.get(k).push({slot, name, race, lap});
      }
    }
    for (const entries of boards.values()) {
      entries.sort((a,b) => a.race.raceTicks - b.race.raceTicks || a.slot - b.slot);
    }
    return boards;
  }
  const api = { readClock, reliable, format, key, best, standings };
  if (typeof module !== 'undefined') module.exports = api;
  else root.ScudAP.timing = api;
})(typeof window === 'undefined' ? globalThis : window);

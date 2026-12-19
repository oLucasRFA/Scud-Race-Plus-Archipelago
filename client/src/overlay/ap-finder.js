/*
 * ap-finder.js — Guided finder for the memory fields (Memory tab).
 *
 * Instead of running scan/changed/unchanged by hand, the player puts the game
 * in a known state, says which one it is, and presses Capture. After a few
 * captures the finder shows only the RAM bytes that behave like the field:
 *
 *   values fields (course/car/transmission cursor, finish position):
 *     - the byte holds the SAME value every time the same option is captured,
 *     - it holds DIFFERENT values for different options,
 *     - it did not move by itself while the capture was taken (idle check).
 *   flag fields (inRace, finishedFlag):
 *     - 0 in the "off" state and ≠ 0 in the "on" state, constant inside each.
 *
 * The RAM is stored in guest byte order (checked against the ROM's own text:
 * "FREE PLAY", "COURSE" appear in plain order), so a byte offset here is the
 * arcade's address, and a big-endian value that fits 8 bits is found at its
 * last byte. Everything is reported as u8, which is what the Memory tab reads.
 *
 * Works in the browser (ScudAP.finder) and in Node (module.exports.analyze),
 * so the algorithm can be tested without the game: tools/test-finder.js.
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------------------
  // Pure analysis
  // ---------------------------------------------------------------------------
  /** Higher = more likely a real cursor / flag (cursor indices are small, consecutive, ordered). */
  function score(vals, kind) {
    const max = Math.max(...vals), min = Math.min(...vals);
    let s = 0;
    if (max <= 7) s += 5; else if (max <= 15) s += 4; else if (max <= 63) s += 2;
    if (kind === 'flag') return s + (min === 0 && max === 1 ? 4 : 0);
    const sorted = vals.slice().sort((a, b) => a - b);
    if (sorted.every((v, i) => i === 0 || v - sorted[i - 1] === 1)) s += 3;   // 0,1,2,3
    if (min === 0 || min === 1) s += 1;
    let inc = true, dec = true;
    for (let i = 1; i < vals.length; i++) { if (vals[i] <= vals[i - 1]) inc = false; if (vals[i] >= vals[i - 1]) dec = false; }
    if (inc) s += 3; else if (dec) s += 1;
    return s;
  }

  /**
   * caps:     [{ group, snap }]  group = index of the option shown, snap = Uint8Array copy of the RAM.
   * unstable: Uint8Array|null    1 = the byte changed by itself during some capture.
   * opts:     { kind: 'values'|'flag', minGroups, limit }
   * Returns { groups, needMore, total, truncated, candidates: [{ off, vals, score, copies }] }
   *   vals[k] is the value for groups[k] (groups sorted by option index).
   */
  function analyze(caps, unstable, opts = {}) {
    const kind = opts.kind || 'values', limit = opts.limit || 200000, minGroups = opts.minGroups || 2;
    const groups = Array.from(new Set(caps.map((c) => c.group))).sort((a, b) => a - b);
    const out = { groups, needMore: Math.max(0, minGroups - groups.length), hasRepeat: caps.length > groups.length, total: 0, truncated: false, candidates: [] };
    if (!caps.length || groups.length < Math.max(2, minGroups)) return out;
    if (kind === 'flag' && groups.length !== 2) return out;

    const n = caps[0].snap.length, G = groups.length;
    const snaps = caps.map((c) => c.snap), gidx = caps.map((c) => groups.indexOf(c.group));
    const rep = groups.map((g) => snaps[caps.findIndex((c) => c.group === g)]);
    const R0 = rep[0], R1 = rep[1], C = snaps.length;
    const found = [];

    for (let a = 0; a < n; a++) {
      const v0 = R0[a], v1 = R1[a];
      if (v0 === v1) continue;                                   // first two options must differ
      if (kind === 'flag' && (v0 !== 0 || v1 === 0)) continue;   // off = 0, on ≠ 0
      if (unstable && unstable[a]) continue;
      let ok = true;
      for (let i = 0; i < C; i++) if (snaps[i][a] !== rep[gidx[i]][a]) { ok = false; break; }   // same option -> same value
      if (!ok) continue;
      const vals = new Array(G);
      for (let k = 0; k < G; k++) vals[k] = rep[k][a];
      for (let i = 0; i < G && ok; i++) for (let j = i + 1; j < G; j++) if (vals[i] === vals[j]) { ok = false; break; }   // different options -> different values
      if (!ok) continue;
      out.total++;
      if (found.length >= limit) { out.truncated = true; continue; }
      found.push({ off: a, vals, score: score(vals, kind) });
    }

    // Copies: other bytes with the very same value pattern (mirrors / per-slot structs).
    const patterns = new Map();
    for (const c of found) { const k = c.vals.join(','); patterns.set(k, (patterns.get(k) || 0) + 1); }
    for (const c of found) c.copies = patterns.get(c.vals.join(',')) - 1;
    found.sort((x, y) => y.score - x.score || x.copies - y.copies || x.off - y.off);
    out.candidates = found;
    return out;
  }

  const api = { analyze, score };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---------------------------------------------------------------------------
  // Browser session
  // ---------------------------------------------------------------------------
  const ScudAP = root.ScudAP;
  if (!ScudAP || !ScudAP.mem) return;
  const D = ScudAP.data || root.ScudAPData;
  const mem = ScudAP.mem;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ORD = Array.from({ length: 40 }, (_, i) => {
    const n = i + 1;
    const suffix = n >= 11 && n <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
    return n + suffix;
  });

  const TARGETS = {
    course: {
      label: 'Course cursor', field: 'courseCursor', map: 'courseValues', kind: 'values', min: 3, options: D.COURSES,
      hint: 'Course selection screen. Highlight an option, pick the same name below and press Capture. Do at least 3 different courses (a repeat of one helps).',
    },
    car: {
      label: 'Car cursor', field: 'carCursor', map: 'carValues', kind: 'values', min: 3, options: D.GT_CARS.concat(D.HIDDEN_VEHICLES),
      hint: 'Car selection screen. Highlight each car and capture it. At least 3 cars.',
    },
    carVariant: {
      label: 'Car variant (secret vehicles)', field: 'carVariant', kind: 'values', min: 2,
      options: ['Normal cars (Start not held)', 'Secret vehicle (Start held)'],
      hint: 'Only needed if the secret vehicles reuse the cursor values of the GT cars (see Car cursor). Capture a normal car, then a secret one, twice each. Careful: once mapped, the car lock is disabled (the cursor alone no longer identifies the car).',
    },
    transmission: {
      label: 'Transmission cursor', field: 'transmissionCursor', map: 'transmissionValues', kind: 'values', min: 2, options: D.TRANSMISSIONS,
      hint: 'Transmission screen: capture Automatic and Manual (twice each is better).',
    },
    inRace: {
      label: 'In race (flag)', field: 'inRace', kind: 'flag', min: 2, options: ['Not racing (any menu)', 'Racing (countdown over)'],
      hint: 'Capture "Not racing" on a menu, then "Racing" with the car moving. Capture each state 2 or 3 times at different moments.',
    },
    finished: {
      label: 'Race finished (flag)', field: 'finishedFlag', kind: 'flag', min: 2, options: ['Racing (before the line)', 'Finished (crossed the final line)'],
      hint: 'Capture "Racing" on the last lap, then "Finished" right after crossing the line (before the results disappear).',
    },
    position: {
      label: 'Finish position', field: 'finishPosition', kind: 'values', min: 2, options: ORD, positionBase: true,
      hint: 'On the results screen, capture the position you got. Needs races with 2 different positions (e.g. 1st and 2nd).',
    },
    currentPosition: {
      label: 'Live race position', field: 'currentPosition', map: 'positionValues', kind: 'values', min: 3, options: ORD,
      hint: 'During a race, capture the HUD position at 3 or more distinct places and repeat one. Used to estimate every gained place, including passing back a CPU that passed you.',
    },
    overtakeCounter: {
      label: 'Native overtake counter', field: 'overtakeCounter', map: 'overtakeValues', kind: 'values', min: 3,
      options: Array.from({ length: 16 }, (_, n) => `Overtakes ${n}`),
      hint: 'Preferred source for counting each pass. Capture the game counter at known totals (0, 1, 2...) and repeat a total. If the game has no such counter, map Live race position as a fallback.',
    },
    currentLap: {
      label: 'Lap counter', field: 'currentLap', map: 'lapValues', kind: 'values', min: 3,
      options: ['Lap 1', 'Lap 2', 'Lap 3', 'Lap 4', 'Lap 5', 'Lap 6'],
      hint: 'Capture the lap number displayed on the HUD, not laps remaining. Capture at least 3 different lap values and repeat one.',
    },
  };

  // Keep a bounded working set. Snapshots are compressed and stored in IndexedDB
  // after every capture, so switching tabs/reloading the app does not erase work.
  const MAX_CAPTURES = 12;
  const DB_NAME = 'scudap-memory-finder';
  const DB_VERSION = 1;
  const STORE = 'sessions';
  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!root.indexedDB) return reject(new Error('Persistent storage (IndexedDB) is unavailable.'));
      const req = root.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Could not open finder storage.'));
    });
    return dbPromise;
  }

  async function dbGet(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error || new Error('Could not read saved captures.'));
    });
  }

  async function dbPut(record) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(record);
      tx.oncomplete = resolve;
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('Could not persist captures.'));
    });
  }

  async function dbDelete(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = resolve;
      tx.onerror = tx.onabort = () => reject(tx.error || new Error('Could not delete saved captures.'));
    });
  }

  async function pack(bytes) {
    if (typeof root.CompressionStream !== 'function') return { codec: 'raw', data: bytes.slice().buffer };
    const stream = new Blob([bytes]).stream().pipeThrough(new root.CompressionStream('deflate'));
    return { codec: 'deflate', data: await new Response(stream).arrayBuffer() };
  }

  async function unpack(item) {
    if (!item || !item.data) throw new Error('A saved memory capture is incomplete.');
    if (item.codec === 'raw') return new Uint8Array(item.data);
    if (item.codec !== 'deflate' || typeof root.DecompressionStream !== 'function') {
      throw new Error('This capture uses a compression format unavailable in this build.');
    }
    const stream = new Blob([item.data]).stream().pipeThrough(new root.DecompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function storageId(key) {
    const ref = (ScudAP.game && ScudAP.game.addresses && ScudAP.game.addresses.gameRef) || 'unknown-build';
    return ref + ':' + key;
  }
  const SETTLE_MS = 250;       // after the click: lets a just-moved cursor finish its move
  const IDLE_MS = 350;         // between the two readings used to drop bytes that move by themselves

  let session = null;

  async function persist() {
    if (!session) return;
    const id = storageId(session.key);
    const captures = [];
    for (const cap of session.caps) {
      const packed = cap.packed || await pack(cap.snap);
      cap.packed = packed;
      captures.push({ group: cap.group, packed });
    }
    const unstable = session.unstable ? await pack(session.unstable) : null;
    await dbPut({ id, key: session.key, version: 1, updatedAt: Date.now(), captures, unstable });
    session.persistedAt = Date.now();
  }

  async function begin(key) {
    const target = TARGETS[key];
    if (!target) throw new Error(`unknown target: ${key}`);
    session = { key, target, caps: [], unstable: null, last: null, busy: false, loading: true };
    try {
      const saved = await dbGet(storageId(key));
      if (saved && saved.version === 1 && Array.isArray(saved.captures)) {
        for (const item of saved.captures.slice(-MAX_CAPTURES)) {
          const snap = await unpack(item.packed);
          if (session.caps.length && snap.length !== session.caps[0].snap.length) continue;
          session.caps.push({ group: item.group, snap, packed: item.packed });
        }
        if (saved.unstable) session.unstable = await unpack(saved.unstable);
        if (session.caps.length) run();
      }
      session.loading = false;
      return session;
    } catch (error) {
      session.loading = false;
      throw error;
    }
  }

  function counts() {
    const c = {};
    if (session) for (const cap of session.caps) c[cap.group] = (c[cap.group] || 0) + 1;
    return c;
  }

  function run() {
    const t = session.target;
    session.last = analyze(session.caps, session.unstable, { kind: t.kind, minGroups: t.min });
    return session.last;
  }

  /** Takes a snapshot, waits, takes another (to drop bytes that move by themselves), then analyzes. */
  async function capture(optionIndex) {
    if (!session) throw new Error('choose what to find first');
    if (!mem.ready()) throw new Error(mem.info().ready ? 'arcade RAM pointer not reported yet: start a session (ENTER ARCADE)' : 'engine memory not available: load the ROM and start a session');
    if (session.busy) throw new Error('a capture is already running');
    if (session.caps.length >= MAX_CAPTURES) throw new Error(`at most ${MAX_CAPTURES} captures: use Clear saved`);
    session.busy = true;
    try {
      await sleep(SETTLE_MS);
      const s1 = mem.snapshotRam();
      await sleep(IDLE_MS);
      const s2 = mem.snapshotRam();
      if (!session.unstable || session.unstable.length !== s1.length) session.unstable = new Uint8Array(s1.length);
      const u = session.unstable;
      for (let i = 0; i < s1.length; i++) if (s1[i] !== s2[i]) u[i] = 1;
      session.caps.push({ group: optionIndex, snap: s1, packed: null });
      const result = run();
      try { await persist(); }
      catch (error) {
        session.caps.pop();
        run();
        throw new Error(`Capture was not saved, so it was rolled back: ${error.message}`);
      }
      return result;
    } finally { session.busy = false; }
  }

  async function undo() {
    if (!session || !session.caps.length) return null;
    session.caps.pop();
    const result = session.caps.length ? run() : (session.last = null);
    await persist();
    return result;
  }

  async function reset() {
    if (!session) return;
    const key = session.key;
    await dbDelete(storageId(key));
    session = { key, target: TARGETS[key], caps: [], unstable: null, last: null, busy: false, loading: false };
    return session;
  }

  /** Value of each captured option for a candidate, as { optionName: value }. */
  function valuesOf(cand) {
    const t = session.target, o = {};
    session.last.groups.forEach((g, k) => { o[t.options[g]] = cand.vals[k]; });
    return o;
  }

  /** Writes the field (and its value map) into game.addresses. The caller saves. */
  function use(cand, game) {
    const t = session.target, a = game.addresses, notes = [];
    a.fields[t.field] = { base: 'ram', offset: cand.off, type: 'u8' };
    const byName = valuesOf(cand);
    if (t.map) {
      a[t.map] = {};
      for (const [name, v] of Object.entries(byName)) a[t.map][String(v)] = name;
      if (t.map === 'carValues' && a.fields.carVariant) notes.push('carVariant is mapped: car values are keyed "value:variant", so check Map values.');
    }
    if (t.positionBase) {
      if (byName['1st'] !== undefined) a.positionBase = byName['1st'];
      else notes.push('Capture "1st" too so the position base can be set.');
    }
    return notes;
  }

  /**
   * Writes the value of one captured option into a candidate and checks, a few frames later,
   * whether the game kept it. A byte the game puts back is a copy it recomputes from the real
   * cursor (useless for locking). A byte that stays may be the real one: the screen decides.
   */
  async function testWrite(cand, k) {
    const n = session.last.groups.length;
    // Write a value different from the current one: writing what is already there proves nothing.
    const current = mem.read('ram', cand.off, 'u8');
    let i = k % n;
    for (let t = 0; t < n && cand.vals[i] === current; t++) i = (i + 1) % n;
    const value = cand.vals[i], option = session.target.options[session.last.groups[i]];
    mem.write('ram', cand.off, 'u8', value);
    await sleep(250);
    const after = mem.read('ram', cand.off, 'u8');
    cand.tested = after === value ? 'kept' : 'reverted';
    return { option, value, after, kept: after === value };
  }

  ScudAP.finder = {
    TARGETS, begin, capture, undo, reset, use, testWrite, valuesOf, counts,
    get session() { return session; },
    reset,
  };
})(typeof self !== 'undefined' ? self : this);

/*
 * ap-game.js — Client-side Scud Race Plus rules.
 *
 *  - Knows what is unlocked (received items + slot_data).
 *  - Turns "race finished" into checks (LocationChecks).
 *  - Detects the goal and sends StatusUpdate (CLIENT_GOAL).
 *  - Spends Scud Coins on hints (where is my next progression item?).
 *  - REVERSE: in this web version Reverse is an engine option of the whole
 *    session (DAYTO_REVERSE, "Course direction" in the page's menus; Super
 *    Beginner always runs forward). The client reads it from the engine start
 *    message, disables it in the menus while it is locked and forces it off at
 *    start if needed (ScudAP.onEngineStart).
 *  - MEMORY MODE: reads the addresses in addresses.json (relative to the
 *    arcade RAM, ap-mem.js) to
 *      * lock the selection cursors (a locked course/car/transmission is skipped);
 *      * automatically detect race start/finish and the final position.
 *  - Race results are automatic. Only a settled finish advances the finish count.
 */
(function () {
  'use strict';

  const D = window.ScudAPData;
  const ScudAP = window.ScudAP;
  const client = ScudAP.client;
  const mem = ScudAP.mem;
  const LS = window.localStorage;

  const FIELD_NAMES = ['courseCursor', 'carCursor', 'carVariant', 'transmissionCursor', 'selecting', 'inRace', 'finishedFlag', 'finishPosition', 'currentPosition', 'overtakeCounter', 'currentLap'];
  const POLL_MS = 100;
  const PHASE = 0x104004;
  const TIMER = 0x104012; // Remaining fields, big-endian. 0xffff follows expiration.

  const game = {
    addresses: null,
    addressesSource: 'none',
    held: new Set(),            // names of received items (this game)
    live: {},                   // last values read for each field
    race: null,                 // current race context (memory mode)
    lastGuardsJson: '',
    guardHits: 0,
    memoryError: null,
  };
  ScudAP.game = game;

  // ---------------------------------------------------------------------------
  // Notification helpers (the UI replaces them with proper toasts)
  // ---------------------------------------------------------------------------
  const notify = (text, kind = 'info') => (ScudAP.ui ? ScudAP.ui.toast(text, kind) : console.log('[ScudAP]', text));
  const log = (text) => (ScudAP.ui ? ScudAP.ui.log(text) : console.log('[ScudAP]', text));

  // ---------------------------------------------------------------------------
  // Memory addresses
  // ---------------------------------------------------------------------------
  async function fetchJson(url) {
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.json();
  }

  /** A mapped field must be {base: 'ram'|'heap', offset, type}; anything else is dropped. */
  function cleanField(f) {
    if (!f || typeof f !== 'object' || Array.isArray(f)) return null;
    const offset = Number(f.offset);
    if (!['ram', 'heap'].includes(f.base) || !Number.isSafeInteger(offset) || offset < 0
        || !mem.TYPE_SIZE[f.type]) return null;
    if (f.activeValues !== undefined && (!Array.isArray(f.activeValues)
        || !f.activeValues.every(Number.isFinite))) return null;
    if (f.base === 'ram' && offset + mem.TYPE_SIZE[f.type] > 8 * 1024 * 1024) return null;
    const result = { base: f.base, offset, type: f.type };
    if (Array.isArray(f.activeValues)) result.activeValues = f.activeValues.filter(Number.isFinite);
    return result;
  }

  function cleanValueMap(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([key,label]) =>
      typeof key === 'string' && key.length > 0 && typeof label === 'string' && label.length > 0));
  }

  function normalizeAddresses(a) {
    const out = { ...a };
    const fields = (a && a.fields) || {};
    out.fields = Object.fromEntries(FIELD_NAMES.map((n) => [n, cleanField(fields[n])]));
    // v0.4 files described fields by worker; those addresses never worked once the
    // engine ran (see ap-inject.js), so they are dropped with a note.
    const legacy = Object.values(fields).filter((f) => f && f.worker).length;
    if (legacy) log(`addresses.json: ${legacy} field(s) from the old worker format were dropped; map them again.`);
    out.courseValues = cleanValueMap(a && a.courseValues);
    out.carValues = cleanValueMap(a && a.carValues);
    out.transmissionValues = cleanValueMap(a && a.transmissionValues);
    out.positionValues = cleanValueMap(a && a.positionValues);
    out.overtakeValues = cleanValueMap(a && a.overtakeValues);
    out.lapValues = cleanValueMap(a && a.lapValues);
    const invalid = Object.entries(fields).filter(([name,value]) => value && FIELD_NAMES.includes(name) && !out.fields[name]).length;
    if (invalid) log(`addresses.json: ignored ${invalid} invalid memory field(s).`);
    out.positionBase = Number.isFinite(Number(a && a.positionBase)) ? Number(a.positionBase) : 1;
    return out;
  }

  // The desktop host stores custom maps in its user-data folder. Static/mobile
  // builds have no writable HTTP route, so keep the same per-installation map
  // in origin-scoped localStorage instead.
  const LOCAL_ADDRESSES_KEY = 'scudap.user.addresses.v1';
  function readLocalAddresses() {
    try {
      const raw = localStorage.getItem(LOCAL_ADDRESSES_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }
  function writeLocalAddresses(value) {
    localStorage.setItem(LOCAL_ADDRESSES_KEY, JSON.stringify(value, null, 2));
  }

  // Old finder saves can shadow the entire bundled map, including the phase predicates.
  game.loadAddresses = async function () {
    const [bundled, hostedUser] = await Promise.all([
      fetchJson('/ap/addresses.json'),
      fetchJson('/ap-user/addresses.json').catch(() => null),
    ]);
    const user = hostedUser || readLocalAddresses();
    const outdated = user && (Number(user.version) !== Number(bundled.version)
      || user.gameRef !== bundled.gameRef);
    game.addresses = normalizeAddresses(user && !outdated ? user : bundled);
    game.addressesSource = outdated ? 'package (older user map ignored)' : user ? 'user (this device)' : 'package default';
    if (outdated) log('Using the bundled RAM map. Your old addresses.json was left unchanged.');
    return game.addresses;
  };
  game.normalizeAddresses = normalizeAddresses;

  game.saveAddresses = async function () {
    const serialized = JSON.stringify(game.addresses, null, 2);
    try {
      const r = await fetch('/ap-user/addresses.json', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-ScudAP': '1' },
        body: serialized,
      });
      if (!r.ok) throw new Error(await r.text());
      game.addressesSource = 'user (desktop data folder)';
      return;
    } catch (error) {
      // A missing /ap-user route is expected in the self-contained Android APK.
      try {
        writeLocalAddresses(game.addresses);
        game.addressesSource = 'user (this device)';
      } catch (storageError) {
        throw new Error(`Could not save addresses.json: ${storageError.message || error.message}`);
      }
    }
  };

  const field = (name) => game.addresses && game.addresses.fields[name];

  /** Which memory-mode features are available with the mapped fields. */
  game.capabilities = function () {
    const a = game.addresses;
    if (!a || !mem.ready()) return { lockCourses: false, lockCars: false, lockTransmission: false, autoRace: false };
    const needTrans = transmissionNeeded();
    return {
      lockCourses: !!field('courseCursor') && Object.keys(a.courseValues).length > 0,
      lockCars: !!field('carCursor') && Object.keys(a.carValues).length > 0,
      lockTransmission: needTrans && !!field('transmissionCursor') && Object.keys(a.transmissionValues).length > 0,
      // Auto detection needs course, car and (only if relevant) transmission to validate a race.
      autoRace: !!field('inRace') && !!field('finishedFlag') && !!field('finishPosition')
        && !!field('courseCursor') && !!field('carCursor') && (!needTrans || !!field('transmissionCursor')),
    };
  };

  /** Reads all mapped fields straight from shared memory. */
  function readFields() {
    const out = {};
    // Both flags share one phase byte. Sample it once across a finish transition.
    const samples = new Map();
    for (const name of FIELD_NAMES) {
      const f = field(name);
      if (!f) continue;
      const key = `${f.base}:${f.offset}:${f.type}`;
      if (!samples.has(key)) samples.set(key, mem.read(f.base, f.offset, f.type));
      const raw = samples.get(key);
      out[name] = f.activeValues ? Number(f.activeValues.includes(raw)) : raw;
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // What is unlocked
  // ---------------------------------------------------------------------------
  const sd = () => client.slotData || {};
  // Seeds before 0.3.0 have no flag: transmission was always randomized there.
  const transmissionRandomized = () => sd().transmission_randomized !== false;
  // The Final Boss goal needs to know the transmission even when it is not randomized.
  const transmissionNeeded = () => transmissionRandomized() || sd().goal === 'final_boss';
  game.transmissionRandomized = transmissionRandomized;
  game.transmissionNeeded = transmissionNeeded;
  game.has = (itemName) => game.held.has(itemName);

  game.courseUnlocked = function (course, reverse) {
    if (!(sd().courses || D.COURSES).includes(course)) return false;
    if (!game.has(D.courseItem(course))) return false;
    if (!reverse) return true;
    if (!D.REVERSIBLE_COURSES.includes(course)) return false;
    switch (sd().reverse_mode) {
      case 'single_item': return game.has(D.REVERSE_SINGLE_ITEM);
      case 'per_course': return game.has(D.reverseItem(course));
      default: return false; // off: reverse mode is outside the randomizer => locked
    }
  };

  game.carUnlocked = function (car, course) {
    if (course && !D.carsAllowedOn(course).includes(car)) return false;
    if (D.HIDDEN_VEHICLES.includes(car)) {
      if (!sd().hidden_locked) return true;
      return game.has(D.carItem(car));
    }
    return game.has(D.carItem(car));
  };

  game.transmissionUnlocked = function (transmission) {
    if (!transmissionRandomized()) return true; // optional mode off: always available
    return D.TRANSMISSIONS.includes(transmission) && game.has(D.transmissionItem(transmission));
  };

  function refreshHeld() {
    game.held = new Set(client.items.map((it) => client.itemName(it.item)));
    // APWorld precollects these. Connected can precede ReceivedItems by several polls.
    const s = sd();
    if (s.starting_course) game.held.add(D.courseItem(s.starting_course));
    if (s.starting_car) game.held.add(D.carItem(s.starting_car));
    if (s.starting_transmission) game.held.add(D.transmissionItem(s.starting_transmission));
  }

  // ---------------------------------------------------------------------------
  // Reverse = engine option of the session (DAYTO_REVERSE)
  // ---------------------------------------------------------------------------
  /** true/false once the engine started, null before (or outside the game page). */
  game.engineReverse = () => {
    const env = ScudAP.engine.env;
    return env ? env.DAYTO_REVERSE === '1' : null;
  };

  /** May the session run in Reverse at all? (any course may then be raced reversed) */
  game.reverseAllowed = function () {
    if (!client.isConnected || !client.slotData) return true; // not playing AP: do not interfere
    switch (sd().reverse_mode) {
      case 'single_item':
      case 'per_course': return D.REVERSIBLE_COURSES.some((c) => game.courseUnlocked(c, true));
      default: return false;
    }
  };

  // Called by ap-inject.js right before the engine boots: enforce the lock.
  ScudAP.onEngineStart = (env) => {
    if (env.DAYTO_REVERSE === '1' && !game.reverseAllowed()) {
      env.DAYTO_REVERSE = '0';
      notify('🔒 Reverse is locked — this session runs Forward.', 'warn');
      log('Engine start: DAYTO_REVERSE forced to 0 (Reverse not unlocked).');
    }
  };

  /** Disables "Reverse" in the page's own menus while it is locked. */
  function lockPageOptions() {
    const allowed = game.reverseAllowed();
    for (const id of ['singleReverse', 'roomReverse']) {
      const sel = document.getElementById(id);
      const opt = sel && sel.querySelector('option[value="1"]');
      if (!opt) continue;
      opt.disabled = !allowed;
      opt.textContent = allowed ? 'Reverse' : '🔒 Reverse (locked)';
      if (!allowed && sel.value === '1' && !sel.disabled) {
        sel.value = '0';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  }
  // ap-game.js can execute before the page's module script finishes building
  // the menu. Observe only until both selects exist, then release the observer.
  const reverseSelectsReady = () =>
    !!document.getElementById('singleReverse') && !!document.getElementById('roomReverse');
  if (reverseSelectsReady()) {
    lockPageOptions();
  } else if (document.documentElement) {
    const reverseMenuObserver = new MutationObserver(() => {
      if (!reverseSelectsReady()) return;
      lockPageOptions();
      reverseMenuObserver.disconnect();
    });
    reverseMenuObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  // ---------------------------------------------------------------------------
  // Finished race -> checks
  // ---------------------------------------------------------------------------
  game.finishChecks = function (variant, car, transmission, pos) {
    const names = [D.locFinish(variant)];
    const podiumPosition = Number(sd().podium_position) || 3;
    const thresholds = cumulative() ? [20, 15, 10, 5, 4, 3, 2] : [3];
    if (podiumPosition > 1 && !thresholds.includes(podiumPosition)) thresholds.push(podiumPosition);
    for (const rank of thresholds) {
      if (pos <= rank) names.push(D.locTop(variant, rank));
    }
    if (pos === 1) names.push(D.locFirst(variant));
    if (sd().car_checks === 'per_car') names.push(D.locCarAny(car));
    if (sd().car_checks === 'per_course_and_car') names.push(D.locCarCourse(variant, car));
    if (sd().transmission_checks && transmission) names.push(D.locTransmission(transmission));
    return names;
  };

  /**
   * @param {{variant: string, car: string, transmission?: string, position: number, source: string}} r
   * @returns {{sent: number, names: string[], error?: string}}
   */
  game.reportRace = function ({ variant, car, transmission, position, source }) {
    if (!client.isConnected) return fail('Connect to Archipelago before reporting races.');
    const { course, reverse } = D.parseVariant(variant);
    // The session's direction is known once the engine started: the variant must match it.
    const engineRev = game.engineReverse();
    if (engineRev !== null && course !== D.SUPER_BEGINNER && reverse !== engineRev) {
      return fail(`This session runs ${engineRev ? 'Reverse' : 'Forward'} — "${variant}" does not match it.`);
    }
    if (!game.courseUnlocked(course, reverse)) return fail(`🔒 ${variant} is locked — this race does not count.`);
    if (!game.carUnlocked(car, course)) return fail(`🔒 ${car} is locked (or cannot race on ${course}).`);
    if (transmissionRandomized() && !game.transmissionUnlocked(transmission)) return fail(`🔒 ${transmission || '?'} transmission is locked.`);
    const pos = Math.floor(Number(position));
    if (!(pos >= 1 && pos <= 40)) return fail(`Invalid position: ${position}`);

    // Persist each accepted result in Archipelago DataStorage so another PC
    // connected to the same seed/team/slot can recover the race history.
    const record = {
        variant, car, transmission: transmission || null, position: pos, source,
        laps: game.race && Number(game.race.completedLaps) || 0,
        overtakes: game.race && Number(game.race.overtakes) || 0,
        // Client-observed elapsed duration, not the arcade's official lap/race clock.
        durationMs: game.race && game.race.startedAt ? Math.max(0, Date.now() - game.race.startedAt) : null,
    };
    if (source === 'auto' && game.addresses?.version === 3 && ScudAP.timing && mem.ready()) {
      try {
        const clock = ScudAP.timing.readClock((off, type) => mem.read('ram', off, type));
        if (clock) Object.assign(record, clock);
      } catch (error) { log('Timing unavailable: ' + error.message); }
    }
    const previous = client.getSharedProgress?.().records?.filter(r =>
      r.variant === variant && r.car === car && r.transmission === record.transmission) || [];
    const best = previous.reduce((value, r) => Math.min(value, r.position), Infinity);
    const bestTime = record.raceTicks ? ScudAP.timing.best(previous).get(ScudAP.timing.key(record)) : null;
    client.recordRace?.(record);

    const names = game.finishChecks(variant, car, transmission, pos);
    // Only send locations that exist in this slot and are still unchecked.
    const ids = names.map((n) => client.locationId(n)).filter((id) => id !== undefined && client.missing.has(id));
    const sent = client.sendChecks(ids);
    const msg = `🏁 ${variant} · ${car} · ${transmission || 'any transmission'} · P${pos} (${source}) — ${sent} new check(s)`;
    log(msg);
    notify(msg, sent ? 'success' : 'info');
    if (source === 'auto') sendRaceMilestone('races', 0, 1);
    checkFinalBoss(variant, transmission, pos);
    game.checkGoal();
    if (source === 'auto') client.emit?.('raceResult', {
      record, best, bestTime, ids: [...(game.race?.queuedChecks || [])],
    });
    return { sent, names };

    function fail(error) { notify(error, 'warn'); log(error); return { sent: 0, names: [], error }; }
  };

  // ---------------------------------------------------------------------------
  // Goals
  // ---------------------------------------------------------------------------
  const isChecked = (name) => client.checked.has(client.locationId(name));
  const won = (v) => isChecked(D.locFirst(v));
  const podium = (v) => {
    const position = Math.min(5, Math.max(1, Number(sd().podium_position) || 3));
    if (position === 1) return won(v);
    return isChecked(position === 3 ? D.locTop3(v) : D.locTop(v, position));
  };

  game.trophyCount = () => client.items.filter((it) => client.itemName(it.item) === D.TROPHY_PIECE).length;

  /** Wins on variants other than the Final Boss race. */
  function finalBossWins() {
    const fb = sd().final_boss || {};
    return (sd().variants || []).filter((v) => v !== fb.variant && won(v)).length;
  }

  /** Called after every reported race: marks the Final Boss as beaten when valid. */
  function checkFinalBoss(variant, transmission, pos) {
    const s = sd();
    const fb = s.final_boss;
    if (s.goal !== 'final_boss' || !fb || variant !== fb.variant || pos !== 1) return;
    if (transmission !== fb.transmission) {
      notify(`🏁 You won ${variant}, but the Final Race only counts with the ${fb.transmission} transmission.`, 'warn');
      return;
    }
    const wins = finalBossWins();
    if (wins < fb.wins_required) {
      notify(`🏁 Final Race won too early: win ${fb.wins_required - wins} more other course(s) first.`, 'warn');
      return;
    }
    LS.setItem(client.saveKey('finalBossBeaten'), '1');
    log('Final Race beaten.');
  }

  /** Progress toward the current goal: {done, text, detail?}. */
  game.goalProgress = function () {
    const s = sd();
    const variants = s.variants || [];
    switch (s.goal) {
      case 'win_count': {
        const count = variants.filter(won).length;
        return { done: count >= (s.wins_required || 1), text: `${Math.min(count, s.wins_required)}/${s.wins_required} wins` };
      }
      case 'trophy_hunt': {
        const have = game.trophyCount();
        const need = s.trophy_pieces_required || 1;
        return { done: have >= need, text: `${have}/${need} Trophy Pieces (${s.trophy_pieces_total} in the seed)` };
      }
      case 'grand_slam': {
        const count = variants.filter(won).length;
        return { done: variants.length > 0 && count >= variants.length, text: `${count}/${variants.length} variants won` };
      }
      case 'podium': {
        const count = variants.filter(podium).length;
        const position = Math.min(5, Math.max(1, Number(s.podium_position) || 3));
        return { done: count >= (s.podium_required || 1),
          text: `${Math.min(count, s.podium_required)}/${s.podium_required} podiums (Top ${position})` };
      }
      case 'final_boss': {
        const fb = s.final_boss || {};
        const wins = finalBossWins();
        const beaten = !!LS.getItem(client.saveKey('finalBossBeaten'));
        const ready = wins >= fb.wins_required;
        return {
          done: beaten,
          text: beaten ? 'Final Race beaten'
            : `${Math.min(wins, fb.wins_required)}/${fb.wins_required} wins — Final Race ${ready ? 'UNLOCKED' : 'locked'}`,
          detail: `Final Race: win ${fb.variant} with the ${fb.transmission} transmission`,
        };
      }
      case 'check_percentage': {
        const total = client.checked.size + client.missing.size;
        const need = Math.ceil(total * (s.check_percentage_required || 100) / 100);
        return { done: total > 0 && client.checked.size >= need,
          text: `${Math.min(client.checked.size, need)}/${need} checks (${s.check_percentage_required}% of ${total})` };
      }
      default: { // win_all_courses
        const courses = s.courses || [];
        const count = courses.filter(won).length;
        return { done: courses.length > 0 && count >= courses.length, text: `${count}/${courses.length} courses won` };
      }
    }
  };

  /** Sends CLIENT_GOAL once per seed/slot when the goal is reached. */
  game.checkGoal = function () {
    if (!client.isConnected || !client.slotData) return;
    const { done } = game.goalProgress();
    const key = client.saveKey('goalSent');
    if (done && !LS.getItem(key)) {
      client.sendGoal();
      LS.setItem(key, '1');
      notify('🏆 GOAL COMPLETE! Congratulations, champion!', 'goal');
      log('Goal complete: StatusUpdate (CLIENT_GOAL) sent.');
    }
  };

  // ---------------------------------------------------------------------------
  // Scud Coins -> hints
  // ---------------------------------------------------------------------------
  // Scud Coins purchase official priority hints through the Archipelago server.
  // The server stores them for the tracker and sends standard Hint messages.
  const HINT_PRIORITY = ['Course: ', 'Car: ', 'Transmission: ', 'Reverse', 'Hidden Vehicle: '];

  function hintPriority(itemName) {
    const s = sd();
    if (s.goal === 'trophy_hunt' && itemName === D.TROPHY_PIECE) return -2;
    if (s.goal === 'podium' && itemName === D.PODIUM_ITEM) return -2;
    if (s.goal === 'final_boss' && s.final_boss
        && itemName === D.transmissionItem(s.final_boss.transmission)) return -2;
    // Courses required by the goal come first.
    if (itemName.startsWith('Course: ') && (s.courses || []).includes(itemName.slice(8))) return -1;
    const i = HINT_PRIORITY.findIndex((p) => itemName.startsWith(p));
    return i < 0 ? HINT_PRIORITY.length : i;
  }

  const loadJson = (key, def) => { try { return JSON.parse(LS.getItem(key)) ?? def; } catch (_) { return def; } };

  /** Server-confirmed global hints registered for this seed and slot. */
  game.coinHints = () => {
    const local = loadJson(client.saveKey('coinHints'), []);
    const shared = Object.entries(client.sharedProgress || {})
      .filter(([key, value]) => key.startsWith('_coin_hints_') && Array.isArray(value))
      .flatMap(([, value]) => value);
    const unique = new Map();
    for (const hint of [...shared, ...local]) {
      if (!hint) continue;
      unique.set(String(hint.player) + ':' + String(hint.location), hint);
    }
    return Array.from(unique.values());
  };

  game.coinStatus = function () {
    const owned = client.items.filter((it) => client.itemName(it.item) === 'Scud Coin').length;
    const perHint = Math.max(1, Number(sd().coins_per_hint) || 1);
    const spent = game.coinHints().length * perHint;
    const left = Math.max(0, owned - spent);
    return { owned, spent, perHint, left, available: Math.floor(left / perHint), progress: left % perHint };
  };

  function openHintTargets() {
    const hinted = new Set(game.coinHints().map((h) => `${h.player}:${h.location}`));
    const serverHinted = new Set((client.serverHints || []).filter(hint => {
      const receiver = hint.receiving_player ?? hint.receivingPlayer ?? hint[0];
      return receiver === undefined || Number(receiver) === Number(client.slot);
    }).map(hint => Number(hint.location ?? hint[2])).filter(Number.isSafeInteger));
    return (sd().hint_targets || []).filter((t) => !game.has(t.item)
      && !hinted.has(`${t.player}:${t.location}`)
      && !serverHinted.has(Number(t.location)));
  }
  game.hintsRemaining = () => openHintTargets().length;

  /**
   * Spends one Scud Coin balance unit to create a persistent server-side
   * Archipelago hint. The server broadcasts the real Hint message to clients
   * and exposes it to the multiworld tracker.
   */
  game.useCoinHint = function () {
    if (!client.isConnected) return { ok: false, error: 'Connect to Archipelago first.' };
    const st = game.coinStatus();
    if (st.available < 1) return { ok: false, error: `Not enough Scud Coins (${st.left}/${st.perHint}).` };
    const t = openHintTargets().sort((a, b) => hintPriority(a.item) - hintPriority(b.item))[0];
    if (!t) return { ok: false, error: 'Nothing left to hint — all your items are found or hinted.' };
    if (typeof client.createServerHint !== 'function' || !client.createServerHint(t.location, t.player)) {
      return { ok: false, error: 'Could not create the Archipelago hint.' };
    }
    const record = { ...t, text: `${t.item} · ${client.locationName(t.location, client.gameOfPlayer(t.player))}` };
    const list = game.coinHints();
    list.push(record);
    LS.setItem(client.saveKey('coinHints'), JSON.stringify(list));
    if (typeof client.addCoinHint === 'function') client.addCoinHint(record);
    notify('Archipelago hint created and shared with the multiworld.', 'success');
    log('Scud Coin spent: a priority hint was created on the Archipelago server.');
    if (ScudAP.ui) ScudAP.ui.refresh();
    return { ok: true, text: record.text };
  };

  // ---------------------------------------------------------------------------
  // Memory mode: guards + automatic race detection
  // ---------------------------------------------------------------------------
  /** Maps the course cursor to {course, reverse}; reverse comes from the session. */
  function resolveCourse(v) {
    if (v.courseCursor === undefined || v.courseCursor === null) return null;
    const name = game.addresses.courseValues[String(v.courseCursor)];
    if (!name) return null;
    const parsed = D.parseVariant(name);
    if (game.engineReverse() === true && parsed.course !== D.SUPER_BEGINNER) parsed.reverse = true;
    return parsed;
  }

  /** Maps the car cursor (+ optional variant flag) to a car name. */
  function resolveCar(v) {
    const a = game.addresses;
    if (v.carCursor === undefined || v.carCursor === null) return null;
    const key = field('carVariant') ? `${v.carCursor}:${v.carVariant}` : String(v.carCursor);
    return a.carValues[key] || a.carValues[String(v.carCursor)] || null;
  }

  /** Maps the transmission cursor to "Automatic" / "Manual". */
  function resolveTransmission(v) {
    if (v.transmissionCursor === undefined || v.transmissionCursor === null) return null;
    return game.addresses.transmissionValues[String(v.transmissionCursor)] || null;
  }

  const screens = {
    course: [4, 0, 2, 1, 3],
    car: [4, 6, 5, 7],
    transmission: [0, 1],
  };

  function menuScreen(ram, base) {
    if (ram[base + 0x104004] !== 17) return null;
    const stage = ram[base + 0x180337];
    if (stage <= 2) return 'course';
    if (stage <= 4) return 'car';
    if (stage <= 7) return 'transmission';
    return null;
  }

  // The host calls this after sampling all controllers and before releasing
  // the next field. Only change steering and gas in the input record. The
  // game owns every cursor, confirmation, highlight and transition.
  let pulse = 0, direction = 0;
  function filterSelection(heap, ptr, base, allowed) {
    const key = menuScreen(heap, base);
    if (!key) { pulse = direction = 0; return; }
    const order = screens[key];
    const current = heap[base + (key === 'course' ? 0x1804db : key === 'car' ? 0x104f47 : 0x104f46)];
    const choices = allowed[key];
    const index = order.indexOf(current);
    let left = false, right = false;
    for (let i = 0; i < order.length; i++) {
      if (i === index || !choices.has(order[i])) continue;
      if (i < index) left = true;
      else { right = true; break; }
    }
    const steer = heap[ptr + 4];
    if (steer < 96 || steer > 160) direction = Math.sign(steer - 128);
    if (!choices.has(current)) {
      heap[ptr + 5] = 0;
      if (index >= 0 && (left || right)) {
        // The cabinet needs a return to center before a new steering edge.
        const goLeft = left && (!right || direction < 0);
        heap[ptr + 4] = pulse++ % 16 < 6 ? 128 : (goLeft ? 1 : 255);
      }
    } else {
      pulse = 0;
      if ((!left && steer < 128) || (!right && steer > 128)) heap[ptr + 4] = 128;
    }
  }

  let permissions = null;
  game.filterInput = function (heap, ptr) {
    const { ram, env } = ScudAP.engine;
    if (permissions && ram && !env?.DAYTO_CENTRAL_NODES && client.isConnected) {
      filterSelection(heap, ptr, ram, permissions);
    }
  };

  function syncSelectionLocks(v) {
    const a = game.addresses;
    const active = client.isConnected && a?.version === 3 && !ScudAP.engine.env?.DAYTO_CENTRAL_NODES;
    if (!active) {
      permissions = null;
      ScudAP.ui?.showSelection?.(null);
      return false;
    }
    const reverse = game.engineReverse() === true;
    // refreshHeld replaces the set on connection and item delivery. The finder
    // replaces value maps when remapping a cursor. No need to rebuild all three
    // sets at 10 Hz for the entire race.
    if (!permissions || permissions.held !== game.held || permissions.reverse !== reverse ||
        permissions.values.course !== a.courseValues || permissions.values.car !== a.carValues ||
        permissions.values.transmission !== a.transmissionValues) {
      const values = { course: a.courseValues, car: a.carValues, transmission: a.transmissionValues };
      function choices(key, allowed) {
        return new Set(Object.entries(values[key]).filter(([, name]) => allowed(name)).map(([id]) => Number(id)));
      }
      permissions = {
        held: game.held, reverse, values,
        course: choices('course', name => game.courseUnlocked(name, reverse && name !== D.SUPER_BEGINNER)),
        car: choices('car', name => game.carUnlocked(name, D.SUPER_BEGINNER)),
        transmission: choices('transmission', name => game.transmissionUnlocked(name)),
      };
    }
    let menu = null;
    if (v?.selecting && mem.ready()) {
      const { values } = permissions;
      const { memory, ram } = ScudAP.engine;
      const key = menuScreen(new Uint8Array(memory.buffer), ram);
      if (key) {
        const course = mem.read('ram', 0x1804db, 'u8');
        const current = { course, car: v.carCursor, transmission: v.transmissionCursor }[key];
        const locked = Object.entries(values[key])
          .filter(([id]) => !permissions[key].has(Number(id)))
          .map(([, name]) => name)
          .filter(name => key !== 'car' || D.carsAllowedOn(a.courseValues[course]).includes(name));
        const cards = screens[key].map(id => permissions[key].has(id) ? null : values[key][id]);
        menu = { key, current: values[key][current], locked, cards };
      }
    }
    ScudAP.ui?.showSelection?.(menu);
    return true;
  }

  const guardOf = (key, f, allowed) => ({ key, base: f.base, off: f.offset, type: f.type, allowed });

  /** Computes the guard list (allowed cursor values) for the current state. */
  function buildGuards(v) {
    const a = game.addresses;
    const caps = game.capabilities();
    const guards = [];
    if (!client.isConnected || client.inventoryReady === false || (field('selecting') && !v.selecting)) return guards;
    const rev = game.engineReverse() === true;

    if (caps.lockCourses) {
      const allowed = Object.entries(a.courseValues)
        .filter(([, name]) => { const p = D.parseVariant(name); return game.courseUnlocked(p.course, p.reverse || (rev && p.course !== D.SUPER_BEGINNER)); })
        .map(([val]) => Number(val));
      if (allowed.length) guards.push(guardOf('course', field('courseCursor'), allowed));
    }

    // Car: only when the cursor alone identifies the car (no carVariant).
    if (caps.lockCars && !field('carVariant')) {
      const course = resolveCourse(v);
      const allowed = Object.entries(a.carValues)
        .filter(([, car]) => game.carUnlocked(car, course ? course.course : null))
        .map(([val]) => Number(val));
      if (allowed.length) guards.push(guardOf('car', field('carCursor'), allowed));
    }

    if (caps.lockTransmission) {
      const allowed = Object.entries(a.transmissionValues)
        .filter(([, t]) => game.transmissionUnlocked(t))
        .map(([val]) => Number(val));
      if (allowed.length) guards.push(guardOf('transmission', field('transmissionCursor'), allowed));
    }
    return guards;
  }

  /** Sends guards to ap-mem.js (only when they changed, unless forced). */
  function pushGuards(guards, force) {
    if (game.race) guards = []; // lock nothing during a race (the cursor may mean something else there)
    const json = JSON.stringify(guards);
    if (!force && json === game.lastGuardsJson) return;
    game.lastGuardsJson = json;
    game.guardHits += mem.setGuards(guards).hits || 0;
  }

  // A finished race is reported once the position has been the same for this many
  // consecutive polls (100 ms each), or after SETTLE_MAX polls, or when the race screen
  // is left: the position field may be written a few frames after the finish flag.
  const SETTLE_STABLE = 3;
  const SETTLE_MAX = 20;

  function deathNotice(text) {
    notify('DeathLink · ' + text, 'death');
    log('DeathLink · ' + text);
  }

  client.on('death', ({ source, cause }) => {
    const name = source.slice(0, 64);
    let expired = false;
    if (!ScudAP.engine.env?.DAYTO_CENTRAL_NODES && mem.ready() && game.addresses?.version === 3
        && mem.read('ram', PHASE, 'u8') === 21) {
      if (!game.race) pollLoop();
      const race = game.race;
      const timer = mem.read('ram', TIMER, 'u16be');
      if (race && !race.finishedSeen && !race.linkedDeath && timer > 0 && timer < 0xffff
          && mem.read('ram', PHASE, 'u8') === 21) {
        if (sd().death_link_shields && client.consumePower?.('DeathLink Shield')) {
          deathNotice('Shield blocked a DeathLink from ' + name + '.');
          return;
        }
        race.linkedDeath = true;
        mem.write('ram', TIMER, 'u16be', 0);
        expired = true;
      }
    }
    deathNotice(expired ? name + ' died. Time up!' : name + ' died. No timer changed.');
    if (typeof cause === 'string' && cause) log(cause.slice(0, 250));
  });

  /** Race state machine: start -> finish -> (settle) -> report. */
  function onRaceTick(v) {
    const inRace = !!v.inRace;
    const finished = !!v.finishedFlag;

    // In the menus keep what the cursors say: that is the selection about to race. It is
    // read from the last menu poll because the menu variables may be reset as the race loads.
    if (!inRace && !game.race && (!field('selecting') || v.selecting)) {
      game.lastSelection = { course: resolveCourse(v), car: resolveCar(v), transmission: resolveTransmission(v) };
    }

    if (inRace && !game.race && !finished) {
      // Race start: remember what was selected and whether it is allowed.
      // In the pinned game the confirmed choices survive the rolling start.
      const sel = permissions && field('selecting') ? {} : game.lastSelection || {};
      const course = sel.course || resolveCourse(v);
      const car = sel.car || resolveCar(v);
      const transmission = sel.transmission || resolveTransmission(v);
      const variant = course ? D.variantName(course.course, course.reverse) : null;
      const reasons = [];
      if (!variant) reasons.push(`unknown course (${v.courseCursor})`);
      else if (!game.courseUnlocked(course.course, course.reverse)) reasons.push(`locked course: ${variant}`);
      if (!car) reasons.push(`unknown car (${v.carCursor})`);
      else if (course && !game.carUnlocked(car, course.course)) reasons.push(`car unavailable: ${car}`);
      if (!transmission && transmissionNeeded()) reasons.push(`unknown transmission (${v.transmissionCursor})`);
      else if (!game.transmissionUnlocked(transmission)) reasons.push(`locked transmission: ${transmission}`);
      // Wait for the first inventory instead of rejecting an already-unlocked selection forever.
      if (reasons.length && client.inventoryReady === false) return;
      const valid = reasons.length === 0;
      const blocked = reasons.join(', ');
      game.race = { variant, car, transmission, valid, blocked, finishedSeen: finished, pending: null,
        startedAt: Date.now(), lastPosition: null, lastOvertakeCounter: null, overtakes: 0,
        lastLap: null, completedLaps: 0,
      };
      client.emit?.('raceStarted', game.race);
      log(`Race start: ${variant || '?'} · ${car || '?'} · ${transmission || '?'} ${valid ? '' : '(does NOT count)'}`);
      if (!valid && client.isConnected) {
        log(`Checks blocked: ${blocked}`);
        notify(`Checks blocked: ${blocked}`, 'warn');
      }
    }

    // The last lap increments in the finish phase. Ignore values reset on time up.
    if (game.race && game.race.valid && !game.race.finishedSeen && (inRace || finished)) updateRaceProgress(v);

    if (game.race && finished && !game.race.finishedSeen) {
      game.race.finishedSeen = true;
      game.race.pending = { reads: [], polls: 0 };
    }
    if (game.race && game.race.pending) settleFinish(v, !inRace);

    if (!inRace && game.race) {
      // Only a real Time Up transition counts. Leaving the race, finishing
      // or receiving a DeathLink must never send a second death.
      if (client.deathLink && !game.race.finishedSeen && !game.race.linkedDeath
          && game.addresses.version === 3 && [26, 27].includes(mem.read('ram', PHASE, 'u8'))) {
        client.sendDeath();
        deathNotice('Time up! Sent to linked players.');
      }
      game.race = game.lastSelection = null;
    }
  }

  // Finder maps raw memory values to labels such as "Overtakes 2" and "Lap 3".
  function mappedOrdinal(map, raw) {
    if (raw === undefined || raw === null) return null;
    const label = map && map[String(raw)];
    if (label === undefined) return null;
    const match = String(label).match(/(\d+)/);
    return match ? Number(match[1]) : null;
  }

  // Older seeds supplied toggles only and counted milestones per race.
  const cumulative = () => Array.isArray(sd().overtake_milestones) && Array.isArray(sd().lap_milestones);
  const series = {
    overtakes: ['overtake_milestones', D.locOvertakes],
    laps: ['lap_milestones', D.locLaps],
    races: ['finish_race_milestones', D.locRaces],
  };
  const milestones = kind => sd()[series[kind][0]] || [];
  const progressKey = kind => client.saveKey(`progress.${client.team || 0}.${kind}`);
  const totals = { overtakes: 0, laps: 0, races: 0 };
  const localTotals = { overtakes: 0, laps: 0, races: 0 };

  function restoreTotals() {
    if (!cumulative()) return;
    for (const kind of Object.keys(series)) {
      const name = series[kind][1];
      const saved = Number(LS.getItem(progressKey(kind)));
      localTotals[kind] = Number.isSafeInteger(saved) ? Math.max(0, saved) : 0;
      if (client.updateSharedTotals) client.updateSharedTotals(kind, localTotals[kind]);
      const shared = client.getSharedProgress ? client.getSharedProgress().totals : {};
      const confirmed = milestones(kind).filter(n => isChecked(name(n)));
      totals[kind] = Math.max(Number(shared && shared[kind]) || 0, 0, ...confirmed);
      sendRaceMilestone(kind, 0, 0);
    }
  }

  function sendRaceMilestone(kind, count, delta) {
    if (delta > 0 && game.race?.valid) client.emit?.('drive', kind, delta);
    const passing = kind === 'overtakes';
    if (kind === 'races' && !milestones(kind).length) return;
    if (passing && sd().overtake_checks === false) return;
    if (kind === 'laps' && sd().lap_checks === false) return;
    const name = series[kind][1];
    let steps;
    if (cumulative()) {
      // Apply the bonus only to newly earned credit. Never multiply restored
      // totals, actual driving statistics, finish counts or server checks.
      const race = game.race;
      if (kind !== 'races' && delta > 0 && sd().double_rewards && race?.valid) {
        if (!race.doubleRewards && milestones(kind).some(n => n > totals[kind]) &&
            client.consumePower?.('Double Rewards')) {
          race.doubleRewards = true;
          notify('Double Rewards active for this race. Lap and pass credit ×2.', 'success');
        }
        if (race.doubleRewards) delta *= 2;
      }
      localTotals[kind] += delta;
      LS.setItem(progressKey(kind), String(localTotals[kind]));
      if (client.updateSharedTotals) client.updateSharedTotals(kind, localTotals[kind]);
      const shared = client.getSharedProgress ? client.getSharedProgress().totals : {};
      totals[kind] = Math.max(Number(shared && shared[kind]) || 0, totals[kind]);
      steps = milestones(kind).filter(n => n <= totals[kind]);
    } else {
      steps = Array.from({ length: Math.min(count, passing ? 7 : 5) }, (_, i) => i + 1);
    }
    const earned = steps.map(name).filter(n => client.missing.has(client.locationId(n)));
    if (!earned.length || !client.sendChecks(earned.map(n => client.locationId(n)))) return;
    const message = '🏁 ' + earned.join(' · ');
    log(message);
    notify(message, 'success');
  }

  // Counter mode is exact when the game exposes a real overtake statistic.
  // Otherwise count every upward change in HUD rank. A lost place never subtracts,
  // so passing the same CPU again increments the total again.
  function updateRaceProgress(v) {
    const race = game.race;
    let nativeCounterReadable = false;
    if (field('overtakeCounter') && Object.keys(game.addresses.overtakeValues).length) {
      const total = mappedOrdinal(game.addresses.overtakeValues, v.overtakeCounter);
      if (total !== null && total >= 0) {
        nativeCounterReadable = true;
        if (race.lastOvertakeCounter !== null && total > race.lastOvertakeCounter) {
          race.overtakes += total - race.lastOvertakeCounter;
          sendRaceMilestone('overtakes', race.overtakes, total - race.lastOvertakeCounter);
        }
        race.lastOvertakeCounter = total;
      }
    }
    if (!v.finishedFlag && !nativeCounterReadable && field('currentPosition') && Object.keys(game.addresses.positionValues).length) {
      const position = mappedOrdinal(game.addresses.positionValues, v.currentPosition);
      if (position >= 1 && position <= 40) {
        if (race.lastPosition !== null && position < race.lastPosition) {
          race.overtakes += race.lastPosition - position;
          sendRaceMilestone('overtakes', race.overtakes, race.lastPosition - position);
        }
        race.lastPosition = position;
      }
    }
    if (field('currentLap') && Object.keys(game.addresses.lapValues).length) {
      // Six completed laps can appear on the final crossing of Super Beginner.
      const lap = v.finishedFlag && v.currentLap === 6 && game.addresses.lapValues[0] === 'Lap 1'
        ? 7 : mappedOrdinal(game.addresses.lapValues, v.currentLap);
      if (lap >= 1 && lap <= 7) {
        if (race.lastLap === null || lap > race.lastLap) {
          // Reconnecting mid-race must not re-credit laps already observed.
          const delta = lap - (race.lastLap ?? (cumulative() ? lap : 1));
          race.lastLap = lap;
          race.completedLaps += delta;
          if (delta) sendRaceMilestone('laps', race.completedLaps, delta);
        }
      }
    }
  }

  /** Collects the final position until it is stable, then reports the race. */
  function settleFinish(v, leaving) {
    const race = game.race, p = race.pending;
    p.polls++;
    p.reads.push(Number(v.finishPosition));
    const last = p.reads[p.reads.length - 1];
    const stable = p.reads.length >= SETTLE_STABLE && p.reads.slice(-SETTLE_STABLE).every((x) => x === last);
    if (!(stable || leaving || p.polls >= SETTLE_MAX)) return;
    race.pending = null;
    if (!race.valid) return;
    const pos = last - Number(game.addresses.positionBase) + 1;
    game.reportRace({ variant: race.variant, car: race.car, transmission: race.transmission, position: pos, source: 'auto' });
  }

  function syncSharedMilestones(meta = {}) {
    if (!client.isConnected || !cumulative() || !client.getSharedProgress) return;
    const shared = client.getSharedProgress().totals || {};
    for (const kind of Object.keys(series)) {
      totals[kind] = Math.max(totals[kind], Number(shared[kind]) || 0);
      const makeName = series[kind][1];
      const pending = client.readPendingChecks ? client.readPendingChecks() : new Set();
      const names = milestones(kind).filter(n => n <= totals[kind]).map(makeName)
        .filter(name => {
          const id = client.locationId(name);
          return id !== undefined && client.missing.has(id) && !pending.has(id);
        });
      const sent = client.sendChecks(names.map(name => client.locationId(name)));
      if (sent && meta.source === 'remote' && meta.remoteAdvanced) {
        const message = 'Progress synchronized from another computer: ' + names.slice(0, sent).join(' · ');
        log(message);
        notify(message, 'success');
      }
    }
    game.checkGoal();
  }
  // This is a small threshold-only scan. Keep it synchronous so milestone
  // checks are visible to the client as soon as the shared counter advances.
  client.on('progress', (progress, meta) => syncSharedMilestones(meta));

  function pollLoop() {
    try {
      if (ScudAP.engine.env?.DAYTO_CENTRAL_NODES) {
        pushGuards([], false);
        ScudAP.ui?.showSelection?.(null);
        game.race = game.lastSelection = null;
        return;
      }
      if (!game.addresses || !mem.ready()) return;
      const caps = game.capabilities();
      if (caps.lockCourses || caps.lockCars || caps.lockTransmission || caps.autoRace) {
        const v = readFields();
        game.live = v;
        game.memoryError = null;
        if (caps.autoRace && client.isConnected) onRaceTick(v);
        pushGuards(syncSelectionLocks(v) ? [] : buildGuards(v), false);
      }
    } catch (e) {
      game.memoryError = e.message;
    }
  }
  game.poll = pollLoop; // exposed for tests

  // ---------------------------------------------------------------------------
  // Wiring with the AP client
  // ---------------------------------------------------------------------------
  client.on('items', ({ fresh }) => {
    refreshHeld();
    for (const it of fresh) {
      const name = client.itemName(it.item);
      const from = it.player === 0 ? 'starting inventory'
        : it.player === client.slot ? 'found by you' : `from ${client.playerName(it.player)}`;
      const isUnlock = !D.FILLER_ITEMS.includes(name) && name !== D.TROPHY_PIECE;
      if (name === D.TROPHY_PIECE && client.slotData) {
        notify(`🏆 Trophy Piece — ${from} (${game.trophyCount()}/${sd().trophy_pieces_required})`, 'goal');
      }
      if (isUnlock) notify(`🔓 Unlocked: ${name} — ${from}`, 'unlock');
      if (name === 'Scud Coin' && client.slotData) {
        const st = game.coinStatus();
        notify(`🪙 Scud Coin — ${from} (${st.available} hint(s) available, ${st.progress}/${st.perHint} toward the next)`, 'success');
      }
      log(`Received: ${name} (${from})`);
    }
    syncSelectionLocks(game.live);
    game.lastGuardsJson = ''; // force a lock refresh
    game.checkGoal();         // Trophy Hunt completes on item reception
    if (ScudAP.ui) ScudAP.ui.refresh();
  });

  client.on('checked', () => { game.checkGoal(); if (ScudAP.ui) ScudAP.ui.refresh(); });
  client.on('progress', (progress) => {
    if (!cumulative() || !progress || !progress.totals) return;
    for (const kind of Object.keys(series)) {
      const remote = Number(progress.totals[kind]) || 0;
      if (remote > totals[kind]) {
        totals[kind] = remote;
        LS.setItem(progressKey(kind), String(remote));
        sendRaceMilestone(kind, 0, 0);
      }
    }
  });
  client.on('connected', ({ slotData }) => {
    game.race = game.lastSelection = null;
    refreshHeld();
    syncSelectionLocks(game.live);
    restoreTotals();
    const trans = slotData.starting_transmission || 'both transmissions';
    log(`Connected. Start: ${slotData.starting_course} + ${slotData.starting_car} + ${trans}. Goal: ${slotData.goal}.`);
    if (game.engineReverse() === true && !game.reverseAllowed()) {
      notify('⚠️ This session already runs Reverse, which is locked: its races will not count. Restart it Forward.', 'warn');
    }
    game.lastGuardsJson = '';
  });
  client.on('disconnected', () => {
    game.race = game.lastSelection = null;
    syncSelectionLocks(null);
    pushGuards([], true);
  });
  // Register after the handlers that refresh the inventory.
  client.on('connected', lockPageOptions);
  client.on('disconnected', lockPageOptions);
  client.on('items', lockPageOptions);

  game.ready = game.loadAddresses().catch((e) => log(`Failed to load addresses.json: ${e.message}`));
  setInterval(pollLoop, POLL_MS);
})();

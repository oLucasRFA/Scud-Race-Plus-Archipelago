/*
 * ap-data.js — Scud Race Plus item/location names (mirror of apworld/scudrace/data.py).
 *
 * ⚠️  Any change here must be replicated in data.py (and vice versa).
 *     Validate with:  python tools/check_names.py
 *
 * Works in the browser (window.ScudAPData) and in Node (module.exports), so the
 * verification script can import this file.
 */
(function (root) {
  'use strict';

  const GAME_NAME = 'Scud Race Plus';

  const COURSES = ['Beginner (Day)', 'Beginner (Night)', 'Medium', 'Expert', 'Super Beginner'];
  const REVERSIBLE_COURSES = ['Beginner (Day)', 'Beginner (Night)', 'Medium', 'Expert'];
  const SUPER_BEGINNER = 'Super Beginner';
  const GT_CARS = ['Porsche 911 GT2', 'Ferrari F40', 'Dodge Viper GTS-R', 'McLaren F1 GTR'];
  const HIDDEN_VEHICLES = ['Cat', 'Tank', 'AM2 Bus', 'Rocket Car'];
  const FILLER_ITEMS = ['Scud Coin', 'Pit Crew Cheer', 'Checkered Flag Sticker'];
  const REVERSE_SINGLE_ITEM = 'Reverse Courses';
  const TRANSMISSIONS = ['Automatic', 'Manual'];
  const TROPHY_PIECE = 'Trophy Piece';
  const PODIUM_ITEM = 'Podium';
  const PAINT_SCHEMES = ['Azure Blue','Racing Red','Golden Yellow','Emerald Green',
    'Midnight Black','Pearl White','Royal Violet','Carbon Silver'];

  // --- Name builders (identical to the Python ones) -------------------------
  const courseItem = (c) => `Course: ${c}`;
  const reverseItem = (c) => `Reverse: ${c}`;
  const carItem = (c) => (HIDDEN_VEHICLES.includes(c) ? `Hidden Vehicle: ${c}` : `Car: ${c}`);
  const transmissionItem = (t) => `Transmission: ${t}`;
  const paintItem = (scheme) => `Paint Scheme: ${scheme}`;
  const variantName = (c, rev) => (rev ? `${c} Reverse` : c);
  const locFinish = (v) => `${v}: Finish the Race`;
  const locTop = (v, rank) => `${v}: Top ${rank}`;
  const locTop3 = (v) => `${v}: Top 3`;
  const locFirst = (v) => `${v}: 1st Place`;
  const locCarAny = (car) => `Finish a Race with ${car}`;
  const locCarCourse = (v, car) => `${v}: Finish with ${car}`;
  const locTransmission = (t) => `Finish a Race with ${t} Transmission`;
  const locOvertakes = (n) => `Overtake ${n} Car${n === 1 ? '' : 's'}`;
  const locRaces = n => `Finish ${n} Race${n === 1 ? '' : 's'}`;
  const locLaps = (n) => `Complete ${n} Laps`;

  const carsAllowedOn = (course) =>
    course === SUPER_BEGINNER ? GT_CARS.concat(HIDDEN_VEHICLES) : GT_CARS.slice();

  /** Converts "Medium Reverse" -> { course: "Medium", reverse: true }. */
  function parseVariant(v) {
    if (v.endsWith(' Reverse')) return { course: v.slice(0, -' Reverse'.length), reverse: true };
    return { course: v, reverse: false };
  }

  // Order matters: it must match data.py exactly (it defines the IDs). Only append.
  function allItemNames() {
    return [
      ...COURSES.map(courseItem),
      ...REVERSIBLE_COURSES.map(reverseItem),
      REVERSE_SINGLE_ITEM,
      ...GT_CARS.map(carItem),
      ...HIDDEN_VEHICLES.map(carItem),
      ...FILLER_ITEMS,
      ...TRANSMISSIONS.map(transmissionItem), // added in 0.2.0
      TROPHY_PIECE,                           // added in 0.4.0
      PODIUM_ITEM,                             // added in 1.1.1
      ...PAINT_SCHEMES.map(paintItem),              // added in 1.5.0
    ];
  }

  function allLocationNames() {
    const out = [];
    const eachVariant = (fn) => {
      for (const c of COURSES) {
        for (const rev of [false, true]) {
          if (rev && !REVERSIBLE_COURSES.includes(c)) continue;
          fn(c, variantName(c, rev));
        }
      }
    };
    eachVariant((c, v) => out.push(locFinish(v), locTop3(v), locFirst(v)));
    GT_CARS.concat(HIDDEN_VEHICLES).forEach((car) => out.push(locCarAny(car)));
    eachVariant((c, v) => carsAllowedOn(c).forEach((car) => out.push(locCarCourse(v, car))));
    TRANSMISSIONS.forEach((t) => out.push(locTransmission(t))); // added in 0.2.0
    for (let n = 1; n <= 7; n++) out.push(locOvertakes(n)); // added in 0.5.2
    for (let n = 1; n <= 5; n++) out.push(locLaps(n));
    for (let n = 20; n <= 1000; n += 20) out.push(locOvertakes(n));
    for (let n = 10; n <= 500; n += 5) out.push(locLaps(n));
    for (const v of COURSES.concat(REVERSIBLE_COURSES.map(c => variantName(c, true)))) {
      for (const rank of [20, 15, 10, 5, 4, 2]) out.push(locTop(v, rank));
    }
    for (const n of [1, 3, 5, 7]) out.push(locRaces(n));
    for (let n = 10; n <= 100; n++) out.push(locRaces(n));
    return out;
  }

  const D = {
    GAME_NAME, COURSES, REVERSIBLE_COURSES, SUPER_BEGINNER, GT_CARS, HIDDEN_VEHICLES,
    FILLER_ITEMS, REVERSE_SINGLE_ITEM, TRANSMISSIONS, TROPHY_PIECE, PODIUM_ITEM, PAINT_SCHEMES,
    courseItem, reverseItem, carItem, transmissionItem, paintItem, variantName, parseVariant,
    locFinish, locTop, locTop3, locFirst, locCarAny, locCarCourse, locTransmission, locOvertakes, locLaps, locRaces, carsAllowedOn,
    allItemNames, allLocationNames,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = D;
  else root.ScudAPData = D;
})(typeof self !== 'undefined' ? self : this);

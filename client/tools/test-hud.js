'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const hudPath = path.join(__dirname, '..', 'src', 'overlay', 'hud.js');
const backupPath = path.join(__dirname, '..', 'src', 'overlay', 'settings-backup.js');
const guidePath = path.join(__dirname, '..', '..', 'docs', 'playing.md');
const hud = fs.readFileSync(hudPath, 'utf8');
const backup = fs.readFileSync(backupPath, 'utf8');
const guide = fs.readFileSync(guidePath, 'utf8');

assert.match(hud, /const defaultWidgets = \['live', 'checks', 'goal', 'overtakes'\]/,
  'the four requested windows should be enabled by default');
assert.match(hud, /resize:both/, 'HUD windows should be independently resizable');
assert.match(hud, /setInterval\(render, 1000\)/, 'HUD fallback rendering should avoid excessive polling');
assert.doesNotMatch(hud, /setInterval\(syncHudVisibility,\s*250\)/,
  'HUD collision detection must not poll four times per second');
assert.match(hud, /function widgetRect\(node\)/,
  'hidden windows must retain their saved collision footprint');
assert.match(hud, /const saved = geometry\[node\.dataset\.widget\]/,
  'collision detection must use saved geometry after a window is hidden');
assert.match(hud, /function scheduleHudVisibility\(\)/,
  'visibility updates should be coalesced into animation frames');
assert.match(hud, /transitionend/,
  'menu transitions should trigger a final collision check');
assert.match(hud, /scheduleGeometrySave\(\)/,
  'geometry writes should be debounced during resize');
assert.doesNotMatch(hud, /setInterval\(render, 250\)/, 'HUD should not redraw four times per second');
assert.match(hud, /hudTransparent/, 'HUD settings should expose transparent backgrounds');
assert.match(hud, /scudap\.hud\.transparent/, 'transparent preference should persist locally');
assert.match(hud, /data-transparent="true"/, 'transparent mode should remove HUD fills');
assert.match(hud, /hud-metric-icon\)\{\-webkit-text-stroke:\.55px #000/,
  'transparent HUD text and metric icons should receive a black outline');
assert.doesNotMatch(hud, /\.hud-check-meter\{display:none\}/, 'transparent mode must preserve milestone progress bars');
assert.match(hud, /\.hud-check-meter\{height:5px/, 'Next Checks progress bars remain visible with transparent windows');
assert.match(hud, /const widgetOrder = \['live', 'checks', 'goal', 'overtakes'\]/, 'only the four useful HUD windows should be configurable');
assert.match(hud, /getElementById\('menuDialog'\)/, 'HUD collision detection should include the main game menu and its nested screens');
assert.match(hud, /const apPanel = root\.querySelector\('\.panel'\)/, 'HUD collision detection should include the Archipelago panel');
assert.match(hud, /function rectsOverlap\(a, b\)/, 'HUD visibility should be decided using actual rectangle intersections');
assert.match(hud, /const shouldHide = !active \|\| blockers\.some\(blocker => rectsOverlap\(widgetRect\(node\), blocker\)\)/,
  'only HUD windows intersecting an open UI should be hidden using their stable footprint');
assert.match(hud, /if \(node\.hidden !== shouldHide\) node\.hidden = shouldHide/,
  'HUD visibility updates should avoid redundant hidden-attribute writes');
assert.match(hud, /menuObserver\.observe\(document\.documentElement/, 'HUD collision state should follow main-menu visibility changes');
assert.doesNotMatch(hud, /hudLayer\.hidden = !enabled\.checked/, 'opening a menu must not hide the entire HUD layer');
assert.doesNotMatch(hud, /title: '(Course|Car|Transmission|Lap)'/, 'obsolete race selection widgets should be removed');
assert.match(hud, /is-manipulating/, 'dragging and resizing should show a temporary footprint');
assert.match(hud, /rgba\(55,63,74,\.78\)/, 'the manipulation footprint should be dark and translucent');
assert.match(hud, /setPointerCapture/, 'HUD windows should support pointer dragging');
assert.match(hud, /hud-live-dot/, 'the LIVE indicator should include a dot');
assert.match(hud, /hud-live-text/, 'the LIVE label should have its outlined text treatment');
assert.match(hud, /race && race\.valid && client\.isConnected/,
  'LIVE must only appear for a valid race connected to Archipelago');
assert.match(hud, /Number\(race\.overtakes\)/,
  'the overtakes window must show the current race counter');
assert.match(hud, /icon\.textContent = id === 'goal' \? '🏆' : '↗'/,
  'goal and overtakes windows should use the trophy and Stats arrow icons');
assert.match(hud, /hudWidgetOptions/, 'the settings should expose per-window visibility checkboxes');
assert.match(hud, /Closest checks to show \(1–5\)/,
  'the checks widget should expose the 1 to 5 count control');
assert.match(hud, /scudap\.hud\.widgetGeometry/,
  'window positions and dimensions should be persisted');
assert.doesNotMatch(hud, /position:\s*\{\s*title:\s*'Position'/,
  'race position must not be a HUD widget');
assert.doesNotMatch(hud, /live\.currentPosition/,
  'the HUD should not calculate or display race position');

assert.match(backup, /scudap\.hud\.transparent/, 'settings backups should include HUD transparency');
assert.match(backup, /scudap\.hud\.widgetGeometry/,
  'settings backups should include independent window geometry');
assert.match(backup, /widgets\.filter\(id=>valid\.has\(id\)\)/,
  'legacy HUD widgets should be removed when importing old backups');
assert.match(guide, /Transparent HUD backgrounds/, 'the player guide should explain transparent HUD backgrounds');
assert.match(guide, /dark translucent preview appears temporarily/, 'the player guide should explain the adjustment preview');
assert.match(guide, /Every HUD window can be moved independently/,
  'the player guide should explain independent window movement and resizing');
assert.match(guide, /LIVE\*\* indicator appears only while a valid race is active/,
  'the player guide should explain when LIVE is displayed');

console.log('ok: configurable floating race HUD');

// The launcher is centered, so stale desktop coordinates would place both
// right-hand widgets under it after maximizing from 1264 to 1920 pixels.
const layout = require('../src/overlay/hud-layout');
const restored = { innerWidth: 1264, innerHeight: 780 };
const maximized = { innerWidth: 1920, innerHeight: 1008 };
const small = { innerWidth: 640, innerHeight: 450 };
for (const [rect, expectedX] of [
  [{ x: 4, y: 10, width: 146, height: 76 }, 4],
  [{ x: 4, y: 97, width: 190, height: 84 }, 4],
  [{ x: 980, y: 114, width: 280, height: 190 }, 1636],
  [{ x: 1024, y: 13, width: 236, height: 92 }, 1680],
]) {
  const saved = layout.remember(rect, restored);
  assert.deepEqual(layout.fit(saved, maximized), { ...rect, x: expectedX });
  const clipped = layout.fit(saved, small);
  assert(clipped.x >= 4 && clipped.x + clipped.width <= small.innerWidth - 4);
  assert.deepEqual(layout.fit(JSON.parse(JSON.stringify(saved)), restored), rect);
}
const bottom = layout.remember({ x: 1680, y: 910, width: 236, height: 92 }, maximized);
assert.deepEqual(layout.fit(bottom, restored), { x: 1024, y: 682, width: 236, height: 92 });
const large = layout.remember({ x: 100, y: 18, width: 920, height: 700 }, restored);
assert.deepEqual(layout.fit(large, small), { x: 4, y: 4, width: 632, height: 442 });
assert.equal(layout.fit(large, maximized).width, 920, 'a temporary clamp must not shrink the saved window');
console.log('ok: HUD edge offsets survive maximize, restore and reload');

const checks = layout.remember({ x: 18, y: 102, width: 280, height: 190 }, restored);
assert.equal(layout.fit(checks, restored, 267).height, 267, 'fit five transparent milestones');
assert.equal(layout.fit(checks, restored, 130).height, 190, 'retain the preferred minimum height');
assert.equal(layout.fit(checks, restored).height, 190, 'transparent growth never overwrites saved height');
assert.deepEqual(layout.fit(checks, small, 500), {x:18, y:4, width:280, height:442});
assert.equal(layout.fit(bottom, restored, 200).y, 576, 'grow upward near the bottom edge');

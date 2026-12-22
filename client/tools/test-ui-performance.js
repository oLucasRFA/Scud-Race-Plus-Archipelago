'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = relative => fs.readFileSync(path.join(__dirname, '..', 'src', 'overlay', relative), 'utf8');

const game = source('ap-game.js');
const motion = source('motion.js');
const stats = source('stats-tools.js');
const ui = source('ap-ui.js');
const checks = source('engagement.js');
const garage = source('garage.js');
assert.match(ui, /logBox\.appendChild\(createLogLine\(/, 'append each message once');
assert.match(ui, /logBox\.childElementCount > 300/, 'bound the visible chat history');
assert.doesNotMatch(ui, /logLines\.map\(createLogLine\)/, 'avoid rebuilding older messages');
assert.match(checks, /if \(!dirty \|\| !visible\(\)\) return;/,
  'defer the location list while Stats is hidden');
assert.match(garage, /if \(spin\.checked\) requestDraw\(\)/,
  'a stationary preview must not schedule another frame');
assert.match(garage, /id === loadedId && body\.length === loadedLength/,
  'a paint-only change must reuse the current preview mesh');
assert.doesNotMatch(game, /setInterval\(lockPageOptions/,
  'reverse menu options should not be checked every second');
assert.match(game, /client\.on\('connected', lockPageOptions\)/);
assert.match(game, /client\.on\('disconnected', lockPageOptions\)/);
assert.match(game, /client\.on\('items', lockPageOptions\)/);
assert.match(game, /const reverseSelectsReady = \(\) =>/,
  'reverse controls that appear after script startup must still receive the lock');
assert.match(game, /reverseMenuObserver\.observe\(document\.documentElement/,
  'late menu creation should be observed without a periodic polling timer');
assert.match(game, /reverseMenuObserver\.disconnect\(\)/,
  'the startup observer must disconnect once both controls exist');
assert.match(motion, /card\.addEventListener\('toggle', syncStatusTimer\)/);
assert.match(motion, /clearInterval\(statusTimer\)/,
  'motion settings status updates should stop while the disclosure card is closed');
assert.match(stats, /function isComparisonVisible\(\)/);
assert.match(stats, /visibilityObserver\.observe\(panel/);
assert.match(stats, /visibilityObserver\.observe\(tab/);
assert.match(stats, /clearInterval\(pollTimer\)/,
  'multiworld standings polling should stop when Stats is not visible');
assert.match(stats, /setInterval\(requestPlayerStats, 30000\)/,
  'standings refresh should remain rate-limited while visible');
console.log('all UI performance regression tests passed');

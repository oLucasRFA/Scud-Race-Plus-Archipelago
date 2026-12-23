'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Theme = require('../src/overlay/theme-utils');

const themeFile = fs.readFileSync(path.join(__dirname, '..', 'src', 'overlay', 'themes.js'), 'utf8');
const backupFile = fs.readFileSync(path.join(__dirname, '..', 'src', 'overlay', 'settings-backup.js'), 'utf8');
const injectFile = fs.readFileSync(path.join(__dirname, '..', 'src', 'overlay', 'ap-inject.js'), 'utf8');

for (const id of ['scud', 'daytona', 'sega-rally', 'crazy-taxi', 'initial-d', 'outrun', 'virtua-racing', 'sega-gt', 'after-burner']) {
  assert(Theme.THEMES[id], id + ' must have a built-in SEGA palette');
  for (const field of Theme.PALETTE_FIELDS) assert(Theme.isHex(Theme.THEMES[id][field]), id + ' ' + field + ' must be a valid HEX color');
}
assert.equal(Theme.normalizeThemeId('night'), 'sega-gt', 'legacy Night Circuit preference migrates to SEGA GT');
assert.equal(Theme.normalizeThemeId('arcade'), 'virtua-racing', 'legacy Retro Arcade preference migrates to Virtua Racing');
assert.equal(Theme.normalizeThemeId('contrast'), 'daytona', 'legacy High Contrast preference migrates to Daytona USA');
assert.equal(Theme.normalizeThemeId('unknown'), 'scud', 'unknown themes safely fall back to Scud Race');
assert.equal(Theme.normalizeThemeId('custom'), 'custom');

const custom = Theme.normalizePalette({
  primary: '#abcdef',
  primaryDark: 'invalid',
  accent: '#123456',
  border: '#fedcba',
  injected: 'red;display:none',
});
assert.deepEqual(custom, {
  primary: '#abcdef',
  primaryDark: Theme.DEFAULT_CUSTOM.primaryDark,
  accent: '#123456',
  border: '#fedcba',
}, 'custom colors are normalized from exactly four validated HEX fields');
assert.equal(Theme.contrastText('#ffffff'), '#15191f');
assert.equal(Theme.contrastText('#000000'), '#ffffff');
for (const [id, palette] of Object.entries(Theme.THEMES)) {
  const textColor = Theme.resolveTheme(id).text;
  assert(Theme.contrastRatio(textColor, palette.primary) >= 4,
    id + ' button text must remain legible against the main color');
  assert(Theme.contrastRatio(textColor, palette.primaryDark) >= 4,
    id + ' button text must remain legible against the darker gradient color');
}
assert.equal(Theme.resolveTheme('crazy-taxi').text, '#15191f',
  'bright yellow themes use dark button text');
assert.equal(Theme.resolveTheme('sega-rally').text, '#ffffff',
  'dark red themes use light button text');
assert.match(Theme.buildThemeCss('custom', custom), /#abcdef/);
assert.match(Theme.buildThemeCss('custom', custom), /#123456/);
assert.doesNotMatch(Theme.buildThemeCss('custom', custom), /display:none/);

assert.match(themeFile, /<option value="custom">Custom<\/option>/);
assert.match(themeFile, /uiThemePrimaryDark/);
assert.match(themeFile, /uiThemeReset/);
assert.match(themeFile, /const baseStyles = \[/,
  'custom editor styles must be kept separately from the selected palette CSS');
assert.match(themeFile, /style\.textContent = baseStyles \+/,
  'theme changes must retain the base custom editor styles');
assert.match(themeFile, /Theme\.buildThemeCss\(theme\.id, customPalette\)/,
  'the selected palette CSS must be appended to the base editor styles');
assert.match(themeFile, /scudap\.ui\.theme\.custom/);
assert.match(themeFile, /Changes the Archipelago panel only/);
assert.match(backupFile, /scudap\.ui\.theme\.custom/);
assert.match(backupFile, /Invalid custom interface theme colors/);
assert.match(injectFile, /'theme-utils\.js', 'themes\.js'/,
  'theme utilities must load before the UI module');
console.log('all interface theme tests passed');

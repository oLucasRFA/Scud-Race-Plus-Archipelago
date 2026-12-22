'use strict';
(function (root) {
  const THEMES = Object.freeze({
    scud: Object.freeze({ label: 'Scud Race', primary: '#3478e5', primaryDark: '#1d4fa9', accent: '#f28b32', border: '#477bd3' }),
    daytona: Object.freeze({ label: 'Daytona USA', primary: '#2474d2', primaryDark: '#123b78', accent: '#f4c847', border: '#6ca8f4' }),
    'sega-rally': Object.freeze({ label: 'Sega Rally', primary: '#d63c36', primaryDark: '#79212a', accent: '#f0e5c8', border: '#e36b60' }),
    'crazy-taxi': Object.freeze({ label: 'Crazy Taxi', primary: '#f4c928', primaryDark: '#9b7008', accent: '#ed493e', border: '#f2d45d' }),
    'initial-d': Object.freeze({ label: 'Initial D Arcade Stage', primary: '#e2bd36', primaryDark: '#765a12', accent: '#df413d', border: '#edcf64' }),
    outrun: Object.freeze({ label: 'OutRun', primary: '#8954d5', primaryDark: '#40236f', accent: '#ff75a8', border: '#61dce9' }),
    'virtua-racing': Object.freeze({ label: 'Virtua Racing', primary: '#c83b45', primaryDark: '#76212d', accent: '#e8edf4', border: '#6ba8e5' }),
    'sega-gt': Object.freeze({ label: 'SEGA GT', primary: '#168f8a', primaryDark: '#0d5555', accent: '#d9b75f', border: '#4bbcb3' }),
    'after-burner': Object.freeze({ label: 'After Burner', primary: '#d94c32', primaryDark: '#68251f', accent: '#f2bf55', border: '#ec765d' }),
  });

  const DEFAULT_CUSTOM = Object.freeze({
    primary: '#3478e5',
    primaryDark: '#1d4fa9',
    accent: '#f28b32',
    border: '#477bd3',
  });
  const PALETTE_FIELDS = Object.freeze(['primary', 'primaryDark', 'accent', 'border']);
  const LEGACY_ALIASES = Object.freeze({
    night: 'sega-gt',
    arcade: 'virtua-racing',
    contrast: 'daytona',
  });

  function isHex(value) {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  }

  function normalizeThemeId(value) {
    if (value === 'custom') return value;
    if (Object.prototype.hasOwnProperty.call(THEMES, value)) return value;
    if (Object.prototype.hasOwnProperty.call(LEGACY_ALIASES, value)) return LEGACY_ALIASES[value];
    return 'scud';
  }

  function normalizePalette(value) {
    const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const palette = {};
    for (const field of PALETTE_FIELDS) {
      palette[field] = (isHex(source[field]) ? source[field] : DEFAULT_CUSTOM[field]).toLowerCase();
    }
    return palette;
  }

  function relativeLuminance(hex) {
    if (!isHex(hex)) return 0;
    const channels = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
    const linear = channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  }

  function contrastRatio(foreground, background) {
    const a = relativeLuminance(foreground), b = relativeLuminance(background);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }

  function contrastText(primary, primaryDark = primary) {
    if (!isHex(primary) || !isHex(primaryDark)) return '#ffffff';
    const backgrounds = [primary, primaryDark];
    const blackScore = Math.min(...backgrounds.map(color => contrastRatio('#15191f', color)));
    const whiteScore = Math.min(...backgrounds.map(color => contrastRatio('#ffffff', color)));
    return blackScore >= whiteScore ? '#15191f' : '#ffffff';
  }

  function resolveTheme(value, customValue) {
    const id = normalizeThemeId(value);
    const palette = id === 'custom' ? normalizePalette(customValue) : THEMES[id];
    return { id, label: id === 'custom' ? 'Custom' : THEMES[id].label, ...palette, text: contrastText(palette.primary, palette.primaryDark) };
  }

  function buildThemeCss(value, customValue) {
    const theme = resolveTheme(value, customValue);
    const selector = '.panel[data-scudap-theme="' + theme.id + '"]';
    return [
      selector + ' nav button.active{color:' + theme.text + ';border-color:' + theme.border +
        ';background:linear-gradient(' + theme.primary + ',' + theme.primaryDark + ');box-shadow:inset 0 -2px 0 ' +
        theme.accent + ',inset 0 1px #ffffff38}',
      selector + ' button.btn:not(.sec){color:' + theme.text + ';background:linear-gradient(' + theme.primary + ',' +
        theme.primaryDark + ');border-color:' + theme.border + '}',
      selector + ' button.btn:not(.sec):hover:not(:disabled){filter:brightness(1.12)}',
      selector + ' .info-card{border-left-color:' + theme.primary + '}',
      selector + ' h4::before{background:' + theme.accent + '}',
      selector + ' .brand-copy b span{color:' + theme.accent + '}',
      selector + ' .brand-mark{border-color:' + theme.border + ';background:radial-gradient(circle at 50% 42%,' +
        theme.primaryDark + ',#101722 72%)}',
      selector + ' input:focus,' + selector + ' select:focus,' + selector + ' textarea:focus,' +
        selector + ' button:focus-visible{outline-color:' + theme.border + ';border-color:' + theme.border + '}',
      selector + ' input[type=checkbox]{accent-color:' + theme.primary + '}',
      selector + ' .log-kind{border:1px solid ' + theme.border + '}',
      selector + ' .chat-hint-status{box-shadow:inset 0 0 0 1px ' + theme.accent + '}',
    ].join('\n');
  }

  const api = {
    THEMES,
    DEFAULT_CUSTOM,
    PALETTE_FIELDS,
    LEGACY_ALIASES,
    isHex,
    normalizeThemeId,
    normalizePalette,
    contrastText,
    contrastRatio,
    resolveTheme,
    buildThemeCss,
  };
  root.ScudAPThemeUtils = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

'use strict';
(() => {
  const AP = window.ScudAP;
  const host = document.getElementById('scudap-host');
  const root = host && host.shadowRoot;
  const tab = root && root.querySelector('.tab[data-tab="stats"]');
  const panel = root && root.querySelector('.panel');
  const Theme = window.ScudAPThemeUtils;
  if (!AP || !tab || !panel || !Theme) return;

  const section = document.createElement('section');
  section.className = 'info-card';
  section.innerHTML = '<div class="card-heading"><h4>Interface theme</h4><span>LOCAL DISPLAY</span></div>' +
    '<label for="uiTheme">Color scheme</label><select id="uiTheme">' +
    Object.entries(Theme.THEMES).map(([id, theme]) =>
      '<option value="' + id + '">' + theme.label + '</option>').join('') +
    '<option value="custom">Custom</option></select>' +
    '<div id="uiThemeCustom" class="theme-custom" hidden>' +
    '<h5>Custom palette</h5><div class="theme-color-grid">' +
    '<label for="uiThemePrimary">Main color<input id="uiThemePrimary" type="color"></label>' +
    '<label for="uiThemePrimaryDark">Dark shade<input id="uiThemePrimaryDark" type="color"></label>' +
    '<label for="uiThemeAccent">Accent color<input id="uiThemeAccent" type="color"></label>' +
    '<label for="uiThemeBorder">Borders and focus<input id="uiThemeBorder" type="color"></label>' +
    '</div><button class="btn sec small" id="uiThemeReset" type="button">Reset custom palette</button>' +
    '<small class="muted">Custom colors are saved on this computer. Button text automatically switches between light and dark for readability.</small></div>' +
    '<small class="muted">Changes the Archipelago panel only. The original game interface and HUD colors are not modified.</small>';
  tab.appendChild(section);

  const select = section.querySelector('#uiTheme');
  const customBox = section.querySelector('#uiThemeCustom');
  const customInputs = {
    primary: section.querySelector('#uiThemePrimary'),
    primaryDark: section.querySelector('#uiThemePrimaryDark'),
    accent: section.querySelector('#uiThemeAccent'),
    border: section.querySelector('#uiThemeBorder'),
  };
  const key = 'scudap.ui.theme';
  const customKey = 'scudap.ui.theme.custom';
  const style = document.createElement('style');
  style.textContent = [
    '.theme-custom{margin-top:10px;padding-top:9px;border-top:1px solid #3b4552}',
    '.theme-custom h5{margin:0 0 7px;color:#dce5ef;font-size:10px;letter-spacing:.12em;text-transform:uppercase}',
    '.theme-color-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 10px;margin-bottom:9px}',
    '.theme-color-grid label{display:flex;flex-direction:column;gap:4px;font-size:9px}',
    '.theme-color-grid input[type=color]{width:100%;height:32px;padding:2px;cursor:pointer}',
    '.theme-custom .muted{display:block;margin-top:7px;line-height:1.45}',
  ].join('\n');
  root.appendChild(style);

  function readCustomPalette() {
    try {
      return Theme.normalizePalette(JSON.parse(localStorage.getItem(customKey) || 'null'));
    } catch (_) {
      return Theme.normalizePalette(null);
    }
  }

  let customPalette = readCustomPalette();

  function syncCustomInputs() {
    for (const field of Theme.PALETTE_FIELDS) customInputs[field].value = customPalette[field];
  }

  function apply(value, persist = true) {
    const theme = Theme.resolveTheme(value, customPalette);
    panel.dataset.scudapTheme = theme.id;
    panel.style.setProperty('--race-blue', theme.primary);
    panel.style.setProperty('--race-orange', theme.accent);
    panel.style.setProperty('--race-theme-text', theme.text);
    style.textContent = [
      '.panel[data-scudap-theme="' + theme.id + '"] nav button.active{color:var(--race-theme-text)}',
      Theme.buildThemeCss(theme.id, customPalette),
    ].join('\n');
    select.value = theme.id;
    customBox.hidden = theme.id !== 'custom';
    if (persist) localStorage.setItem(key, theme.id);
  }

  select.value = Theme.normalizeThemeId(localStorage.getItem(key) || 'scud');
  syncCustomInputs();
  apply(select.value);

  select.addEventListener('change', () => apply(select.value));

  for (const field of Theme.PALETTE_FIELDS) {
    customInputs[field].addEventListener('input', () => {
      customPalette = Theme.normalizePalette({
        ...customPalette,
        [field]: customInputs[field].value,
      });
      localStorage.setItem(customKey, JSON.stringify(customPalette));
      if (select.value !== 'custom') {
        select.value = 'custom';
      }
      apply('custom');
    });
  }

  section.querySelector('#uiThemeReset').addEventListener('click', () => {
    customPalette = Theme.normalizePalette(null);
    syncCustomInputs();
    localStorage.setItem(customKey, JSON.stringify(customPalette));
    apply('custom');
  });

  AP.refreshTheme = () => {
    customPalette = readCustomPalette();
    syncCustomInputs();
    apply(localStorage.getItem(key) || 'scud');
  };
})();

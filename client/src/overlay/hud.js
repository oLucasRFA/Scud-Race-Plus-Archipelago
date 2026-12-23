'use strict';
(() => {
  const AP = window.ScudAP;
  const host = document.getElementById('scudap-host');
  const root = host && host.shadowRoot;
  if (!AP || !root || !AP.client || !AP.game) return;
  const LS = localStorage;
  const layout = AP.hudLayout;
  const client = AP.client;
  const statsTab = root.querySelector('.tab[data-tab="stats"]');
  if (!statsTab) return;

  const widgetInfo = {
    live: { title: 'Race status', detail: 'Archipelago race tracking' },
    checks: { title: 'Next checks', detail: 'Closest remaining milestones' },
    goal: { title: 'Goal progress', detail: 'Archipelago objective' },
    overtakes: { title: 'Overtakes', detail: 'Passes in this race' },
  };
  const defaultWidgets = ['live', 'checks', 'goal', 'overtakes'];
  const widgetOrder = ['live', 'checks', 'goal', 'overtakes'];
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const validHex = value => /^#[0-9a-f]{6}$/i.test(value || '');

  function readWidgetIds() {
    try {
      const saved = JSON.parse(LS.getItem('scudap.hud.widgets') || 'null');
      if (!Array.isArray(saved)) return defaultWidgets.slice();
      const ids = saved.filter((id, index) => widgetInfo[id] && saved.indexOf(id) === index);
      // The previous HUD had no race-recording indicator. Add it during migration.
      if (saved.length && !ids.includes('live')) ids.unshift('live');
      return ids;
    } catch (_) {
      return defaultWidgets.slice();
    }
  }

  function defaultGeometry(id) {
    const defaults = {
      live: { x: 18, y: 18, width: 146, height: 76 },
      checks: { x: 18, y: 102, width: 280, height: 190 },
      goal: { x: window.innerWidth - 254, y: 18, width: 236, height: 92 },
      overtakes: { x: window.innerWidth - 208, y: 120, width: 190, height: 84 },
    };
    return { ...(defaults[id] || defaults.live) };
  }

  function readGeometry() {
    try {
      const saved = JSON.parse(LS.getItem('scudap.hud.widgetGeometry') || '{}');
      const result = {};
      for (const id of widgetOrder) {
        const item = saved && saved[id];
        if (!item || typeof item !== 'object') continue;
        const x = Number(item.x), y = Number(item.y);
        const width = Number(item.width), height = Number(item.height);
        if (![x, y, width, height].every(Number.isFinite)) continue;
        if (Math.abs(x) > 10000 || Math.abs(y) > 10000 || width < 100 || width > 1200
            || height < 44 || height > 1000) continue;
        const rect = { x, y, width, height };
        const { viewWidth, viewHeight } = item;
        // Legacy layouts have only absolute coordinates.
        result[id] = Number.isFinite(viewWidth) && viewWidth > 0 && Number.isFinite(viewHeight) && viewHeight > 0
          ? { ...rect, viewWidth, viewHeight } : layout.remember(rect, window);
      }
      return result;
    } catch (_) {
      return {};
    }
  }

  let widgetIds = readWidgetIds();
  let geometry = readGeometry();
  const widgetNodes = new Map();
  const widgetInputs = new Map();
  let zIndex = 1;

  const style = document.createElement('style');
  style.textContent = [
    '#scudapHudLayer{--hud-primary:#3478e5;--hud-accent:#f28b32;position:fixed;inset:0;z-index:2147483640;pointer-events:none;font:12px Arial,sans-serif;color:#e9edf2}',
    '#scudapHudLayer[hidden]{display:none!important}',
    '#scudapHudLayer .scud-hud-window{position:fixed;box-sizing:border-box;display:flex;flex-direction:column;min-width:104px;min-height:44px;max-width:calc(100vw - 8px);max-height:calc(100vh - 8px);overflow:auto;resize:both;padding:7px 9px;color:#e9edf2;background:linear-gradient(145deg,rgba(22,29,40,.96),rgba(7,11,18,.96));border:1px solid #67788f;border-top:2px solid var(--hud-primary);border-left:2px solid var(--hud-accent);border-radius:6px;box-shadow:0 8px 25px #0008;pointer-events:auto;opacity:.92;container-type:inline-size;isolation:isolate}',
    '#scudapHudLayer[data-transparent="true"] .scud-hud-window{background:transparent;border-color:transparent;box-shadow:none}',
    '#scudapHudLayer[data-transparent="true"] .scud-hud-window :is(.hud-window-title,.hud-window-grip,.hud-widget-value,.hud-widget-detail,.hud-check-top,.hud-check-count,.hud-empty,.hud-live-text,.hud-metric-icon){-webkit-text-stroke:.55px #000;paint-order:stroke fill;text-shadow:1px 0 #000,-1px 0 #000,0 1px #000,0 -1px #000,1px 1px #000,-1px 1px #000,1px -1px #000,-1px -1px #000}',
    // Leave room for the outline on every side, including wrapped labels.
    '#scudapHudLayer[data-transparent="true"] :is(.hud-window-title,.hud-check-label){min-width:0;overflow:visible;white-space:normal;overflow-wrap:anywhere;line-height:1.35;padding:2px 0}',
    '#scudapHudLayer[data-transparent="true"] :is(.hud-window-head,.hud-widget-body){flex:none;min-width:0}',
    '#scudapHudLayer[data-transparent="true"] .hud-check-top{flex-wrap:wrap;gap:2px 6px;align-items:center}',
    '#scudapHudLayer[data-transparent="true"] .hud-check{background:transparent;border-color:transparent;padding:2px 3px}',
    '#scudapHudLayer[data-transparent="true"] .hud-check-list{gap:3px}',
    '#scudapHudLayer[data-transparent="true"] .hud-widget-body{padding-bottom:2px}',
    '#scudapHudLayer .scud-hud-window.is-manipulating{background:rgba(55,63,74,.78)!important;border:1px solid rgba(190,202,218,.72)!important;box-shadow:0 8px 25px rgba(0,0,0,.42)!important;opacity:1!important;outline:1px solid rgba(210,220,235,.28)}',
    '#scudapHudLayer .scud-hud-window[hidden]{display:none!important}',
    '#scudapHudLayer .hud-window-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:19px;margin-bottom:5px;color:#b9c6d7;font-size:9px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;cursor:grab;touch-action:none;user-select:none}',
    '#scudapHudLayer .hud-window-head:active{cursor:grabbing}',
    '#scudapHudLayer .hud-window-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '#scudapHudLayer .hud-window-grip{flex:none;color:#71839a;font-size:12px;letter-spacing:0}',
    '#scudapHudLayer .hud-widget-value{display:block;min-width:0;color:#fff;font-size:clamp(13px,6cqi,20px);font-weight:800;line-height:1.2;overflow-wrap:anywhere}',
    '#scudapHudLayer .hud-widget-detail{display:block;margin-top:4px;color:#b5c4d5;font-size:10px;line-height:1.35;overflow-wrap:anywhere}',
    '#scudapHudLayer .hud-metric-row{display:flex;align-items:center;gap:7px;min-width:0}',
    '#scudapHudLayer .hud-metric-icon{flex:none;font-size:clamp(17px,9cqi,25px);line-height:1;color:#f4f7fb}',
    '#scudapHudLayer .hud-overtake-icon{font-family:Arial,sans-serif;font-weight:900;font-size:clamp(23px,12cqi,31px);line-height:.9;color:var(--hud-accent)}',
    '#scudapHudLayer .hud-live-indicator{display:inline-flex;align-items:center;gap:7px;color:#ff2638;font-size:clamp(17px,10cqi,25px);font-weight:900;letter-spacing:.06em;line-height:1}',
    '#scudapHudLayer .hud-live-indicator[hidden]{display:none}',
    '#scudapHudLayer .hud-live-dot{width:11px;height:11px;flex:none;box-sizing:border-box;border:1.5px solid #000;border-radius:50%;background:#f21f32;box-shadow:0 0 0 1px #000}',
    '#scudapHudLayer .hud-live-text{color:#f21f32;-webkit-text-stroke:1px #000;text-shadow:1px 1px 0 #000,-1px -1px 0 #000,1px -1px 0 #000,-1px 1px 0 #000}',
    '#scudapHudLayer .hud-check-list{display:grid;gap:7px;margin-top:8px;min-width:0}',
    '#scudapHudLayer .hud-check{min-width:0;padding:6px 7px;border:1px solid #ffffff18;border-radius:5px;background:#ffffff0b;overflow:hidden;transition:opacity .2s,transform .2s,max-height .2s,padding .2s}',
    '#scudapHudLayer .hud-check.fading{opacity:0;transform:translateY(4px);max-height:0;padding-top:0;padding-bottom:0;border-width:0}',
    '#scudapHudLayer .hud-check-top{display:flex;justify-content:space-between;gap:8px;color:#e7eef8;font-size:10px;min-width:0}',
    '#scudapHudLayer .hud-check-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '#scudapHudLayer .hud-check-count{flex:none;color:var(--hud-accent);white-space:nowrap}',
    '#scudapHudLayer .hud-check-meter{height:5px;margin-top:5px;border-radius:5px;background:#05090f;overflow:hidden}',
    '#scudapHudLayer .hud-check-meter span{display:block;height:100%;background:linear-gradient(90deg,var(--hud-primary),var(--hud-accent));transition:width .2s}',
    '#scudapHudLayer .hud-empty{color:#aeb8c5;font-size:10px;padding:6px}',
    '#scudapHudLayer .scud-hud-window[data-density="compact"] .hud-widget-detail{display:none}',
    '#scudapHudLayer .scud-hud-window[data-density="compact"] .hud-window-head{margin-bottom:2px}',
    '#scudapHudLayer .scud-hud-window[data-density="tiny"]{padding:5px 6px}',
    '#scudapHudLayer .scud-hud-window[data-density="tiny"] .hud-window-head{font-size:8px;min-height:14px}',
    '#scudapHudLayer .scud-hud-window[data-density="tiny"] .hud-window-grip{display:none}',
    '#scudapHudLayer .scud-hud-window[data-density="tiny"] .hud-check-label{font-size:9px}',
    '.scud-hud-settings{margin-top:10px}',
    '.scud-hud-settings .toggle-row{display:flex;align-items:center;gap:8px;margin:7px 0;color:#d7dee8}',
    '.scud-hud-settings input{accent-color:#3478e5}',
    '.scud-hud-settings .hud-color-fields{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
    '.scud-hud-settings input[type="color"]{height:36px;padding:3px;cursor:pointer}',
    '.scud-hud-settings .hud-widget-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 12px;margin:5px 0 10px}',
    '.scud-hud-settings .hud-widget-option{font-size:11px}',
    '.scud-hud-settings .hud-reset-row{margin-top:8px}'
  ].join('');
  root.appendChild(style);

  const hudLayer = document.createElement('div');
  hudLayer.id = 'scudapHudLayer';
  const apPanel = root.querySelector('.panel');
  const menuDialog = document.getElementById('menuDialog');

  function visibleRect(element) {
    if (!element || !element.isConnected || element.hidden) return null;
    const style = window.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return null;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return rect;
  }

  function rectsOverlap(a, b) {
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  }

  function blockingRects() {
    const rects = [];
    const menuRect = visibleRect(menuDialog);
    if (menuRect) rects.push(menuRect);

    // Cover any other native or accessible modal, such as a separate settings
    // dialog, without treating the full-screen launcher backdrop as UI.
    for (const element of document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"]')) {
      if (element === menuDialog || element.closest('#scudap-host')) continue;
      const rect = visibleRect(element);
      if (rect) rects.push(rect);
    }

    const apRect = visibleRect(apPanel);
    if (apRect) rects.push(apRect);
    return rects;
  }

  function widgetRect(node) {
    if (!node.hidden) {
      const current = node.getBoundingClientRect();
      if (current.width > 0 && current.height > 0) return current;
    }
    // A hidden element reports a zero-sized rectangle. Keep using its saved
    // footprint so the next visibility pass cannot immediately reveal it.
    const saved = geometry[node.dataset.widget] || defaultGeometry(node.dataset.widget);
    const { x, y, width, height } = widgetBounds(saved, node);
    return { left: x, top: y, right: x + width, bottom: y + height };
  }

  function syncHudVisibility() {
    const active = enabled.checked;
    const blockers = active ? blockingRects() : [];
    for (const node of widgetNodes.values()) {
      const shouldHide = !active || blockers.some(blocker => rectsOverlap(widgetRect(node), blocker));
      if (node.hidden !== shouldHide) node.hidden = shouldHide;
    }
  }

  let hudVisibilityFrame = 0;
  function scheduleHudVisibility() {
    if (!enabled.checked || hudVisibilityFrame) return;
    hudVisibilityFrame = window.requestAnimationFrame(() => {
      hudVisibilityFrame = 0;
      syncHudVisibility();
    });
  }
  hudLayer.setAttribute('aria-live', 'polite');
  root.appendChild(hudLayer);

  const settings = document.createElement('section');
  settings.className = 'info-card scud-hud-settings';
  settings.innerHTML = '<div class="card-heading"><h4>Race HUD</h4><span>LOCAL SETTINGS</span></div>' +
    '<label class="toggle-row"><input id="hudEnabled" type="checkbox"> Show race HUD</label>' +
    '<label class="toggle-row"><input id="hudSound" type="checkbox"> Play sounds for important events</label>' +
    '<label class="toggle-row"><input id="hudQuiet" type="checkbox"> Hide low-priority notifications</label>' +
    '<label class="toggle-row"><input id="hudTransparent" type="checkbox"> Transparent HUD backgrounds</label>' +
    '<label>HUD opacity<input id="hudOpacity" type="range" min="35" max="100" step="5" value="92"></label>' +
    '<label>HUD colors<select id="hudColorScheme"><option value="scud">Scud Race</option><option value="custom">Custom</option></select></label>' +
    '<div class="hud-color-fields" id="hudColorFields"><label>Primary color<input id="hudPrimaryColor" type="color" value="#3478e5"></label>' +
    '<label>Accent color<input id="hudAccentColor" type="color" value="#f28b32"></label></div>' +
    '<label>Closest checks to show (1–5)<input id="hudCheckCount" type="number" min="1" max="5" step="1" value="3"></label>' +
    '<h5>Visible HUD windows</h5><div class="hud-widget-options" id="hudWidgetOptions"></div>' +
    '<div class="row hud-reset-row"><button class="btn sec small" id="hudResetLayout" type="button">Reset window positions and sizes</button></div>' +
    '<small class="muted">Each window can be dragged by its title bar and resized from its lower-right corner. Window layout, colors and visibility are saved on this computer.</small>';
  statsTab.appendChild(settings);

  const $ = id => settings.querySelector('#' + id);
  const enabled = $('hudEnabled');
  const sound = $('hudSound');
  const quiet = $('hudQuiet');
  const transparent = $('hudTransparent');
  const opacity = $('hudOpacity');
  const colorScheme = $('hudColorScheme');
  const primaryColor = $('hudPrimaryColor');
  const accentColor = $('hudAccentColor');
  const colorFields = $('hudColorFields');
  const checkCount = $('hudCheckCount');
  const widgetOptions = $('hudWidgetOptions');

  let colors = { mode: 'scud', primary: '#3478e5', accent: '#f28b32' };
  try {
    const stored = JSON.parse(LS.getItem('scudap.hud.colors') || 'null');
    if (stored && typeof stored === 'object') {
      if (['scud', 'custom'].includes(stored.mode)) colors.mode = stored.mode;
      if (validHex(stored.primary)) colors.primary = stored.primary;
      if (validHex(stored.accent)) colors.accent = stored.accent;
    }
  } catch (_) {
    // Ignore an invalid local palette.
  }

  enabled.checked = LS.getItem('scudap.hud.enabled') === 'on';
  sound.checked = LS.getItem('scudap.notify.sound') === 'on';
  quiet.checked = LS.getItem('scudap.notify.quiet') === 'on';
  transparent.checked = LS.getItem('scudap.hud.transparent') === 'on';
  opacity.value = String(clamp(Number(LS.getItem('scudap.hud.opacity')) || 92, 35, 100));
  checkCount.value = String(clamp(Number(LS.getItem('scudap.hud.checkCount')) || 3, 1, 5));
  colorScheme.value = colors.mode;
  primaryColor.value = colors.primary;
  accentColor.value = colors.accent;

  function saveWidgetIds() {
    LS.setItem('scudap.hud.widgets', JSON.stringify(widgetIds));
  }

  function saveGeometry() {
    LS.setItem('scudap.hud.widgetGeometry', JSON.stringify(geometry));
  }
  let geometrySaveTimer = 0;
  function scheduleGeometrySave() {
    if (geometrySaveTimer) window.clearTimeout(geometrySaveTimer);
    geometrySaveTimer = window.setTimeout(() => {
      geometrySaveTimer = 0;
      saveGeometry();
    }, 180);
  }

  function widgetBounds(saved, node) {
    return layout.fit(saved, window, transparent.checked ? node._contentHeight : 0);
  }

  function placeWidget(id, node) {
    if (!geometry[id]) geometry[id] = layout.remember(defaultGeometry(id), window);
    const rect = widgetBounds(geometry[id], node);
    node.style.left = rect.x + 'px';
    node.style.top = rect.y + 'px';
    node.style.width = rect.width + 'px';
    node.style.height = rect.height + 'px';
  }

  function applyColors(save) {
    colors.mode = colorScheme.value === 'custom' ? 'custom' : 'scud';
    if (validHex(primaryColor.value)) colors.primary = primaryColor.value;
    if (validHex(accentColor.value)) colors.accent = accentColor.value;
    hudLayer.style.setProperty('--hud-primary', colors.mode === 'custom' ? colors.primary : '#3478e5');
    hudLayer.style.setProperty('--hud-accent', colors.mode === 'custom' ? colors.accent : '#f28b32');
    colorFields.hidden = colors.mode !== 'custom';
    if (save) LS.setItem('scudap.hud.colors', JSON.stringify(colors));
  }

  function applyTransparency(save) {
    hudLayer.dataset.transparent = transparent.checked ? 'true' : 'false';
    for (const [id, node] of widgetNodes) placeWidget(id, node);
    scheduleHudVisibility();
    if (save) LS.setItem('scudap.hud.transparent', transparent.checked ? 'on' : 'off');
  }

  function applyOpacity(save) {
    const value = String(clamp(Number(opacity.value) || 92, 35, 100));
    opacity.value = value;
    for (const node of widgetNodes.values()) node.style.opacity = String(Number(value) / 100);
    if (save) LS.setItem('scudap.hud.opacity', value);
  }

  function makeWidgetOption(id) {
    const label = document.createElement('label');
    label.className = 'toggle-row hud-widget-option';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = 'hudWidget_' + id;
    input.checked = widgetIds.includes(id);
    const text = document.createElement('span');
    text.textContent = widgetInfo[id].title;
    label.append(input, text);
    widgetOptions.appendChild(label);
    widgetInputs.set(id, input);
    input.addEventListener('change', () => {
      if (input.checked && !widgetIds.includes(id)) widgetIds.push(id);
      if (!input.checked) widgetIds = widgetIds.filter(widget => widget !== id);
      widgetIds = widgetOrder.filter(widget => widgetIds.includes(widget));
      saveWidgetIds();
      syncWidgets();
      render();
    });
  }

  for (const id of widgetOrder) makeWidgetOption(id);

  function createWidget(id) {
    const node = document.createElement('section');
    node.className = 'scud-hud-window';
    node.dataset.widget = id;
    node.setAttribute('role', 'status');
    node.setAttribute('aria-label', widgetInfo[id].title);

    const head = document.createElement('header');
    head.className = 'hud-window-head';
    const title = document.createElement('span');
    title.className = 'hud-window-title';
    title.textContent = widgetInfo[id].title;
    const grip = document.createElement('span');
    grip.className = 'hud-window-grip';
    grip.textContent = '⠿';
    grip.setAttribute('aria-hidden', 'true');
    head.append(title, grip);

    const body = document.createElement('div');
    body.className = 'hud-widget-body';

    if (id === 'live') {
      const indicator = document.createElement('div');
      indicator.className = 'hud-live-indicator';
      indicator.hidden = true;
      const dot = document.createElement('span');
      dot.className = 'hud-live-dot';
      dot.setAttribute('aria-hidden', 'true');
      const text = document.createElement('span');
      text.className = 'hud-live-text';
      text.textContent = 'LIVE';
      indicator.append(dot, text);
      const value = document.createElement('strong');
      value.className = 'hud-widget-value';
      value.textContent = 'Waiting for race';
      const detail = document.createElement('small');
      detail.className = 'hud-widget-detail';
      body.append(indicator, value, detail);
    } else if (id === 'checks') {
      const value = document.createElement('strong');
      value.className = 'hud-widget-value';
      value.textContent = '—';
      const detail = document.createElement('small');
      detail.className = 'hud-widget-detail';
      detail.textContent = widgetInfo[id].detail;
      const list = document.createElement('div');
      list.className = 'hud-check-list';
      body.append(value, detail, list);
    } else if (id === 'goal' || id === 'overtakes') {
      const row = document.createElement('div');
      row.className = 'hud-metric-row';
      const icon = document.createElement('span');
      icon.className = id === 'overtakes' ? 'hud-metric-icon hud-overtake-icon' : 'hud-metric-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = id === 'goal' ? '🏆' : '↗';
      const value = document.createElement('strong');
      value.className = 'hud-widget-value';
      row.append(icon, value);
      const detail = document.createElement('small');
      detail.className = 'hud-widget-detail';
      body.append(row, detail);
    } else {
      const value = document.createElement('strong');
      value.className = 'hud-widget-value';
      const detail = document.createElement('small');
      detail.className = 'hud-widget-detail';
      body.append(value, detail);
    }

    node.append(head, body);
    node.style.opacity = String(Number(opacity.value) / 100);
    node.style.zIndex = String(++zIndex);

    let drag = null;
    head.addEventListener('pointerdown', event => {
      if (event.button !== 0 || event.target.closest('button')) return;
      node.classList.add('is-manipulating');
      const rect = node.getBoundingClientRect();
      drag = { pointerId: event.pointerId, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };
      node.style.zIndex = String(++zIndex);
      head.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    head.addEventListener('pointermove', event => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      const rect = layout.fit({
        x: event.clientX - drag.offsetX,
        y: event.clientY - drag.offsetY,
        width: node.getBoundingClientRect().width,
        height: geometry[id].height,
      }, window);
      node.style.left = rect.x + 'px';
      node.style.top = rect.y + 'px';
      geometry[id] = layout.remember(rect, window);
    });
    const stopDrag = event => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      drag = null;
      node.classList.remove('is-manipulating');
      saveGeometry();
    };
    head.addEventListener('pointerup', stopDrag);
    head.addEventListener('pointercancel', stopDrag);
    node.addEventListener('pointerdown', event => {
      const rect = node.getBoundingClientRect();
      if (event.clientX >= rect.right - 24 && event.clientY >= rect.bottom - 24) {
        node.classList.add('is-manipulating');
      }
    }, true);
    node.addEventListener('pointerup', () => node.classList.remove('is-manipulating'));
    node.addEventListener('pointercancel', () => node.classList.remove('is-manipulating'));

    if (typeof ResizeObserver === 'function') {
      // Only measure when content changes. Keep automatic growth out of saved sizes.
      let fitFrame = 0;
      const observer = new ResizeObserver(entries => {
        for (const entry of entries) {
          if (entry.target !== node) continue;
          const rect = entry.target.getBoundingClientRect();
          const width = Math.round(rect.width);
          const height = Math.round(rect.height);
          entry.target.dataset.density = width < 138 ? 'tiny' : width < 190 ? 'compact' : 'normal';
          if (width > 0 && height > 0) {
            // CSS resize changes the inline size. A viewport clamp is temporary.
            const expected = widgetBounds(geometry[id], node);
            if (width !== Math.round(expected.width) || height !== Math.round(expected.height)) {
              const savedHeight = height === expected.height ? geometry[id].height : height;
              geometry[id] = layout.remember({ x: rect.left, y: rect.top, width, height: savedHeight }, window);
              scheduleGeometrySave();
            }
            scheduleHudVisibility();
          }
        }
        if (transparent.checked && !fitFrame) fitFrame = requestAnimationFrame(fitContent);
      });
      // Defer changes to the observed panel to avoid ResizeObserver feedback.
      function fitContent() {
        fitFrame = 0;
        if (!node.isConnected || !transparent.checked || node.hidden || !node.clientHeight) return;
        const css = getComputedStyle(node);
        const inset = ['paddingTop','paddingBottom','borderTopWidth','borderBottomWidth']
          .reduce((total, key) => total + parseFloat(css[key]), 0);
        node._contentHeight = Math.ceil(inset + head.getBoundingClientRect().height +
          parseFloat(getComputedStyle(head).marginBottom) + body.getBoundingClientRect().height);
        const bounds = widgetBounds(geometry[id], node);
        if (bounds.height !== parseFloat(node.style.height) || bounds.y !== parseFloat(node.style.top)) {
          node.style.height = bounds.height + 'px';
          node.style.top = bounds.y + 'px';
          scheduleHudVisibility();
        }
      }
      observer.observe(head);
      observer.observe(body);
      observer.observe(node);
      node._scudHudResizeObserver = observer;
    }
    return node;
  }

  function syncWidgets() {
    const active = new Set(widgetIds);
    for (const [id, node] of widgetNodes) {
      if (!active.has(id)) {
        node._scudHudResizeObserver?.disconnect();
        node.remove();
        widgetNodes.delete(id);
      }
    }
    for (const id of widgetIds) {
      const node = widgetNodes.get(id) || createWidget(id);
      widgetNodes.set(id, node);
      placeWidget(id, node);
      if (node.parentNode !== hudLayer) hudLayer.appendChild(node);
      node.hidden = false;
    }
    syncHudVisibility();
    for (const [id, input] of widgetInputs) input.checked = active.has(id);
    saveWidgetIds();
    saveGeometry();
  }

  function resetGeometry() {
    geometry = {};
    for (const [id, node] of widgetNodes) {
      placeWidget(id, node);
      node.style.zIndex = String(++zIndex);
    }
    saveGeometry();
    syncHudVisibility();
  }

  $('hudResetLayout').addEventListener('click', resetGeometry);
  enabled.addEventListener('change', () => {
    LS.setItem('scudap.hud.enabled', enabled.checked ? 'on' : 'off');
    syncHudVisibility();
    render();
  });
  sound.addEventListener('change', () => LS.setItem('scudap.notify.sound', sound.checked ? 'on' : 'off'));
  quiet.addEventListener('change', () => LS.setItem('scudap.notify.quiet', quiet.checked ? 'on' : 'off'));
  transparent.addEventListener('change', () => applyTransparency(true));
  opacity.addEventListener('input', () => applyOpacity(true));
  colorScheme.addEventListener('change', () => applyColors(true));
  primaryColor.addEventListener('input', () => applyColors(true));
  accentColor.addEventListener('input', () => applyColors(true));
  checkCount.addEventListener('change', () => {
    checkCount.value = String(clamp(Math.floor(Number(checkCount.value) || 3), 1, 5));
    LS.setItem('scudap.hud.checkCount', checkCount.value);
    render();
  });

  function refreshHudSettings() {
    enabled.checked = LS.getItem('scudap.hud.enabled') === 'on';
    sound.checked = LS.getItem('scudap.notify.sound') === 'on';
    quiet.checked = LS.getItem('scudap.notify.quiet') === 'on';
    transparent.checked = LS.getItem('scudap.hud.transparent') === 'on';
    opacity.value = String(clamp(Number(LS.getItem('scudap.hud.opacity')) || 92, 35, 100));
    checkCount.value = String(clamp(Number(LS.getItem('scudap.hud.checkCount')) || 3, 1, 5));
    try {
      const stored = JSON.parse(LS.getItem('scudap.hud.colors') || 'null');
      if (stored && typeof stored === 'object') {
        if (['scud', 'custom'].includes(stored.mode)) colors.mode = stored.mode;
        if (validHex(stored.primary)) colors.primary = stored.primary;
        if (validHex(stored.accent)) colors.accent = stored.accent;
      }
    } catch (_) {
      // Keep the current valid palette.
    }
    colorScheme.value = colors.mode;
    primaryColor.value = colors.primary;
    accentColor.value = colors.accent;
    widgetIds = readWidgetIds();
    geometry = readGeometry();
    for (const [id, input] of widgetInputs) input.checked = widgetIds.includes(id);
    applyColors(false);
    applyTransparency(false);
    applyOpacity(false);
    syncWidgets();
    syncHudVisibility();
    render();
  }
  AP.refreshHudSettings = refreshHudSettings;

  function beep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const audioContext = new Ctx();
      if (audioContext.state === 'suspended') audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 740;
      gain.gain.setValueAtTime(.0001, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(.07, audioContext.currentTime + .015);
      gain.gain.exponentialRampToValueAtTime(.0001, audioContext.currentTime + .14);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + .15);
    } catch (_) {
      // Audio is optional.
    }
  }

  const originalToast = AP.ui && AP.ui.toast;
  if (typeof originalToast === 'function' && !AP.ui.__priorityToast) {
    AP.ui.toast = function (text, kind) {
      const important = ['goal', 'death', 'unlock', 'warn'].includes(kind);
      if (LS.getItem('scudap.notify.quiet') === 'on' && !important && kind === 'info') return;
      if (LS.getItem('scudap.notify.sound') === 'on' && important) beep();
      return originalToast.call(AP.ui, text, kind);
    };
    AP.ui.__priorityToast = true;
  }

  function updateText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  function milestoneCandidates() {
    const data = client.slotData || {};
    const shared = client.getSharedProgress ? client.getSharedProgress() : { totals: {} };
    const totals = shared.totals || {};
    const checked = client.checked || new Set();
    const missing = client.missing || new Set();
    const D = window.ScudAPData;
    const rows = [];
    const add = (kind, values, nameFor, label) => {
      if (!Array.isArray(values)) return;
      const current = Math.max(0, Number(totals[kind]) || 0);
      for (const entry of values) {
        const target = Number(entry);
        if (!Number.isInteger(target) || target < 1) continue;
        const name = nameFor(target);
        const id = client.locationId(name);
        if (id === undefined || checked.has(id) || !missing.has(id)) continue;
        rows.push({ key: kind + ':' + target, name, label, current, target, ratio: Math.min(1, current / target) });
      }
    };
    add('overtakes', data.overtake_milestones, D.locOvertakes, 'Overtakes');
    add('laps', data.lap_milestones, D.locLaps, 'Laps');
    add('races', data.finish_race_milestones, D.locRaces, 'Races');
    return rows.sort((a, b) => b.ratio - a.ratio || (a.target - a.current) - (b.target - b.current));
  }

  function renderCheckWidget(node) {
    const rows = milestoneCandidates().slice(0, Number(checkCount.value) || 3);
    const list = node.querySelector('.hud-check-list');
    const value = node.querySelector('.hud-widget-value');
    const detail = node.querySelector('.hud-widget-detail');
    updateText(value, rows.length ? rows.length + ' closest milestones' : 'No remaining milestones');
    updateText(detail, 'Showing up to ' + (Number(checkCount.value) || 3) + ' upcoming checks');
    const desired = new Set(rows.map(row => row.key));
    const existing = new Map(Array.from(list.children).map(child => [child.dataset.key, child]));
    for (const [key, child] of existing) {
      if (!desired.has(key) && !child.classList.contains('fading')) {
        child.classList.add('fading');
        setTimeout(() => { if (child.classList.contains('fading')) child.remove(); }, 240);
      }
    }
    for (const row of rows) {
      let item = existing.get(row.key);
      if (!item) {
        item = document.createElement('div');
        item.className = 'hud-check';
        item.dataset.key = row.key;
        const top = document.createElement('div');
        top.className = 'hud-check-top';
        const label = document.createElement('span');
        label.className = 'hud-check-label';
        const count = document.createElement('strong');
        count.className = 'hud-check-count';
        top.append(label, count);
        const meter = document.createElement('div');
        meter.className = 'hud-check-meter';
        const bar = document.createElement('span');
        meter.appendChild(bar);
        item.append(top, meter);
        list.appendChild(item);
      } else if (item.classList.contains('fading')) {
        item.classList.remove('fading');
      }
      updateText(item.querySelector('.hud-check-label'), row.label + ' · ' + row.name);
      updateText(item.querySelector('.hud-check-count'), row.current + '/' + row.target);
      const bar = item.querySelector('.hud-check-meter span');
      const width = (row.ratio * 100) + '%';
      if (bar.style.width !== width) bar.style.width = width;
    }
    if (!rows.length && !list.querySelector('.hud-empty')) {
      const empty = document.createElement('div');
      empty.className = 'hud-empty';
      empty.textContent = client.isConnected ? 'All available milestones are checked.' : 'Connect to Archipelago to see checks.';
      list.appendChild(empty);
    } else if (rows.length) {
      list.querySelector('.hud-empty')?.remove();
    }
  }

  function render() {
    if (!enabled.checked) return;
    const game = AP.game;
    const race = game.race;
    let goal = { text: client.isConnected ? 'Goal progress unavailable' : 'Not connected', detail: 'Archipelago objective' };
    if (widgetNodes.has('goal') && client.isConnected && typeof game.goalProgress === 'function') {
      try { goal = game.goalProgress() || goal; } catch (_) { /* Keep the fallback. */ }
    }
    const recording = !!(race && race.valid && client.isConnected);
    const values = {
      overtakes: [race ? String(Number(race.overtakes) || 0) : '0', 'Overtakes in this race'],
      goal: [goal.text || '—', goal.detail || 'Archipelago objective'],
    };

    for (const id of widgetIds) {
      const node = widgetNodes.get(id);
      if (!node) continue;
      if (id === 'checks') {
        renderCheckWidget(node);
      } else if (id === 'live') {
        const indicator = node.querySelector('.hud-live-indicator');
        const value = node.querySelector('.hud-widget-value');
        const detail = node.querySelector('.hud-widget-detail');
        if (indicator.hidden !== !recording) indicator.hidden = !recording;
        if (value.hidden !== recording) value.hidden = recording;
        updateText(value, !race ? 'Waiting for race' : !client.isConnected ? 'Not connected' : !race.valid ? 'Not counted' : '');
        updateText(detail, recording
          ? (race.variant || 'Scud Race Plus') + ' · being recorded for Archipelago'
          : race && !race.valid ? (race.blocked || 'This race does not count for the seed.') : 'Starts when a valid connected race begins');
      } else {
        const value = node.querySelector('.hud-widget-value');
        const detail = node.querySelector('.hud-widget-detail');
        const pair = values[id] || ['—', ''];
        updateText(value, pair[0]);
        updateText(detail, pair[1]);
      }
    }
  }

  $('hudEnabled').checked = enabled.checked;
  applyColors(false);
  applyTransparency(false);
  applyOpacity(false);
  syncWidgets();
  syncHudVisibility();

  // Track the launcher and modal states without polling every 250 ms.
  const menuOverlay = document.getElementById('overlay');
  const menuObserver = new MutationObserver(records => {
    if (!enabled.checked) return;
    const relevant = records.some(({ target }) => {
      if (menuOverlay && (target === menuOverlay || menuOverlay.contains(target))) return true;
      if (menuDialog && (target === menuDialog || menuDialog.contains(target))) return true;
      return !!(target.matches?.('dialog, [role="dialog"], #restartNotice, #errorNotice')
        || target.closest?.('dialog[open], [role="dialog"][aria-modal="true"]'));
    });
    if (relevant) scheduleHudVisibility();
  });
  menuObserver.observe(document.documentElement, {
    attributes: true,
    subtree: true,
    attributeFilter: ['class', 'style', 'hidden', 'open', 'aria-hidden'],
  });
  if (apPanel) {
    new MutationObserver(scheduleHudVisibility).observe(apPanel, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    });
  }
  if (typeof ResizeObserver === 'function') {
    const blockerResizeObserver = new ResizeObserver(scheduleHudVisibility);
    if (menuDialog) blockerResizeObserver.observe(menuDialog);
    if (menuOverlay) blockerResizeObserver.observe(menuOverlay);
    if (apPanel) blockerResizeObserver.observe(apPanel);
  }
  for (const target of [menuOverlay, menuDialog, apPanel].filter(Boolean)) {
    target.addEventListener('transitionrun', scheduleHudVisibility, true);
    target.addEventListener('transitionend', scheduleHudVisibility, true);
    target.addEventListener('animationstart', scheduleHudVisibility, true);
    target.addEventListener('animationend', scheduleHudVisibility, true);
  }

  window.addEventListener('resize', () => {
    for (const [id, node] of widgetNodes) placeWidget(id, node);
    scheduleHudVisibility();
  });

  client.on('status', render);
  client.on('connected', render);
  client.on('checked', render);
  client.on('items', render);
  client.on('progress', render);
  // The HUD is informational; event-driven updates handle state changes, while
  // this slower fallback catches game-memory changes without busy-looping layout.
  setInterval(render, 1000);
  render();
})();

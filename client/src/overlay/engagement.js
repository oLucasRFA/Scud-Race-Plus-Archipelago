'use strict';
(() => {
  const AP = window.ScudAP;
  const host = document.getElementById('scudap-host');
  const root = host && host.shadowRoot;
  const tab = root && root.querySelector('.tab[data-tab="stats"]');
  const panel = root && root.querySelector('.panel');
  if (!AP || !tab || !panel || !AP.client) return;
  const client = AP.client;
  const style = document.createElement('style');
  style.textContent = [
    '.checks-overview{margin:5px 0 13px;padding:10px 11px;border:1px solid #3d5f8c;border-radius:5px;background:linear-gradient(110deg,#172a43,#101923)}',
    '.checks-overview-row{display:flex;justify-content:space-between;gap:10px;color:#dce9fa;font-size:11px;font-weight:700}',
    '.checks-overview strong{color:#8bc3ff;font-size:15px}',
    '.checks-progress{height:6px;margin-top:8px;overflow:hidden;border-radius:6px;background:#080e17}',
    '.checks-progress span{display:block;height:100%;background:linear-gradient(90deg,#3986e8,#55d3a0);transition:width .2s}',
    '.checks-section{margin:7px 0;border:1px solid #384451;border-radius:5px;overflow:hidden;background:#111820}',
    '.checks-section summary{display:flex;align-items:center;gap:8px;padding:10px;cursor:pointer;list-style:none;color:#edf3fa;font-weight:700;font-size:11px}',
    '.checks-section summary::-webkit-details-marker{display:none}',
    '.checks-section summary:before{content:"›";color:var(--section-color,#78aef1);font-size:18px;line-height:10px;transition:transform .15s}',
    '.checks-section[open] summary:before{transform:rotate(90deg)}',
    '.checks-section summary .checks-count{margin-left:auto;color:var(--section-color,#9dbce5);font-variant-numeric:tabular-nums}',
    '.checks-section summary .checks-mini{width:45px;height:5px;border-radius:5px;background:#080d13;overflow:hidden}',
    '.checks-section summary .checks-mini span{display:block;height:100%;background:var(--section-color,#78aef1)}',
    '.checks-section ul{list-style:none;margin:0;padding:0 9px 8px}',
    '.checks-section li{display:flex;align-items:flex-start;gap:8px;padding:6px 5px;border-top:1px solid #ffffff0d;color:#d3dce7;font-size:10px;line-height:1.4}',
    '.checks-state{flex:0 0 17px;width:17px;height:17px;display:grid;place-items:center;border-radius:5px;background:var(--section-bg,#1c3047);color:var(--section-color,#9ac7ff);font-size:10px}',
    '.checks-section li.complete{color:#96a5b5}.checks-section li.complete .checks-state{background:#183a31;color:#62d9a1}',
    '.checks-empty{padding:9px;color:#95a1af;font-size:10px}'
  ].join('');
  root.appendChild(style);
  const section = document.createElement('section');
  section.className = 'info-card';
  section.innerHTML = '<div class="card-heading"><h4>Checks</h4><span>ARCHIPELAGO LOCATIONS</span></div>' +
    '<p class="muted">Checked and remaining locations grouped by type. Open or close each section to keep the list compact.</p>' +
    '<div id="checksOverview" class="checks-overview"></div><div id="checksSections"></div>';
  tab.appendChild(section);
  const overview = section.querySelector('#checksOverview');
  const sections = section.querySelector('#checksSections');
  const groups = [
    { id: 'race-results', title: 'Race results', color: '#71b1ff', background: '#1b3553' },
    { id: 'vehicles', title: 'Cars and transmissions', color: '#e9b96a', background: '#40321e' },
    { id: 'milestones', title: 'Race milestones', color: '#61d6a4', background: '#193b31' },
    { id: 'other', title: 'Other checks', color: '#c19aff', background: '#35284b' },
  ];
  let refreshTimer = null;
  function category(name) {
    if (name.includes(': Finish the Race') || name.includes(': Top ') || name.includes(': 1st Place')) return 'race-results';
    if (name.startsWith('Finish a Race with ') || name.includes(': Finish with ')) return 'vehicles';
    if (/^(Overtake \d|Complete \d+ Laps|Finish \d+ Races?$)/.test(name)) return 'milestones';
    return 'other';
  }
  function render() {
    if (!client.isConnected) {
      overview.innerHTML = '<div class="checks-overview-row"><span>Connect to Archipelago</span><strong>—</strong></div>';
      sections.innerHTML = '<div class="checks-empty">Location progress appears here after connecting.</div>';
      return;
    }
    const checked = client.checked || new Set();
    const missing = client.missing || new Set();
    const records = [];
    for (const id of checked) records.push({ id, checked: true, name: client.locationName(id) });
    for (const id of missing) records.push({ id, checked: false, name: client.locationName(id) });
    const all = Array.from(new Map(records.map(record => [Number(record.id), record])).values());
    const done = all.filter(record => record.checked).length;
    const percent = all.length ? Math.round(done * 100 / all.length) : 0;
    overview.innerHTML = '<div class="checks-overview-row"><span>Completed locations</span><strong>' +
      done + ' / ' + all.length + ' · ' + percent + '%</strong></div>' +
      '<div class="checks-progress"><span style="width:' + percent + '%"></span></div>';
    const wasOpen = new Set(Array.from(sections.querySelectorAll('details[open]')).map(node => node.dataset.section));
    const byGroup = Object.fromEntries(groups.map(group => [group.id, []]));
    for (const record of all) byGroup[category(record.name)].push(record);
    sections.replaceChildren();
    for (const group of groups) {
      const list = byGroup[group.id].sort((a, b) => a.name.localeCompare(b.name));
      if (!list.length) continue;
      const complete = list.filter(record => record.checked).length;
      const progress = Math.round(complete * 100 / list.length);
      const details = document.createElement('details');
      details.className = 'checks-section';
      details.dataset.section = group.id;
      details.style.setProperty('--section-color', group.color);
      details.style.setProperty('--section-bg', group.background);
      details.open = wasOpen.has(group.id) || (!wasOpen.size && group.id === 'race-results');
      const summary = document.createElement('summary');
      summary.innerHTML = '<span>' + group.title + '</span><span class="checks-mini"><span style="width:' +
        progress + '%"></span></span><span class="checks-count">' + complete + '/' + list.length + '</span>';
      details.appendChild(summary);
      const ul = document.createElement('ul');
      for (const record of list) {
        const li = document.createElement('li');
        if (record.checked) li.className = 'complete';
        const marker = document.createElement('span');
        marker.className = 'checks-state';
        marker.textContent = record.checked ? '✓' : '○';
        const label = document.createElement('span');
        label.textContent = record.name;
        li.append(marker, label);
        ul.appendChild(li);
      }
      details.appendChild(ul);
      sections.appendChild(details);
    }
    if (!all.length) sections.innerHTML = '<div class="checks-empty">No locations were returned for this slot.</div>';
  }
  // The list depends on checked and missing locations, not on chat, inventory
  // or progress counters. Defer the DOM work until Stats is actually visible.
  const visible = () => panel.classList.contains('open') && tab.classList.contains('active');
  let dirty = true;
  function refresh() {
    if (!dirty || !visible()) return;
    render();
    dirty = false;
  }
  function schedule() {
    dirty = true;
    if (refreshTimer || !visible()) return;
    refreshTimer = setTimeout(() => { refreshTimer = null; refresh(); }, 150);
  }
  const observer = new MutationObserver(refresh);
  for (const node of [panel, tab]) observer.observe(node, { attributes: true, attributeFilter: ['class'] });
  for (const event of ['connected', 'disconnected', 'checked']) client.on(event, schedule);
  refresh();
})();

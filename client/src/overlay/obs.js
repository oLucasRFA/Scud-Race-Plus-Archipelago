'use strict';
(function mount() {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, {once:true});
    return;
  }
  if (location.hostname !== '127.0.0.1') return;
  const {client,game} = window.ScudAP;
  const tab = document.getElementById('scudap-host')?.shadowRoot.querySelector('.tab[data-tab="stats"]');
  if (!tab) return;
  const card = document.createElement('section');
  card.className = 'info-card';
  card.innerHTML = '<div class="card-heading"><h4>OBS</h4><span>LOCAL</span></div>' +
    '<label class="toggle-row"><input type="checkbox" id="obsEnabled"> Share live race and goal progress with OBS</label>' +
    '<input aria-label="OBS Browser Source URL" readonly><p class="muted"></p>';
  tab.appendChild(card);
  const toggle = card.querySelector('#obsEnabled');
  const status = card.querySelector('p');
  card.querySelector('[readonly]').value = location.origin + '/ap/obs.html';
  let timer, sending = false, repeat = false;
  async function publish() {
    if (sending) { repeat = true; return; }
    sending = true;
    try {
      const r = game.race;
      const data = toggle.checked && client.isConnected ? {
        course: r?.variant || 'Between races', car: [r?.car,r?.transmission].filter(Boolean).join(' · '),
        race: r ? (r.lastPosition ? 'P' + r.lastPosition + ' · ' : '') + r.completedLaps + ' laps · ' + r.overtakes + ' passes' : '',
        checks: client.checked.size + ' / ' + (client.checked.size + client.missing.size) + ' checks',
        goal: game.goalProgress().text,
      } : null;
      const response = await fetch('/obs.json', {method:'PUT', headers:{'X-ScudAP':'1'},
        body:JSON.stringify(data), signal:AbortSignal.timeout(2000)});
      if (!response.ok) throw Error();
      status.textContent = data ? 'Live on this computer' : toggle.checked ? 'Waiting for Archipelago' : 'Off';
    } catch { status.textContent = 'Local OBS connection unavailable'; }
    finally {
      sending = false;
      if (repeat) { repeat = false; publish(); }
    }
  }
  toggle.onchange = () => {
    clearInterval(timer);
    if (toggle.checked) timer = setInterval(publish, 1000);
    publish();
  };
  client.on('disconnected', () => { if (toggle.checked) publish(); });
})();

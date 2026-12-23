'use strict';
(function mount() {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, {once:true});
    return;
  }
  const {client, game} = window.ScudAP;
  const root = document.getElementById('scudap-host')?.shadowRoot;
  const tab = root?.querySelector('.tab[data-tab="stats"]');
  if (!tab) return;
  const card = document.createElement('section');
  card.className = 'info-card';
  card.innerHTML = '<div class="card-heading"><h4>Last race</h4></div><div style="white-space:pre-line;overflow-wrap:anywhere"></div>';
  card.hidden = true;
  tab.prepend(card);
  const popup = document.createElement('aside');
  popup.setAttribute('role', 'status');
  popup.style.cssText = 'position:fixed;top:7%;left:50%;transform:translateX(-50%);width:min(440px,85vw);' +
    'pointer-events:none;padding:12px;border-top:3px solid #ff9140;background:#092343f5;color:white;' +
    'font:600 14px/1.5 Arial,sans-serif;text-align:center;white-space:pre-line;overflow-wrap:anywhere;z-index:2147483645';
  popup.hidden = true;
  root.appendChild(popup);
  const recipients = new Map();
  let result, timer;
  function render() {
    if (!result) return;
    const {record:r, best, ids} = result;
    const title = 'P' + r.position + ' · ' + r.variant + ' · ' + r.car + ' · ' + (r.transmission || 'Any');
    const pb = !Number.isFinite(best) ? 'First result' :
      r.position < best ? 'Personal best (was P' + best + ')' : 'Best P' + best;
    const lines = [title, r.laps + ' laps · ' + r.overtakes + ' passes · ' + pb,
      ids.length + ' new checks · ' + client.checked.size + '/' + (client.checked.size + client.missing.size) +
      ' confirmed · ' + game.goalProgress().text];
    const timing = window.ScudAP.timing;
    if (timing.reliable(r)) {
      const previous = result.bestTime?.race.raceTicks;
      const diff = r.raceTicks - previous;
      const delta = !previous ? 'First time' : !diff ? 'Matched PB' :
        (diff < 0 ? 'New PB · −' : '+') + timing.format(Math.abs(diff));
      lines.push('Time ' + timing.format(r.raceTicks) + ' · ' + delta);
    }
    popup.textContent = lines.join('\n');
    if (r.lapTicks) lines.push('Laps · ' + r.lapTicks.map(timing.format).join(' · '));
    for (const id of ids) {
      const item = recipients.get(id);
      const destination = item ? ' → ' + client.playerName(item.receiving) + ' (' +
        client.itemName(item.id, client.gameOfPlayer(item.receiving)) + ')' : '';
      lines.push((client.checked.has(id) ? 'Confirmed · ' : 'Pending · ') + client.locationName(id) + destination);
    }
    card.lastElementChild.textContent = lines.join('\n');
    card.hidden = false;
  }
  client.on('queuedChecks', ids => {
    const race = game.race;
    if (!race?.valid) return;
    race.queuedChecks ||= new Set();
    for (const id of ids) race.queuedChecks.add(id);
  });
  client.on('print', ({data}) => {
    if (data?.type !== 'ItemSend' || data.item?.player !== client.slot || data.receiving == null) return;
    const id = data.item.location;
    if (!game.race?.queuedChecks?.has(id) && !result?.ids.includes(id)) return;
    recipients.set(id, {receiving:data.receiving, id:data.item.item});
    render();
  });
  client.on('raceResult', value => {
    result = value;
    render();
    clearTimeout(timer);
    popup.hidden = localStorage.getItem('scudap.notify.races') === 'off';
    timer = setTimeout(() => { popup.hidden = true; }, 8500);
  });
  client.on('raceStarted', () => { popup.hidden = true; });
  client.on('checked', render);
  client.on('items', render);
  client.on('disconnected', () => {
    clearTimeout(timer);
    result = null;
    recipients.clear();
    popup.hidden = card.hidden = true;
    card.lastElementChild.textContent = popup.textContent = '';
  });
})();

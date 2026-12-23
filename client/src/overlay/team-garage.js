'use strict';
(function mount() {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, {once:true});
    return;
  }
  const ap = window.ScudAP;
  const client = ap.client;
  const root = document.getElementById('scudap-host')?.shadowRoot;
  const tab = root?.querySelector('.tab[data-tab="items"]');
  if (!tab) return;
  const card = document.createElement('section');
  card.className = 'info-card';
  card.innerHTML = '<div class="card-heading"><h4>Team garage</h4><span>OPT IN</span></div>' +
    '<p>Share the car selected in the GT paint studio. Each slot can publish one paint code per car.</p>' +
    '<div class="row"><button class="btn" id="publishGT">Share selected car</button>' +
    '<button class="btn sec" id="removeGT">Unshare selected car</button>' +
    '<button class="btn sec" id="refreshGT">Refresh</button></div>' +
    '<select aria-label="Shared GT paint"></select><button class="btn" id="useGT">Apply to my car</button>' +
    '<p class="muted" role="status"></p>';
  tab.appendChild(card);
  const select = card.querySelector('select');
  const status = card.querySelector('[role="status"]');
  const key = () => client.isConnected && client.roomInfo?.seed_name
    ? 'scudrace_garage_' + client.roomInfo.seed_name + '_' + client.team : null;
  const paint = window.ScudAPPaint;
  const button = id => card.querySelector('#' + id + 'GT');
  function render(data) {
    const previous = select.value;
    select.replaceChildren();
    const slots = new Set([client.slot]);
    for (const p of client.players || []) {
      if (p.team === client.team && client.gameOfPlayer(p.slot) === window.ScudAPData.GAME_NAME) slots.add(p.slot);
    }
    for (const slot of slots) {
      for (let id = 0; id < 4; id++) {
        const code = data?.[slot + '_' + id];
        if (typeof code !== 'string' || code.length > 32 || paint.parsePaintCode(code)?.id !== id) continue;
        const name = client.playerName(slot) + ' · ' + window.ScudAPData.GT_CARS[id] + ' · ' + code.slice(7);
        select.add(new Option(name, code));
      }
    }
    if (Array.from(select.options).some(o => o.value === previous)) select.value = previous;
    button('use').disabled = select.hidden = !select.length;
    for (const id of ['publish','remove','refresh']) button(id).disabled = !key();
    status.textContent = !key() ? 'Connect to Archipelago to share paint.' :
      select.length ? select.length + ' shared designs' : 'No shared designs yet.';
  }
  function request() {
    if (key()) client.send({cmd:'Get', keys:[key()]});
  }
  function publish(remove) {
    if (!key() || !ap.garage) return;
    const code = ap.garage.currentCode();
    const {id} = paint.parsePaintCode(code);
    client.send({cmd:'Set', key:key(), default:{}, want_reply:true,
      operations:[{operation:'update', value:{[client.slot + '_' + id]:remove ? null : code}}]});
    status.textContent = 'Waiting for the server…';
  }
  button('refresh').onclick = request;
  button('publish').onclick = () => publish(false);
  button('remove').onclick = () => publish(true);
  button('use').onclick = () => {
    if (!key() || !select.value) return;
    status.textContent = ap.garage?.applyCode(select.value) ? 'Applied locally.' : 'Paint studio unavailable.';
  };
  client.on('retrieved', data => {
    const k = key();
    if (k && Object.hasOwn(data, k)) render(data[k]);
  });
  client.on('storageReply', p => { if (key() && p.key === key()) render(p.value); });
  client.on('connected', () => { render(); request(); });
  client.on('disconnected', () => render());
  render();
  request();
})();

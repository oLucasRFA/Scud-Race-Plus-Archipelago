'use strict';
(function () {
  const { game, client } = window.ScudAP;
  const D = window.ScudAPData;

  // Predict finish-dependent locations only. Lap and passing milestones depend
  // on driving, not the course/car/gearbox combination.
  game.recommendRace = function (mode = 'checks') {
    const slot = client.slotData;
    if (!client.isConnected || !slot) return null;
    const pending = client.readPendingChecks?.() || new Set();
    const direction = game.engineReverse();
    const progress = game.goalProgress();
    const counted = name => {
      const id = client.locationId(name);
      return client.checked.has(id) || pending.has(id);
    };
    const fb = slot.final_boss;
    const variants = slot.variants || slot.courses || [];
    const ready = fb && variants.filter(v => v !== fb.variant && client.checked.has(client.locationId(D.locFirst(v)))).length >= fb.wins_required;
    const candidates = [];
    for (const variant of variants) {
      const { course, reverse } = D.parseVariant(variant);
      if (!game.courseUnlocked(course, reverse)) continue;
      const restart = direction !== null && reverse !== direction && course !== D.SUPER_BEGINNER;
      for (const car of D.carsAllowedOn(course)) {
        if (!game.carUnlocked(car, course)) continue;
        for (const transmission of D.TRANSMISSIONS) {
          if (!game.transmissionUnlocked(transmission)) continue;
          let position = mode === 'easy' ? 40 : 1;
          let goal = 0;
          if (mode === 'goal' && !progress.done) {
            const newWin = !counted(D.locFirst(variant));
            switch (slot.goal) {
              case 'podium':
                position = Math.min(5, Math.max(1, Number(slot.podium_position) || 3));
                goal = Number(!counted(position === 1 ? D.locFirst(variant) : D.locTop(variant, position)));
                break;
              case 'final_boss':
                if (variant === fb?.variant) goal = ready && transmission === fb.transmission ? 2 : 0;
                else goal = Number(!ready && newWin);
                break;
              case 'win_count': case 'grand_slam': goal = Number(newWin); break;
              case 'win_all_courses': goal = Number(!reverse && newWin); break;
            }
          }
          const names = game.finishChecks(variant, car, transmission, position).filter(name => {
            const id = client.locationId(name);
            return client.missing.has(id) && !counted(name);
          });
          if (names.length || goal === 2) candidates.push({variant, car, transmission, position, names, restart, goal});
        }
      }
    }
    candidates.sort((a,b) => b.goal - a.goal || b.names.length - a.names.length ||
      Number(a.restart) - Number(b.restart) || Number(D.HIDDEN_VEHICLES.includes(a.car)) - Number(D.HIDDEN_VEHICLES.includes(b.car)));
    return candidates[0] || null;
  };

  function mount() {
    const root = document.getElementById('scudap-host')?.shadowRoot;
    const tab = root?.querySelector('.tab[data-tab="conn"]');
    if (!tab) return;
    const card = document.createElement('section');
    card.className = 'info-card';
    card.innerHTML = '<div class="card-heading"><h4>Race engineer</h4></div>' +
      '<select aria-label="Race strategy"><option value="checks">Most checks with a win</option>' +
      '<option value="goal">Goal progress</option><option value="easy">Just finish</option></select>' +
      '<p style="white-space:pre-line"></p><small class="muted"></small>';
    tab.appendChild(card);
    const select = card.querySelector('select');
    const panel = root.querySelector('.panel');
    const refresh = () => {
      if (!panel.classList.contains('open') || !tab.classList.contains('active')) return;
      const r = game.recommendRace(select.value);
      const target = r?.position === 40 ? 'Finish' : r?.position === 1 ? 'Win' : 'Top ' + r?.position;
      card.querySelector('p').textContent = r
        ? [r.variant, r.car + ' · ' + r.transmission, target + ' · ' + r.names.length + ' possible checks',
          r.restart ? 'Change direction and restart the arcade first.' : '', ...r.names].filter(Boolean).join('\n')
        : !client.isConnected ? 'Connect to Archipelago to get a suggestion.'
          : 'No matching finish checks. Try another strategy or work on milestones.';
      card.querySelector('small').textContent = client.isConnected ? game.goalProgress().text : '';
    };
    select.onchange = refresh;
    const watcher = new MutationObserver(refresh);
    for (const el of [panel, tab]) watcher.observe(el, {attributes:true, attributeFilter:['class']});
    for (const event of ['connected','disconnected','items','checked','progress','datapackage']) client.on(event, refresh);
    refresh();
  }
  if (typeof document === 'undefined' || !document.getElementById) return;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, {once:true});
  else mount();
})();

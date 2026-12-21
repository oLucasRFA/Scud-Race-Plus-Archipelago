'use strict';
(() => {
  const AP=window.ScudAP;
  const host=document.getElementById('scudap-host');
  const root=host&&host.shadowRoot;
  if(!AP||!root||!AP.game?.getDiagnostics)return;
  const tab=root.querySelector('.tab[data-tab="conn"]');
  if(!tab)return;
  const section=document.createElement('section');
  section.className='info-card';
  section.innerHTML='<div class="card-heading"><h4>Memory diagnostics</h4><span>LOCAL REPORT</span></div>' +
    '<div id="memoryDiagSummary" class="muted">Checking the configured memory map…</div>' +
    '<div class="row"><button class="btn sec" id="exportMemoryDiag" type="button">Export diagnostic report</button></div>' +
    '<small class="muted">The report contains memory-map offsets and connection metadata, but never the server password.</small>';
  tab.appendChild(section);

  const profiles = document.createElement('section');
  profiles.className = 'info-card';
  profiles.innerHTML = '<div class="card-heading"><h4>Memory map profiles</h4><span>VERSIONED MAPS</span></div>' +
    '<p class="muted">Save alternate RAM maps by name. Profiles are tied to an exact game revision and map version.</p>' +
    '<label>Profile name<input id="memoryProfileName" maxlength="40" placeholder="e.g. Alternate layout"></label>' +
    '<label>Saved profiles<select id="memoryProfileSelect"><option value="">Choose a profile</option></select></label>' +
    '<div class="row"><button class="btn" id="saveMemoryProfile" type="button">Save current map</button>' +
    '<button class="btn sec" id="loadMemoryProfile" type="button">Load profile</button>' +
    '<button class="btn sec" id="deleteMemoryProfile" type="button">Delete</button></div>' +
    '<div class="row"><button class="btn sec" id="exportMemoryProfiles" type="button">Export profiles</button>' +
    '<button class="btn sec" id="importMemoryProfiles" type="button">Import profiles</button>' +
    '<input id="memoryProfileFile" type="file" accept="application/json,.json" hidden></div>' +
    '<small class="muted" id="memoryProfileStatus">Up to 20 profiles are stored on this computer and included in Settings backup.</small>';
  tab.appendChild(profiles);

  const profileSelect = profiles.querySelector('#memoryProfileSelect');
  const profileStatus = profiles.querySelector('#memoryProfileStatus');
  let lastProfileSignature = null;
  function renderProfiles() {
    const entries = AP.game.getAddressProfiles ? AP.game.getAddressProfiles() : [];
    const selected = entries.some(item => item.name === profileSelect.value)
      ? profileSelect.value : AP.game.activeAddressProfile || '';
    const signature = JSON.stringify(entries);
    if (signature !== lastProfileSignature) {
      profileSelect.replaceChildren(new Option('Choose a profile', ''));
      for (const item of entries) {
        const option = new Option(item.name + ' · v' + item.version + ' · ' + item.gameRef.slice(0, 7)
          + (item.compatible ? '' : ' · incompatible build'), item.name);
        option.disabled = !item.compatible;
        profileSelect.add(option);
      }
      profileSelect.value = entries.some(item => item.name === selected) ? selected : '';
      lastProfileSignature = signature;
    }
    const chosen = entries.find(item => item.name === profileSelect.value);
    profiles.querySelector('#loadMemoryProfile').disabled = !chosen || !chosen.compatible;
    profiles.querySelector('#deleteMemoryProfile').disabled = !chosen;
    profileStatus.textContent = entries.length
      ? entries.length + ' / 20 profiles saved. Incompatible profiles are retained but cannot be loaded.'
      : 'No saved profiles. The bundled and regular user maps remain available.';
  }
  profileSelect.addEventListener('change', renderProfiles);
  profiles.querySelector('#saveMemoryProfile').addEventListener('click', async () => {
    try {
      await AP.game.saveAddressProfile(profiles.querySelector('#memoryProfileName').value.trim());
      renderProfiles();
      AP.ui?.toast('Memory profile saved.', 'success');
    } catch (error) { AP.ui?.toast('Could not save profile: ' + error.message, 'warn'); }
  });
  profiles.querySelector('#loadMemoryProfile').addEventListener('click', async () => {
    try {
      await AP.game.useAddressProfile(profileSelect.value);
      renderProfiles(); render();
      AP.ui?.toast('Memory profile loaded.', 'success');
    } catch (error) { AP.ui?.toast('Could not load profile: ' + error.message, 'warn'); }
  });
  profiles.querySelector('#deleteMemoryProfile').addEventListener('click', async () => {
    try {
      await AP.game.deleteAddressProfile(profileSelect.value);
      renderProfiles(); render();
      AP.ui?.toast('Memory profile deleted.', 'success');
    } catch (error) { AP.ui?.toast('Could not delete profile: ' + error.message, 'warn'); }
  });
  profiles.querySelector('#exportMemoryProfiles').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(AP.game.exportAddressProfiles(), null, 2)], {type:'application/json'});
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'scudrace-memory-profiles.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    AP.ui?.toast('Memory profiles exported.', 'success');
  });
  profiles.querySelector('#importMemoryProfiles').addEventListener('click', () => profiles.querySelector('#memoryProfileFile').click());
  profiles.querySelector('#memoryProfileFile').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 1000000) throw new Error('Profile file exceeds the 1 MB limit.');
      await AP.game.importAddressProfiles(JSON.parse(await file.text()));
      renderProfiles(); render();
      AP.ui?.toast('Memory profiles imported.', 'success');
    } catch (error) { AP.ui?.toast('Profile import failed: ' + error.message, 'warn'); }
    event.target.value = '';
  });

  function render(){
    const data=AP.game.getDiagnostics();
    const mapped=Object.values(data.fields||{}).filter(Boolean).length;
    const count=Object.keys(data.fields||{}).length;
    const caps=data.capabilities||{};
    section.querySelector('#memoryDiagSummary').textContent=
      'Map v'+(data.mapVersion||'?')+' · '+mapped+'/'+count+' memory fields mapped · RAM '+
      (data.memoryReady?'ready':'waiting')+' · Auto race detection '+(caps.autoRace?'available':'unavailable')+
      ' · '+data.mapSource;
  }
  section.querySelector('#exportMemoryDiag').addEventListener('click',()=>{
    const data=AP.game.getDiagnostics();
    data.exportedAt=new Date().toISOString();
    const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download='scudrace-memory-diagnostics.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
    AP.ui?.toast('Diagnostic report exported.','success');
  });
  AP.refreshDiagnostics = () => { render(); renderProfiles(); };
  AP.client.on('status',render);
  AP.client.on('connected',render);
  AP.client.on('disconnected',render);
  AP.game.memoryProfilesReady?.then(renderProfiles);
  setInterval(render, 1000);
  render(); renderProfiles();
})();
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
  AP.client.on('status',render);
  AP.client.on('connected',render);
  AP.client.on('disconnected',render);
  setInterval(render,1000);
  render();
})();
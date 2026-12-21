'use strict';
(() => {
  const AP=window.ScudAP;
  const host=document.getElementById('scudap-host');
  const root=host&&host.shadowRoot;
  const tab=root&&root.querySelector('.tab[data-tab="stats"]');
  if(!AP||!tab||!AP.game)return;

  const section=document.createElement('section');
  section.className='info-card';
  section.innerHTML='<div class="card-heading"><h4>Settings backup</h4><span>LOCAL CONFIGURATION</span></div>' +
    '<p class="muted">Export or restore interface preferences, DSU settings, GT paint colors, custom YAML presets and your memory map.</p>' +
    '<div class="row"><button class="btn sec" id="backupExport" type="button">Export backup</button>' +
    '<button class="btn sec" id="backupImport" type="button">Import backup</button>' +
    '<input id="backupFile" type="file" accept="application/json,.json" hidden></div>' +
    '<small class="muted">Passwords, server credentials, race progress, pending checks and synchronized history are never included. Some controller settings may take effect after restarting the client.</small>' +
    '<div id="backupStatus" class="muted" aria-live="polite"></div>';
  tab.appendChild(section);

  const allowedKeys=new Set([
    'scudap.notify.races','scudap.notify.items','scudap.notify.goals',
    'scudap.notify.sound','scudap.notify.quiet',
    'scudap.hud.enabled','scudap.hud.position','scudap.hud.size','scudap.hud.opacity','scudap.ui.theme',
    'scudap.motion.v1','scudap.customPresets.v1','scudap.addressProfiles.v1',
    'scudap.paint.0','scudap.paint.1','scudap.paint.2','scudap.paint.3',
  ]);
  const $=id=>section.querySelector('#backup'+id);
  function status(message,isError=false){$('Status').textContent=message;$('Status').style.color=isError?'#ef8d8d':'';}
  function capture() {
    const preferences={};
    for(const key of allowedKeys){
      const value=localStorage.getItem(key);
      if(value!==null)preferences[key]=value;
    }
    return {
      schema:1,
      application:'ScudRaceAP',
      exportedAt:new Date().toISOString(),
      preferences,
      memoryMap:AP.game.addresses ? JSON.parse(JSON.stringify(AP.game.addresses)) : null,
    };
  }
  function download(doc) {
    const url=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='scudrace-ap-settings-backup.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  function validatePreferences(value) {
    if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Preferences must be a JSON object.');
    const result={};
    for(const [key,raw] of Object.entries(value)){
      if(!allowedKeys.has(key)||typeof raw!=='string'||raw.length>100000)continue;
      if(key.startsWith('scudap.paint.')&&!/^#[0-9a-f]{6}$/i.test(raw))throw new Error('Invalid GT paint color in backup.');
      if(key.endsWith('.position')&&!['bottom-left','bottom-right','top-left','top-right'].includes(raw))throw new Error('Invalid HUD position.');
      if(key.endsWith('.size')&&!['0.85','1','1.15'].includes(raw))throw new Error('Invalid HUD size.');
      if(key.endsWith('.opacity')&&(!Number.isInteger(Number(raw))||Number(raw)<35||Number(raw)>100))throw new Error('Invalid HUD opacity.');
      if(key==='scudap.ui.theme'&&!['scud','night','arcade','contrast'].includes(raw))throw new Error('Invalid interface theme.');
      if(key.includes('notify.')||key==='scudap.hud.enabled')if(!['on','off'].includes(raw))throw new Error('Invalid notification or HUD preference.');
      if(key==='scudap.motion.v1'){
        const settings=JSON.parse(raw);
        if(!settings||typeof settings!=='object'||Array.isArray(settings))throw new Error('Invalid DSU motion settings.');
        if(settings.Slot!==undefined&&!['-1','0','1','2','3'].includes(String(settings.Slot)))throw new Error('Invalid DSU slot.');
      }
      if(key==='scudap.customPresets.v1'){
        const doc=JSON.parse(raw);
        if(!doc||typeof doc!=='object'||Array.isArray(doc))throw new Error('Invalid custom presets backup.');
      }
      if(key==='scudap.addressProfiles.v1'){
        result[key]=JSON.stringify(AP.game.validateAddressProfiles(JSON.parse(raw)));
        continue;
      }
      result[key]=raw;
    }
    return result;
  }
  function validateMap(value) {
    if(value===null||value===undefined)return null;
    if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Memory map must be a JSON object.');
    const current=AP.game.addresses;
    if(!current||value.gameRef!==current.gameRef||Number(value.version)!==Number(current.version))
      throw new Error('This memory map targets a different game revision or map version.');
    const normalized=AP.game.normalizeAddresses(value);
    if(!normalized||!normalized.fields)throw new Error('The memory map could not be validated.');
    return normalized;
  }
  function refreshVisibleControls() {
    AP.ui?.refresh?.();
    AP.refreshPresets?.();
    AP.refreshGarage?.();
    AP.refreshTheme?.();
    AP.refreshDiagnostics?.();
    for(const name of ['Races','Items','Goals']){
      const input=root.querySelector('#notify'+name);
      if(input)input.checked=localStorage.getItem('scudap.notify.'+name.toLowerCase())!=='off';
    }
    for(const id of ['hudEnabled','hudSound','hudQuiet','hudPosition','hudSize','hudOpacity']){
      const input=root.querySelector('#'+id);
      if(input){input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));}
    }
  }
  $('Export').addEventListener('click',()=>{
    try{download(capture());status('Settings backup exported.');}
    catch(error){status('Export failed: '+error.message,true);}
  });
  $('Import').addEventListener('click',()=>$('File').click());
  $('File').addEventListener('change',async()=>{
    const file=$('File').files?.[0];if(!file)return;
    try{
      if(file.size>500000)throw new Error('Backup exceeds the 500 KB limit.');
      const doc=JSON.parse(await file.text());
      if(doc?.schema!==1||doc?.application!=='ScudRaceAP')throw new Error('Unsupported settings backup format.');
      const preferences=validatePreferences(doc.preferences||{});
      const memoryMap=validateMap(doc.memoryMap);
      if(memoryMap){
        AP.game.addresses=memoryMap;
        await AP.game.saveAddresses();
      }
      for(const [key,value] of Object.entries(preferences))localStorage.setItem(key,value);
      if(preferences['scudap.addressProfiles.v1']) {
        await AP.game.importAddressProfiles(JSON.parse(preferences['scudap.addressProfiles.v1']));
      }
      refreshVisibleControls();
      status('Settings restored. Restart the client to apply any saved controller configuration.');
    }catch(error){status('Import failed: '+error.message,true);}
    $('File').value='';
  });
})();
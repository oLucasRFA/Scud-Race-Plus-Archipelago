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
    '<p class="muted">Export or restore interface preferences, panel size, HUD layout and colors, DSU settings, GT designs and presets, custom YAML presets and the game memory map.</p>' +
    '<div class="row"><button class="btn sec" id="backupExport" type="button">Export backup</button>' +
    '<button class="btn sec" id="backupImport" type="button">Import backup</button>' +
    '<input id="backupFile" type="file" accept="application/json,.json" hidden></div>' +
    '<small class="muted">Passwords, server credentials, race progress, pending checks and synchronized history are never included. Some controller settings may take effect after restarting the client.</small>' +
    '<div id="backupStatus" class="muted" aria-live="polite"></div>';
  tab.appendChild(section);

  const allowedKeys=new Set([
    'scudap.notify.races','scudap.notify.items','scudap.notify.goals',
    'scudap.notify.sound','scudap.notify.quiet',
    'scudap.hud.enabled','scudap.hud.position','scudap.hud.size','scudap.hud.opacity',
    'scudap.hud.widgets','scudap.hud.widgetGeometry','scudap.hud.checkCount','scudap.hud.colors','scudap.hud.transparent','scudap.panel.size','scudap.ui.theme','scudap.ui.theme.custom',
    'scudap.motion.v1','scudap.customPresets.v1',
  ]);
  for(let id=0;id<4;id++){
    allowedKeys.add('scudap.paint.'+id); // legacy primary color
    for(const field of ['primary','secondary','rims','finish','number'])allowedKeys.add('scudap.paint.'+id+'.'+field);
    for(let slot=1;slot<=5;slot++)allowedKeys.add('scudap.gtPreset.'+id+'.'+slot);
  }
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
      if(key.startsWith('scudap.paint.')){
        if(key.endsWith('.number')){
          if(!/^\d{2}$/.test(raw))throw new Error('Invalid race number in backup.');
        }else if(key.endsWith('.finish')){
          if(!['standard','matte','metallic'].includes(raw))throw new Error('Invalid paint finish in backup.');
        }else if(!/^#[0-9a-f]{6}$/i.test(raw))throw new Error('Invalid GT paint color in backup.');
      }
      if(key.startsWith('scudap.gtPreset.')){
        const paint=raw.length<=48 && window.ScudAPPaint.parsePaintCode(raw);
        if(!paint||paint.id!==Number(key.split('.')[2]))throw new Error('Invalid GT preset in backup.');
        result[key]=window.ScudAPPaint.paintCode(paint.id,paint);
        continue;
      }
      if(key.endsWith('.position')&&!['bottom-left','bottom-right','top-left','top-right'].includes(raw))throw new Error('Invalid HUD position.');
      if(key==='scudap.hud.size'&&!['0.85','1','1.15'].includes(raw))throw new Error('Invalid HUD size.');
      if(key.endsWith('.opacity')&&(!Number.isInteger(Number(raw))||Number(raw)<35||Number(raw)>100))throw new Error('Invalid HUD opacity.');
      if(key==='scudap.ui.theme'&&!['scud','daytona','sega-rally','crazy-taxi','initial-d','outrun','virtua-racing','sega-gt','after-burner','custom','night','arcade','contrast'].includes(raw))throw new Error('Invalid interface theme.');
      if(key==='scudap.ui.theme.custom'){
        const palette=JSON.parse(raw);
        const fields=['primary','primaryDark','accent','border'];
        if(!palette||typeof palette!=='object'||Array.isArray(palette)
          ||fields.some(field=>typeof palette[field]!=='string'||!/^#[0-9a-f]{6}$/i.test(palette[field])))
          throw new Error('Invalid custom interface theme colors.');
        result[key]=JSON.stringify(Object.fromEntries(fields.map(field=>[field,palette[field].toLowerCase()])));
        continue;
      }
      if(key.includes('notify.')||key==='scudap.hud.enabled'||key==='scudap.hud.transparent')if(!['on','off'].includes(raw))throw new Error('Invalid notification or HUD preference.');
      if(key==='scudap.motion.v1'){
        const settings=JSON.parse(raw);
        if(!settings||typeof settings!=='object'||Array.isArray(settings))throw new Error('Invalid DSU motion settings.');
        if(settings.Slot!==undefined&&!['-1','0','1','2','3'].includes(String(settings.Slot)))throw new Error('Invalid DSU slot.');
      }
      if(key==='scudap.customPresets.v1'){
        const doc=JSON.parse(raw);
        if(!doc||typeof doc!=='object'||Array.isArray(doc))throw new Error('Invalid custom presets backup.');
      }
      if(key==='scudap.hud.widgets'){
        const widgets=JSON.parse(raw);
        const valid=new Set(['live','checks','goal','overtakes']);
        const legacy=new Set([...valid,'course','car','transmission','lap','position']);
        if(!Array.isArray(widgets)||widgets.length>legacy.size||widgets.some((id,index)=>!legacy.has(id)||widgets.indexOf(id)!==index))
          throw new Error('Invalid HUD widget layout.');
        const migrated=widgets.filter(id=>valid.has(id));
        if(widgets.length&&!migrated.includes('live'))migrated.unshift('live');
        result[key]=JSON.stringify(migrated);
        continue;
      }
      if(key==='scudap.hud.widgetGeometry'){
        const saved=JSON.parse(raw);
        if(!saved||typeof saved!=='object'||Array.isArray(saved))throw new Error('Invalid HUD window geometry.');
        const valid=new Set(['live','checks','goal','overtakes']);
        const geometry={};
        for(const [id,rect] of Object.entries(saved)){
          if(!valid.has(id))continue;
          if(!rect||typeof rect!=='object'||Array.isArray(rect))throw new Error('Invalid HUD window geometry.');
          const x=Number(rect.x),y=Number(rect.y),width=Number(rect.width),height=Number(rect.height);
          if(![x,y,width,height].every(Number.isFinite)||Math.abs(x)>10000||Math.abs(y)>10000
            ||width<100||width>1200||height<44||height>1000)throw new Error('Invalid HUD window geometry.');
          geometry[id]={x,y,width,height};
          const {viewWidth,viewHeight}=rect;
          if(Number.isFinite(viewWidth)&&viewWidth>0&&Number.isFinite(viewHeight)&&viewHeight>0)
            Object.assign(geometry[id],{viewWidth,viewHeight});
        }
        result[key]=JSON.stringify(geometry);
        continue;
      }
      if(key==='scudap.hud.checkCount'&&(!Number.isInteger(Number(raw))||Number(raw)<1||Number(raw)>5))
        throw new Error('Invalid HUD check count.');
      if(key==='scudap.hud.colors'){
        const colors=JSON.parse(raw);
        if(!colors||!['scud','custom'].includes(colors.mode)||!/^#[0-9a-f]{6}$/i.test(colors.primary||'')
          ||!/^#[0-9a-f]{6}$/i.test(colors.accent||'')) throw new Error('Invalid HUD color settings.');
      }
      if(key==='scudap.panel.size'){
        const size=JSON.parse(raw);
        if(!size||!Number.isFinite(size.width)||!Number.isFinite(size.height)||size.width<260||size.width>1600
          ||size.height<280||size.height>1200) throw new Error('Invalid overlay panel size.');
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
    for(const name of ['Races','Items','Goals']){
      const input=root.querySelector('#notify'+name);
      if(input)input.checked=localStorage.getItem('scudap.notify.'+name.toLowerCase())!=='off';
    }
    AP.refreshHudSettings?.();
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
      refreshVisibleControls();
      status('Settings restored. Restart the client to apply any saved controller configuration.');
    }catch(error){status('Import failed: '+error.message,true);}
    $('File').value='';
  });
})();
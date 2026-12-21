'use strict';
(() => {
  const AP = window.ScudAP;
  const host = document.getElementById('scudap-host');
  const root = host && host.shadowRoot;
  if (!AP || !root || !AP.client || !AP.game) return;
  const LS = localStorage;
  const client = AP.client;
  const statsTab = root.querySelector('.tab[data-tab="stats"]');
  if (!statsTab) return;
  const style = document.createElement('style');
  style.textContent = [
    '.scud-race-hud{--hud-primary:#3478e5;--hud-accent:#f28b32;position:fixed;left:18px;bottom:18px;z-index:2147483640;width:min(420px,calc(100vw - 36px));max-height:min(75vh,620px);overflow:auto;padding:11px 13px;color:#e9edf2;background:linear-gradient(145deg,rgba(22,29,40,.96),rgba(7,11,18,.96));border:1px solid #67788f;border-top:3px solid var(--hud-primary);border-left:3px solid var(--hud-accent);border-radius:6px;box-shadow:0 8px 25px #0008;font:12px Arial,sans-serif;pointer-events:none;transition:opacity .15s}',
    '.scud-race-hud[hidden]{display:none}.scud-race-hud header{display:flex;justify-content:space-between;gap:12px;font-weight:800;letter-spacing:.08em;color:#fff;margin-bottom:8px}',
    '.scud-race-hud .hud-live{color:var(--hud-primary)}.scud-race-hud .hud-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}',
    '.scud-race-hud .hud-widget{min-width:0;padding:7px 8px;border:1px solid #ffffff20;border-radius:6px;background:linear-gradient(145deg,#ffffff12,#ffffff06);transition:opacity .25s,transform .25s}',
    '.scud-race-hud .hud-widget[data-widget="checks"],.scud-race-hud .hud-widget[data-widget="goal"]{grid-column:1/-1}',
    '.scud-race-hud .hud-widget-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px}',
    '.scud-race-hud .hud-widget-head small{color:#b9c6d7;font-size:9px;letter-spacing:.1em;text-transform:uppercase}',
    '.scud-race-hud .hud-widget-value{display:block;color:#fff;font-size:15px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.scud-race-hud .hud-widget-detail{display:block;margin-top:3px;color:#b5c4d5;font-size:9px;line-height:1.35}',
    '.scud-race-hud .hud-remove{display:none;border:1px solid #92505a;border-radius:4px;background:#562631;color:#fff;font-size:10px;cursor:pointer;padding:2px 6px}',
    '.scud-race-hud.editing{pointer-events:auto;outline:1px dashed var(--hud-accent);outline-offset:4px}.scud-race-hud.editing .hud-widget{cursor:grab;border-color:var(--hud-primary)}',
    '.scud-race-hud.editing .hud-remove{display:block}.scud-race-hud .hud-check-list{display:grid;gap:7px;margin-top:5px}',
    '.scud-race-hud .hud-check{min-width:0;padding:6px 7px;border-radius:5px;background:#ffffff0b;border:1px solid #ffffff15;transition:opacity .25s,transform .25s,max-height .25s,padding .25s;max-height:70px;overflow:hidden}',
    '.scud-race-hud .hud-check.fading{opacity:0;transform:translateY(5px);max-height:0;padding-top:0;padding-bottom:0;border-width:0}',
    '.scud-race-hud .hud-check-top{display:flex;justify-content:space-between;gap:8px;color:#e7eef8;font-size:10px}',
    '.scud-race-hud .hud-check-top span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.scud-race-hud .hud-check-top strong{color:var(--hud-accent);white-space:nowrap}',
    '.scud-race-hud .hud-check-meter{height:5px;margin-top:5px;border-radius:5px;background:#05090f;overflow:hidden}',
    '.scud-race-hud .hud-check-meter span{display:block;height:100%;background:linear-gradient(90deg,var(--hud-primary),var(--hud-accent));transition:width .2s}',
    '.scud-race-hud .hud-empty{color:#aeb8c5;font-size:10px;padding:7px}.scud-hud-settings{margin-top:10px}',
    '.scud-hud-settings .toggle-row{display:flex;align-items:center;gap:8px;margin:7px 0;color:#d7dee8}',
    '.scud-hud-settings input{accent-color:#3478e5}.scud-hud-settings .hud-color-fields{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
    '.scud-hud-settings input[type="color"]{height:36px;padding:3px;cursor:pointer}.scud-hud-settings .hud-edit-row{margin-top:8px}'
  ].join('');
  root.appendChild(style);
  const hud = document.createElement('aside');
  hud.className = 'scud-race-hud';
  hud.setAttribute('aria-live', 'polite');
  hud.innerHTML = '<header><span>SCUD RACE × ARCHIPELAGO</span><span class="hud-live">LIVE</span></header><div class="hud-grid" id="hudWidgets"></div>';
  root.appendChild(hud);
  const widgetsContainer = hud.querySelector('#hudWidgets');
  const settings = document.createElement('section');
  settings.className = 'info-card scud-hud-settings';
  settings.innerHTML = '<div class="card-heading"><h4>Race HUD</h4><span>LOCAL SETTINGS</span></div>' +
    '<label class="toggle-row"><input id="hudEnabled" type="checkbox"> Show race HUD</label>' +
    '<label class="toggle-row"><input id="hudSound" type="checkbox"> Play sounds for important events</label>' +
    '<label class="toggle-row"><input id="hudQuiet" type="checkbox"> Hide low-priority notifications</label>' +
    '<label>HUD position<select id="hudPosition"><option value="bottom-left">Bottom left</option><option value="bottom-right">Bottom right</option><option value="top-left">Top left</option><option value="top-right">Top right</option></select></label>' +
    '<label>HUD size<select id="hudSize"><option value="0.85">Small</option><option value="1" selected>Normal</option><option value="1.15">Large</option></select></label>' +
    '<label>HUD opacity<input id="hudOpacity" type="range" min="35" max="100" step="5" value="92"></label>' +
    '<label>HUD colors<select id="hudColorScheme"><option value="scud">Scud Race</option><option value="custom">Custom</option></select></label>' +
    '<div class="hud-color-fields" id="hudColorFields"><label>Primary color<input id="hudPrimaryColor" type="color" value="#3478e5"></label>' +
    '<label>Accent color<input id="hudAccentColor" type="color" value="#f28b32"></label></div>' +
    '<label>Closest checks to show<input id="hudCheckCount" type="number" min="1" max="5" step="1" value="3"></label>' +
    '<label class="toggle-row hud-edit-row"><input id="hudEditLayout" type="checkbox"> Edit HUD layout (drag to reorder, remove or add widgets)</label>' +
    '<div class="row"><select id="hudAddWidget"><option value="">Add a widget…</option></select><button class="btn sec small" id="hudAddWidgetBtn" type="button">Add</button></div>' +
    '<small class="muted">Widget order and colors are saved on this computer. Enable editing to drag, add or remove HUD elements.</small>';
  statsTab.appendChild(settings);
  const $ = id => settings.querySelector('#' + id);
  const enabled=$('hudEnabled'), sound=$('hudSound'), quiet=$('hudQuiet');
  const position=$('hudPosition'), size=$('hudSize'), opacity=$('hudOpacity');
  const colorScheme=$('hudColorScheme'), primaryColor=$('hudPrimaryColor'), accentColor=$('hudAccentColor');
  const colorFields=$('hudColorFields'), checkCount=$('hudCheckCount'), editLayout=$('hudEditLayout');
  const widgetInfo = {
    course:{title:'Course',detail:'Selected track'}, car:{title:'Car',detail:'Selected vehicle'},
    transmission:{title:'Transmission',detail:'Selected gearbox'}, position:{title:'Position',detail:'Current race position'},
    lap:{title:'Lap',detail:'Current lap progress'}, overtakes:{title:'Overtakes',detail:'Cars passed this race'},
    goal:{title:'Goal progress',detail:'Archipelago objective'}, checks:{title:'Next checks',detail:'Closest remaining milestones'},
  };
  const defaultWidgets=['course','position','lap','overtakes','goal','checks'];
  const savedWidgets=(()=>{try{const value=JSON.parse(LS.getItem('scudap.hud.widgets')||'null');
    return Array.isArray(value)?value.filter((id,index)=>widgetInfo[id]&&value.indexOf(id)===index):null;}catch(_){return null;}})();
  let widgetIds=savedWidgets===null?defaultWidgets.slice():savedWidgets;
  const widgetNodes=new Map();
  enabled.checked=LS.getItem('scudap.hud.enabled')==='on';
  sound.checked=LS.getItem('scudap.notify.sound')==='on';
  quiet.checked=LS.getItem('scudap.notify.quiet')==='on';
  position.value=LS.getItem('scudap.hud.position')||'bottom-left';
  if(!['bottom-left','bottom-right','top-left','top-right'].includes(position.value))position.value='bottom-left';
  size.value=['0.85','1','1.15'].includes(LS.getItem('scudap.hud.size'))?LS.getItem('scudap.hud.size'):'1';
  opacity.value=String(Math.max(35,Math.min(100,Number(LS.getItem('scudap.hud.opacity'))||92)));
  checkCount.value=String(Math.max(1,Math.min(5,Number(LS.getItem('scudap.hud.checkCount'))||3)));
  let colors={mode:'scud',primary:'#3478e5',accent:'#f28b32'};
  try{const stored=JSON.parse(LS.getItem('scudap.hud.colors')||'null');if(stored&&typeof stored==='object'){
    if(['scud','custom'].includes(stored.mode))colors.mode=stored.mode;
    if(/^#[0-9a-f]{6}$/i.test(stored.primary||''))colors.primary=stored.primary;
    if(/^#[0-9a-f]{6}$/i.test(stored.accent||''))colors.accent=stored.accent;
  }}catch(_){/* ignore invalid local palette */}
  colorScheme.value=colors.mode;primaryColor.value=colors.primary;accentColor.value=colors.accent;
  hud.hidden=!enabled.checked;
  const validHex=value=>/^#[0-9a-f]{6}$/i.test(value);
  function applyColors(save){
    colors.mode=colorScheme.value==='custom'?'custom':'scud';
    if(validHex(primaryColor.value))colors.primary=primaryColor.value;
    if(validHex(accentColor.value))colors.accent=accentColor.value;
    hud.style.setProperty('--hud-primary',colors.mode==='custom'?colors.primary:'#3478e5');
    hud.style.setProperty('--hud-accent',colors.mode==='custom'?colors.accent:'#f28b32');
    colorFields.hidden=colors.mode!=='custom';
    if(save)LS.setItem('scudap.hud.colors',JSON.stringify(colors));
  }
  applyColors(false);
  colorScheme.addEventListener('change',()=>applyColors(true));
  primaryColor.addEventListener('input',()=>applyColors(true));
  accentColor.addEventListener('input',()=>applyColors(true));
  enabled.addEventListener('change',()=>{LS.setItem('scudap.hud.enabled',enabled.checked?'on':'off');hud.hidden=!enabled.checked;render();});
  sound.addEventListener('change',()=>LS.setItem('scudap.notify.sound',sound.checked?'on':'off'));
  quiet.addEventListener('change',()=>LS.setItem('scudap.notify.quiet',quiet.checked?'on':'off'));
  function applyLayout(){
    const positions={
      'bottom-left':{left:'18px',right:'auto',top:'auto',bottom:'18px',origin:'bottom left'},
      'bottom-right':{left:'auto',right:'18px',top:'auto',bottom:'18px',origin:'bottom right'},
      'top-left':{left:'18px',right:'auto',top:'18px',bottom:'auto',origin:'top left'},
      'top-right':{left:'auto',right:'18px',top:'18px',bottom:'auto',origin:'top right'},
    };
    const selected=positions[position.value]||positions['bottom-left'];
    hud.style.left=selected.left;hud.style.right=selected.right;hud.style.top=selected.top;hud.style.bottom=selected.bottom;
    hud.style.transformOrigin=selected.origin;hud.style.transform='scale('+size.value+')';hud.style.opacity=String(Number(opacity.value)/100);
    LS.setItem('scudap.hud.position',position.value);LS.setItem('scudap.hud.size',size.value);LS.setItem('scudap.hud.opacity',opacity.value);
  }
  for(const control of [position,size,opacity])control.addEventListener('input',applyLayout);
  applyLayout();
  function updateAddOptions(){
    const select=$('hudAddWidget'),previous=select.value;
    select.replaceChildren(new Option('Add a widget…',''));
    for(const id of Object.keys(widgetInfo))if(!widgetIds.includes(id))select.appendChild(new Option(widgetInfo[id].title,id));
    select.value=Array.from(select.options).some(option=>option.value===previous)?previous:(select.options[1]?.value||'');
    $('hudAddWidgetBtn').disabled=!select.value;
  }
  function createWidget(id){
    const node=document.createElement('section');node.className='hud-widget';node.dataset.widget=id;node.draggable=editLayout.checked;
    const head=document.createElement('div');head.className='hud-widget-head';
    const title=document.createElement('small');title.textContent=widgetInfo[id].title;
    const remove=document.createElement('button');remove.className='hud-remove';remove.type='button';remove.dataset.removeWidget=id;remove.textContent='Remove';
    head.append(title,remove);
    const value=document.createElement('strong');value.className='hud-widget-value';value.textContent='—';
    const detail=document.createElement('small');detail.className='hud-widget-detail';detail.textContent=widgetInfo[id].detail;
    node.append(head,value,detail);
    if(id==='checks'){const list=document.createElement('div');list.className='hud-check-list';node.appendChild(list);}
    widgetNodes.set(id,node);return node;
  }
  function saveWidgets(){LS.setItem('scudap.hud.widgets',JSON.stringify(widgetIds));}
  function syncWidgets(){
    const active=new Set(widgetIds);
    for(const [id,node] of widgetNodes)if(!active.has(id)){node.remove();widgetNodes.delete(id);}
    for(const id of widgetIds){const node=widgetNodes.get(id)||createWidget(id);node.draggable=editLayout.checked;widgetsContainer.appendChild(node);}
    updateAddOptions();saveWidgets();
  }
  editLayout.addEventListener('change',()=>{hud.classList.toggle('editing',editLayout.checked);syncWidgets();});
  $('hudAddWidgetBtn').addEventListener('click',()=>{const id=$('hudAddWidget').value;if(!widgetInfo[id]||widgetIds.includes(id))return;widgetIds.push(id);syncWidgets();render();});
  widgetsContainer.addEventListener('click',event=>{
    const button=event.target.closest('[data-remove-widget]');if(!button||!editLayout.checked)return;
    widgetIds=widgetIds.filter(id=>id!==button.dataset.removeWidget);syncWidgets();
  });
  let draggedWidget=null;
  widgetsContainer.addEventListener('dragstart',event=>{
    const node=event.target.closest('.hud-widget');if(!editLayout.checked||!node){event.preventDefault();return;}
    draggedWidget=node.dataset.widget;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',draggedWidget);node.classList.add('dragging');
  });
  widgetsContainer.addEventListener('dragend',()=>{widgetsContainer.querySelectorAll('.dragging').forEach(node=>node.classList.remove('dragging'));draggedWidget=null;});
  widgetsContainer.addEventListener('dragover',event=>{if(editLayout.checked&&draggedWidget&&event.target.closest('.hud-widget'))event.preventDefault();});
  widgetsContainer.addEventListener('drop',event=>{
    if(!editLayout.checked||!draggedWidget)return;
    const target=event.target.closest('.hud-widget');if(!target||target.dataset.widget===draggedWidget)return;
    event.preventDefault();const from=widgetIds.indexOf(draggedWidget);let to=widgetIds.indexOf(target.dataset.widget);
    const rect=target.getBoundingClientRect();if(event.clientY>rect.top+rect.height/2)to++;
    const item=widgetIds.splice(from,1)[0];if(from<to)to--;
    widgetIds.splice(Math.max(0,Math.min(widgetIds.length,to)),0,item);syncWidgets();
  });
  let audioContext=null;
  function beep(){
    try{const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return;audioContext=audioContext||new Ctx();
      if(audioContext.state==='suspended')audioContext.resume();const oscillator=audioContext.createOscillator(),gain=audioContext.createGain();
      oscillator.type='sine';oscillator.frequency.value=740;gain.gain.setValueAtTime(.0001,audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(.07,audioContext.currentTime+.015);gain.gain.exponentialRampToValueAtTime(.0001,audioContext.currentTime+.14);
      oscillator.connect(gain);gain.connect(audioContext.destination);oscillator.start();oscillator.stop(audioContext.currentTime+.15);
    }catch(_){/* Audio is optional. */}
  }
  const originalToast=AP.ui&&AP.ui.toast;
  if(typeof originalToast==='function'&&!AP.ui.__priorityToast){
    AP.ui.toast=function(text,kind){const important=['goal','death','unlock','warn'].includes(kind);
      if(LS.getItem('scudap.notify.quiet')==='on'&&!important&&kind==='info')return;
      if(LS.getItem('scudap.notify.sound')==='on'&&important)beep();return originalToast.call(AP.ui,text,kind);};
    AP.ui.__priorityToast=true;
  }
  const numberFrom=value=>{const match=String(value===undefined||value===null?'':value).match(/\d+/);return match?Number(match[0]):null;};
  function milestoneCandidates(){
    const data=client.slotData||{},shared=client.getSharedProgress?client.getSharedProgress():{totals:{}};
    const totals=shared.totals||{},checked=client.checked||new Set(),missing=client.missing||new Set(),D=window.ScudAPData,rows=[];
    const add=(kind,values,nameFor,label)=>{
      if(!Array.isArray(values))return;
      for(const entry of values){const target=Number(entry);if(!Number.isInteger(target)||target<1)continue;
        const name=nameFor(target),id=client.locationId(name);if(id===undefined||checked.has(id)||!missing.has(id))continue;
        const current=Math.max(0,Number(totals[kind])||0);
        rows.push({key:kind+':'+target,name,label,current,target,ratio:Math.min(1,current/target)});
      }
    };
    add('overtakes',data.overtake_milestones,D.locOvertakes,'Overtakes');
    add('laps',data.lap_milestones,D.locLaps,'Laps');
    add('races',data.finish_race_milestones,D.locRaces,'Races');
    return rows.sort((a,b)=>b.ratio-a.ratio||(a.target-a.current)-(b.target-b.current));
  }
  function renderCheckWidget(node){
    const rows=milestoneCandidates().slice(0,Number(checkCount.value)||3),list=node.querySelector('.hud-check-list');
    node.querySelector('.hud-widget-value').textContent=rows.length?rows.length+' closest milestones':'No remaining milestones';
    const desired=new Set(rows.map(row=>row.key)),existing=new Map(Array.from(list.children).map(child=>[child.dataset.key,child]));
    for(const [key,child] of existing)if(!desired.has(key)&&!child.classList.contains('fading')){
      child.classList.add('fading');setTimeout(()=>child.remove(),280);
    }
    for(const row of rows){let item=existing.get(row.key);
      if(!item){item=document.createElement('div');item.className='hud-check';item.dataset.key=row.key;
        item.innerHTML='<div class="hud-check-top"><span class="hud-check-label"></span><strong class="hud-check-count"></strong></div><div class="hud-check-meter"><span></span></div>';
        list.appendChild(item);
      }else item.classList.remove('fading');
      item.querySelector('.hud-check-label').textContent=row.label+' · '+row.name;
      item.querySelector('.hud-check-count').textContent=row.current+'/'+row.target;
      item.querySelector('.hud-check-meter span').style.width=(row.ratio*100)+'%';
    }
  }
  function render(){
    if(!enabled.checked||hud.hidden)return;
    const game=AP.game,race=game.race,live=game.live||{},addresses=game.addresses||{};
    const positionLabel=addresses.positionValues&&addresses.positionValues[String(live.currentPosition)];
    const pos=numberFrom(positionLabel)||(Number.isInteger(live.currentPosition)?live.currentPosition+1:null);
    const lapLabel=addresses.lapValues&&addresses.lapValues[String(live.currentLap)],lap=numberFrom(lapLabel);
    const summary=client.getSharedProgress?client.getSharedProgress():{totals:{}};
    const values={
      course:[race&&race.variant||'Waiting for race',race?'Current event':'No active race'],
      car:[race&&race.car||'—','Selected vehicle'],
      transmission:[race&&race.transmission||'—','Selected gearbox'],
      position:[pos?'P'+pos:'--','Current race position'],
      lap:[lap?String(lap):(race?String(race.completedLaps||0):'--'),race?'Completed laps: '+(Number(race.completedLaps)||0):'Current lap'],
      overtakes:[race?String(Number(race.overtakes)||0):'--','Across devices: '+((summary.totals&&summary.totals.overtakes)||0)],
      goal:[client.isConnected?game.goalProgress().text:'Not connected','Archipelago goal'],
    };
    for(const id of widgetIds){const node=widgetNodes.get(id);if(!node)continue;
      if(id==='checks'){renderCheckWidget(node);continue;}
      const pair=values[id]||['—',''];node.querySelector('.hud-widget-value').textContent=pair[0];node.querySelector('.hud-widget-detail').textContent=pair[1];
    }
  }
  checkCount.addEventListener('change',()=>{checkCount.value=String(Math.max(1,Math.min(5,Number(checkCount.value)||3)));
    LS.setItem('scudap.hud.checkCount',checkCount.value);render();});
  syncWidgets();hud.classList.toggle('editing',editLayout.checked);
  client.on('status',render);client.on('connected',render);client.on('checked',render);client.on('items',render);client.on('progress',render);
  setInterval(render,250);render();
})();

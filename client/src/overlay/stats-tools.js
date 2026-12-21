'use strict';
(() => {
  const AP = window.ScudAP;
  const host = document.getElementById('scudap-host');
  const root = host && host.shadowRoot;
  if (!AP || !root || !AP.client) return;
  const client = AP.client, LS = localStorage;
  const tab = root.querySelector('.tab[data-tab="stats"]');
  if (!tab) return;

  const box = document.createElement('section');
  box.className = 'info-card';
  box.innerHTML = '<div class="card-heading"><h4>Export and compare</h4><span>RACE DATA</span></div>' +
    '<div class="row"><button class="btn sec" id="exportCsv" type="button">Export CSV</button>' +
    '<button class="btn sec" id="exportJson" type="button">Export JSON</button></div>' +
    '<div class="card-heading" style="margin-top:12px"><h4>Multiworld standings</h4><span>SCUD RACE SLOTS</span></div>' +
    '<div id="playerComparison" class="muted">Connect to compare Scud Race players in this team.</div>';
  tab.appendChild(box);

  const season = document.createElement('section');
  season.className = 'info-card';
  season.innerHTML = '<div class="card-heading"><h4>Championship</h4><span>LOCAL SEASON</span></div>' +
    '<label>Points by finishing position (P1, P2, ...)<input id="seasonPoints" value="25,18,15,12,10,8,6,4,2,1"></label>' +
    '<div class="row"><button class="btn" id="seasonStart" type="button">Start championship</button>' +
    '<button class="btn sec" id="seasonFinish" type="button">Finish</button>' +
    '<button class="btn sec" id="seasonReset" type="button">Reset</button></div>' +
    '<div id="seasonStatus" class="muted">No active championship.</div><ol id="seasonResults" class="list"></ol>';
  tab.appendChild(season);

  function getRecords(data) {
    const records = [];
    if (!data || typeof data !== 'object') return records;
    for (const [key,value] of Object.entries(data)) {
      if (key.startsWith('_history_') && Array.isArray(value)) records.push(...value);
      else if (!key.startsWith('_') && value && typeof value === 'object' && value.id && Number.isFinite(Number(value.position))) records.push(value);
    }
    const unique = new Map(records.filter(r => r && r.id).map(r => [String(r.id),r]));
    return Array.from(unique.values()).sort((a,b)=>(a.recordedAt||0)-(b.recordedAt||0));
  }
  function getTotals(data) {
    const result = {overtakes:0,laps:0,races:0};
    if (!data || typeof data !== 'object') return result;
    for (const kind of Object.keys(result)) {
      let sum = 0;
      for (const [key,value] of Object.entries(data)) {
        if (key.startsWith('_device_') && !key.includes('_baseline_') && key.endsWith('_' + kind)) {
          sum += Math.max(0,Number(value)||0);
        }
      }
      const legacy = Math.max(Number(data['_total_'+kind])||0,Number(data._totals?.[kind])||0);
      const base = Number.isFinite(Number(data['_legacy_base_'+kind]))
        ? Number(data['_legacy_base_'+kind]) : legacy;
      result[kind] = Math.max(legacy,base)+sum;
    }
    return result;
  }
  function stats(data) {
    const records=getRecords(data);
    return {races:records.length,wins:records.filter(r=>Number(r.position)===1).length,
      podiums:records.filter(r=>Number(r.position)<=3).length,totals:getTotals(data)};
  }
  const remote = new Map();
  let requestedKeys = [];
  function renderComparison() {
    const target = box.querySelector('#playerComparison');
    if (!client.isConnected) { target.textContent='Connect to compare players.'; return; }
    const own = stats(client.sharedProgress || {});
    const rows = [{name:client.playerName(client.slot),...own}];
    for (const player of requestedKeys) {
      if (player.slot === client.slot) continue;
      const data = remote.get(player.key);
      if (!data) { rows.push({name:client.playerName(player.slot),waiting:true}); continue; }
      rows.push({name:client.playerName(player.slot),...stats(data)});
    }
    const table=document.createElement('table');
    table.className='list';
    const thead=document.createElement('thead');
    const tr=document.createElement('tr');
    for(const label of ['Player','Races','Wins','Top 3','Laps','Overtakes']){
      const th=document.createElement('th'); th.textContent=label; tr.appendChild(th);
    }
    thead.appendChild(tr); table.appendChild(thead);
    const tbody=document.createElement('tbody');
    for(const row of rows){
      const line=document.createElement('tr');
      const vals=[row.name,row.waiting?'…':row.races,row.waiting?'…':row.wins,row.waiting?'…':row.podiums,
        row.waiting?'…':row.totals.laps,row.waiting?'…':row.totals.overtakes];
      for(const value of vals){const td=document.createElement('td');td.textContent=String(value);line.appendChild(td);}
      tbody.appendChild(line);
    }
    table.appendChild(tbody);
    target.replaceChildren(table);
    const note=document.createElement('small');
    note.className='muted';
    note.textContent='Comparison uses synchronized race history and cumulative milestone counters for this team.';
    target.appendChild(note);
  }
  function championshipStorageKey() {
    const seed=client.roomInfo?.seed_name || 'noseed';
    return 'scudrace_championship_' + seed + '_' + client.team;
  }
  let sharedChampionship = null;
  function publishChampionship(state) {
    if (!client.isConnected || !state) return false;
    const metadata = {
      schema: 1,
      active: !!state.active,
      startedAt: Number(state.startedAt) || 0,
      points: Array.isArray(state.points) ? state.points.map(Number) : [],
      startedBy: state.startedBy || client.playerName(client.slot),
      updatedAt: Number(state.updatedAt) || Date.now(),
    };
    sharedChampionship = metadata;
    client.send({cmd:'Set',key:championshipStorageKey(),default:{},want_reply:false,
      operations:[{operation:'update',value:metadata}]});
    return true;
  }
  function mergeChampionship(metadata) {
    if (!metadata || metadata.schema !== 1 || !Number.isFinite(Number(metadata.updatedAt))
        || !Array.isArray(metadata.points) || !metadata.points.every(n=>Number.isInteger(n)&&n>=0&&n<=10000)) return;
    if (sharedChampionship && Number(sharedChampionship.updatedAt) > Number(metadata.updatedAt)) return;
    sharedChampionship = {
      schema:1,active:!!metadata.active,startedAt:Number(metadata.startedAt)||0,
      points:metadata.points.map(Number),startedBy:String(metadata.startedBy||'Player'),
      updatedAt:Number(metadata.updatedAt),
    };
    const current=loadSeason() || {races:[],processed:[]};
    const state={...current,...sharedChampionship,
      races:Array.isArray(current.races)?current.races:[],
      processed:Array.isArray(current.processed)?current.processed:[]};
    saveSeason(state);
    season.querySelector('#seasonPoints').value=state.points.join(',');
    renderSeason(state);
    ingestSeason();
  }
  function requestPlayerStats() {
    if (!client.isConnected || !client.roomInfo?.seed_name) return;
    const players = (client.players || []).filter(p => Number(p.team) === Number(client.team)
      && p.slot !== undefined && p.slot !== null && client.gameOfPlayer(p.slot) === window.ScudAPData.GAME_NAME);
    const seed=client.roomInfo.seed_name;
    requestedKeys=players.map(p=>({slot:p.slot,key:'scudrace_progress_' + seed + '_' + client.team + '_' + p.slot}));
    const keys=requestedKeys.filter(p=>p.slot!==client.slot).map(p=>p.key);
    keys.push(championshipStorageKey());
    client.send({cmd:'Get',keys:Array.from(new Set(keys))});
    renderComparison();
  }
  client.on('retrieved', keys => {
    for(const p of requestedKeys) if(Object.prototype.hasOwnProperty.call(keys,p.key)) remote.set(p.key,keys[p.key]||{});
    const shared = keys[championshipStorageKey()];
    if (shared && typeof shared === 'object') mergeChampionship(shared);
    renderComparison();
    ingestSeason();
  });

  function download(name,type,text) {
    const url=URL.createObjectURL(new Blob([text],{type}));
    const a=document.createElement('a');a.href=url;a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  function csvCell(value) {
    const s=value===null||value===undefined?'':String(value);
    return '"' + s.replace(/"/g,'""') + '"';
  }
  function exportRecords(format) {
    const records=client.getSharedProgress ? client.getSharedProgress().records : [];
    const seed=client.roomInfo?.seed_name || 'offline';
    if(format==='json'){
      download('scudrace-'+seed+'-history.json','application/json',JSON.stringify({seed,slot:client.slot,records},null,2));
      return;
    }
    const headers=['id','recordedAt','variant','car','transmission','position','laps','overtakes','durationMs','deviceId'];
    const lines=[headers.join(','),...records.map(r=>headers.map(k=>csvCell(r[k])).join(','))];
    download('scudrace-'+seed+'-history.csv','text/csv;charset=utf-8','\ufeff'+lines.join('\r\n'));
  }
  box.querySelector('#exportCsv').addEventListener('click',()=>exportRecords('csv'));
  box.querySelector('#exportJson').addEventListener('click',()=>exportRecords('json'));

  function seasonKey() {
    return 'scudap.championship.' + (client.roomInfo?.seed_name || 'offline') + '.' + (client.slot ?? 'noslot');
  }
  function loadSeason() {
    try{return JSON.parse(LS.getItem(seasonKey())||'null');}catch(_){return null;}
  }
  function saveSeason(value) { LS.setItem(seasonKey(),JSON.stringify(value)); }
  function ingestSeason() {
    const state=loadSeason();
    if(!state || !state.active) return renderSeason(state);
    const points=(state.points||[]).map(Number);
    const processed=new Set(state.processed||[]);
    const records=client.getSharedProgress ? client.getSharedProgress().records : [];
    for(const r of records){
      if(!r || !r.id || (Number(r.recordedAt)||0)<state.startedAt || processed.has(String(r.id))) continue;
      const position=Math.max(1,Math.floor(Number(r.position)||40));
      state.races.push({id:String(r.id),variant:r.variant||'Unknown',position,points:points[position-1]||0,recordedAt:r.recordedAt||Date.now()});
      processed.add(String(r.id));
    }
    state.processed=Array.from(processed).slice(-2000);
    state.races=state.races.slice(-2000);
    saveSeason(state);
    renderSeason(state);
  }
  function renderSeason(state=loadSeason()) {
    const target=season.querySelector('#seasonStatus');
    const list=season.querySelector('#seasonResults');
    if(!state || !(Number(state.startedAt)>0)){
      target.textContent='No active championship. Start one while connected to share it with the multiworld.';
      list.replaceChildren();return;
    }
    const points=(state.points||[]).map(Number);
    const entries=[{slot:client.slot,name:client.playerName(client.slot),data:client.sharedProgress||{}}];
    for(const player of requestedKeys){
      if(player.slot===client.slot)continue;
      const data=remote.get(player.key);
      if(data)entries.push({slot:player.slot,name:client.playerName(player.slot),data});
    }
    const scores=entries.map(entry=>{
      const results=getRecords(entry.data).filter(r=>(Number(r.recordedAt)||0)>=state.startedAt);
      const score=results.reduce((sum,r)=>sum+(points[Math.max(0,Math.floor(Number(r.position)||40)-1)]||0),0);
      return {name:entry.name,slot:entry.slot,score,races:results.length,
        wins:results.filter(r=>Number(r.position)===1).length};
    }).sort((a,b)=>b.score-a.score||b.wins-a.wins||a.name.localeCompare(b.name));
    const ownPoints=scores.find(r=>r.slot===client.slot)?.score||0;
    target.textContent=(state.active?'Active':'Finished')+' · Started by '+(state.startedBy||'Player')+
      ' · '+(state.races?.length||0)+' of your races recorded · Your score '+ownPoints+' pts';
    list.replaceChildren();
    if(!scores.length){const li=document.createElement('li');li.textContent='Waiting for race results.';list.appendChild(li);return;}
    for(const [index,row] of scores.entries()){
      const li=document.createElement('li');
      li.textContent=(index+1)+'. '+row.name+' · '+row.score+' pts · '+row.races+' races · '+row.wins+' wins';
      list.appendChild(li);
    }
    if(scores.length===1&&requestedKeys.length>1){
      const li=document.createElement('li');li.className='muted';li.textContent='Waiting for other players’ synchronized race records.';list.appendChild(li);
    }
  }
  season.querySelector('#seasonStart').addEventListener('click',()=>{
    if(!client.isConnected){AP.ui?.toast('Connect to the Archipelago multiworld before starting a shared championship.','warn');return;}
    const points=season.querySelector('#seasonPoints').value.split(',').map(s=>Number(s.trim()));
    if(!points.length||points.length>40||points.some(n=>!Number.isInteger(n)||n<0||n>10000)){
      AP.ui?.toast('Enter up to 40 non-negative whole-number point values.','warn');return;
    }
    const now=Date.now();
    const state={active:true,startedAt:now,points,races:[],processed:[],
      startedBy:client.playerName(client.slot),updatedAt:now};
    saveSeason(state);
    publishChampionship(state);
    renderSeason(state);
    AP.ui?.toast('Shared championship started for this multiworld.','success');
  });
  season.querySelector('#seasonFinish').addEventListener('click',()=>{
    if(!client.isConnected){AP.ui?.toast('Connect to the multiworld to finish the shared championship.','warn');return;}
    const state=loadSeason();if(!state||!(state.startedAt>0))return;
    state.active=false;state.updatedAt=Date.now();saveSeason(state);publishChampionship(state);renderSeason(state);
  });
  season.querySelector('#seasonReset').addEventListener('click',()=>{
    if(!client.isConnected){AP.ui?.toast('Connect to the multiworld to reset the shared championship.','warn');return;}
    const state={active:false,startedAt:0,points:[],races:[],processed:[],
      startedBy:client.playerName(client.slot),updatedAt:Date.now()};
    saveSeason(state);publishChampionship(state);renderSeason(state);
  });

  client.on('connected',()=>{remote.clear();sharedChampionship=null;requestPlayerStats();renderComparison();renderSeason();});
  client.on('disconnected',renderComparison);
  client.on('retrieved',ingestSeason);
  let statsRefreshTimer=null;
  client.on('progress',()=>{
    if(statsRefreshTimer)return;
    statsRefreshTimer=setTimeout(()=>{
      statsRefreshTimer=null;
      renderComparison();ingestSeason();
    },500);
  });
  client.on('items',renderComparison);
  setInterval(()=>{requestPlayerStats();ingestSeason();},30000);
  renderComparison();
  renderSeason();
})();
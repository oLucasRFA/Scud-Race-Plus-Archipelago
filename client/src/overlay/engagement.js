'use strict';
(() => {
  const AP=window.ScudAP;
  const E=window.ScudAPEngagement;
  const host=document.getElementById('scudap-host');
  const root=host&&host.shadowRoot;
  const tab=root&&root.querySelector('.tab[data-tab="stats"]');
  if(!AP||!E||!tab||!AP.client)return;
  const LS=localStorage,client=AP.client;

  const style=document.createElement('style');
  style.textContent='.engagement-list{list-style:none;margin:6px 0 12px;padding:0}.engagement-list li{padding:8px 9px;margin:5px 0;border:1px solid #303944;border-radius:3px;background:#10151b;color:#dce3eb}.engagement-row{display:flex;align-items:center;justify-content:space-between;gap:10px}.engagement-row strong{font-size:11px}.engagement-row small{color:#9aa7b6;font-size:9px}.engagement-meter{height:5px;margin-top:7px;background:#080c11;border-radius:5px;overflow:hidden}.engagement-meter span{display:block;height:100%;background:#3478e5}.engagement-done{border-color:#387d5d!important}.engagement-done .engagement-meter span{background:#49c78b}.engagement-unlocked{color:#6fdaa4!important}.engagement-locked{color:#8793a1!important}';
  root.appendChild(style);

  const section=document.createElement('section');
  section.className='info-card';
  section.innerHTML='<div class="card-heading"><h4>Daily challenges</h4><span id="challengeDate">UTC</span></div>' +
    '<p class="muted">Three rotating objectives, shared by date across players. Progress is calculated from your available race history.</p>' +
    '<ul id="dailyChallengeList" class="engagement-list"></ul>' +
    '<div class="card-heading"><h4>Local achievements</h4><span id="achievementCount">0 / 10</span></div>' +
    '<p class="muted">Independent of Archipelago checks and items. Unlocks are saved on this computer for this seed and slot.</p>' +
    '<ul id="achievementList" class="engagement-list"></ul>';
  tab.appendChild(section);

  const dailyList=section.querySelector('#dailyChallengeList');
  const achievementList=section.querySelector('#achievementList');

  function parseList(value) {
    try {
      const parsed=JSON.parse(value||'[]');
      return Array.isArray(parsed)?parsed.filter(x=>typeof x==='string'):[];
    } catch (_) { return []; }
  }
  function scopeKey(prefix) {
    const seed=client.roomInfo?.seed_name||'offline';
    const slot=client.slot??client.creds?.slot??'noslot';
    return 'scudap.'+prefix+'.'+seed+'.'+slot;
  }
  function recordStore() {
    const data=client.getSharedProgress?client.getSharedProgress():{records:[],totals:{}};
    return {records:Array.isArray(data.records)?data.records:[],totals:data.totals||{}};
  }
  function addMeter(li,progress,target) {
    const meter=document.createElement('div');meter.className='engagement-meter';
    const fill=document.createElement('span');
    fill.style.width=Math.max(0,Math.min(100,(progress/target)*100))+'%';
    meter.appendChild(fill);li.appendChild(meter);
  }
  function renderDaily(records) {
    const day=E.utcDateKey(new Date());
    section.querySelector('#challengeDate').textContent=day+' UTC';
    const tasks=E.dailyProgress(records,day);
    dailyList.replaceChildren();
    const seen=parseList(LS.getItem(scopeKey('daily-seen'))).filter(x=>x.startsWith(day+':'));
    const nextSeen=new Set(seen);
    for(const task of tasks) {
      const li=document.createElement('li');
      if(task.complete)li.classList.add('engagement-done');
      const row=document.createElement('div');row.className='engagement-row';
      const title=document.createElement('strong');title.textContent=task.title;
      const count=document.createElement('small');count.textContent=task.progress+'/'+task.target+(task.complete?' · COMPLETE':'');
      row.append(title,count);li.appendChild(row);addMeter(li,task.progress,task.target);dailyList.appendChild(li);
      const key=day+':'+task.id;
      if(task.complete&&!nextSeen.has(key)) {
        nextSeen.add(key);
        AP.ui?.toast('Daily challenge complete: '+task.title,'success');
      }
    }
    LS.setItem(scopeKey('daily-seen'),JSON.stringify(Array.from(nextSeen)));
  }
  function renderAchievements(records,totals) {
    const stateKey=scopeKey('achievements');
    const unlocked=new Set(parseList(LS.getItem(stateKey)));
    const achievements=E.achievementProgress(records,totals);
    const newUnlocks=[];
    for(const item of achievements)if(item.complete&&!unlocked.has(item.id)){
      unlocked.add(item.id);newUnlocks.push(item);
    }
    LS.setItem(stateKey,JSON.stringify(Array.from(unlocked)));
    section.querySelector('#achievementCount').textContent=unlocked.size+' / '+E.ACHIEVEMENTS.length;
    achievementList.replaceChildren();
    for(const item of achievements) {
      const done=unlocked.has(item.id);
      const li=document.createElement('li');
      if(done)li.classList.add('engagement-done');
      const row=document.createElement('div');row.className='engagement-row';
      const title=document.createElement('strong');title.textContent=(done?'✓ ':'')+item.title;
      title.className=done?'engagement-unlocked':'engagement-locked';
      const count=document.createElement('small');count.textContent=done?'UNLOCKED':item.progress+'/'+item.target;
      row.append(title,count);li.appendChild(row);
      const description=document.createElement('small');description.textContent=item.description;description.style.display='block';description.style.marginTop='5px';li.appendChild(description);
      if(!done)addMeter(li,item.progress,item.target);
      achievementList.appendChild(li);
    }
    for(const item of newUnlocks)AP.ui?.toast('Achievement unlocked: '+item.title,'goal');
  }
  function render() {
    const data=recordStore();
    renderDaily(data.records);
    renderAchievements(data.records,data.totals);
  }
  let timer=null;
  function schedule() {
    if(timer)return;
    timer=setTimeout(()=>{timer=null;render();},400);
  }
  for(const event of ['connected','progress','items','retrieved'])client.on(event,schedule);
  setInterval(render,30000);
  render();
})();
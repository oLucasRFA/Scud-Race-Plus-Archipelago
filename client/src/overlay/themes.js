'use strict';
(() => {
  const AP=window.ScudAP;
  const host=document.getElementById('scudap-host');
  const root=host&&host.shadowRoot;
  const tab=root&&root.querySelector('.tab[data-tab="stats"]');
  const panel=root&&root.querySelector('.panel');
  if(!AP||!tab||!panel)return;

  const section=document.createElement('section');
  section.className='info-card';
  section.innerHTML='<div class="card-heading"><h4>Interface theme</h4><span>LOCAL DISPLAY</span></div>' +
    '<label>Color scheme<select id="uiTheme"><option value="scud">Scud Race · Blue and orange</option>' +
    '<option value="night">Night circuit · Teal and amber</option>' +
    '<option value="arcade">Retro arcade · Red and gold</option>' +
    '<option value="contrast">High contrast · Bright blue and yellow</option></select></label>' +
    '<small class="muted">Changes the Archipelago panel only. The original game colors are not modified.</small>';
  tab.appendChild(section);

  const themes={
    scud:{blue:'#3478e5',blueDark:'#1d4fa9',accent:'#f28b32',border:'#477bd3'},
    night:{blue:'#17a6a1',blueDark:'#126b70',accent:'#efbd58',border:'#258e8a'},
    arcade:{blue:'#d9443f',blueDark:'#7e2527',accent:'#f1c84d',border:'#bd3a37'},
    contrast:{blue:'#0074ff',blueDark:'#003c99',accent:'#ffe100',border:'#ffe100'},
  };
  const select=section.querySelector('#uiTheme');
  const key='scudap.ui.theme';
  const style=document.createElement('style');
  root.appendChild(style);
  function apply(name) {
    const id=Object.prototype.hasOwnProperty.call(themes,name)?name:'scud';
    const t=themes[id];
    panel.dataset.scudapTheme=id;
    panel.style.setProperty('--race-blue',t.blue);
    panel.style.setProperty('--race-orange',t.accent);
    style.textContent=
      '.panel[data-scudap-theme="'+id+'"] nav button.active{border-color:'+t.border+';background:linear-gradient('+t.blue+','+t.blueDark+');box-shadow:inset 0 -2px 0 '+t.accent+',inset 0 1px #ffffff38}' +
      '.panel[data-scudap-theme="'+id+'"] button.btn:not(.sec){background:linear-gradient('+t.blue+','+t.blueDark+');border-color:'+t.border+'}' +
      '.panel[data-scudap-theme="'+id+'"] .info-card{border-left-color:'+t.blue+'}' +
      '.panel[data-scudap-theme="'+id+'"] h4::before{background:'+t.accent+'}' +
      '.panel[data-scudap-theme="'+id+'"] .brand-copy b span{color:'+t.accent+'}' +
      '.panel[data-scudap-theme="'+id+'"] .brand-mark{border-color:'+t.border+';background:radial-gradient(circle at 50% 42%,'+t.blueDark+',#101722 72%)}' +
      '.panel[data-scudap-theme="'+id+'"] input:focus,.panel[data-scudap-theme="'+id+'"] select:focus,.panel[data-scudap-theme="'+id+'"] textarea:focus,.panel[data-scudap-theme="'+id+'"] button:focus-visible{outline-color:'+t.blue+'}' +
      '.panel[data-scudap-theme="'+id+'"] input[type=checkbox]{accent-color:'+t.blue+'}';
    select.value=id;
    localStorage.setItem(key,id);
  }
  select.value=localStorage.getItem(key)||'scud';
  apply(select.value);
  select.addEventListener('change',()=>apply(select.value));
  AP.refreshTheme=()=>apply(localStorage.getItem(key)||'scud');
})();
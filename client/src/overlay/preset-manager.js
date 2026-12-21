'use strict';
(() => {
  const host=document.getElementById('scudap-host');
  const root=host&&host.shadowRoot;
  const form=root&&root.querySelector('#yamlForm');
  if(!form||form.dataset.customPresets==='1')return;
  form.dataset.customPresets='1';
  const LS=localStorage,KEY='scudap.customPresets.v1';

  const panel=document.createElement('section');
  panel.className='info-card';
  panel.innerHTML='<div class="card-heading"><h4>Saved presets</h4><span>THIS COMPUTER</span></div>' +
    '<label>Preset name<input id="customPresetName" maxlength="40" placeholder="My Scud Race setup"></label>' +
    '<label>Saved presets<select id="customPresetSelect"><option value="">Choose a preset</option></select></label>' +
    '<div class="row"><button class="btn" id="customPresetSave" type="button">Save current</button>' +
    '<button class="btn sec" id="customPresetLoad" type="button">Load</button>' +
    '<button class="btn sec" id="customPresetDelete" type="button">Delete</button></div>' +
    '<div class="row"><button class="btn sec" id="customPresetExport" type="button">Export presets</button>' +
    '<button class="btn sec" id="customPresetImport" type="button">Import presets</button>' +
    '<input id="customPresetFile" type="file" accept="application/json,.json" hidden></div>' +
    '<small class="muted">Custom presets store YAML settings only. They never change a generated or active seed.</small>';
  form.prepend(panel);

  function readAll(){try{const v=JSON.parse(LS.getItem(KEY)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch(_){return {};}}
  function writeAll(v){LS.setItem(KEY,JSON.stringify(v));}
  const $=id=>panel.querySelector('#customPreset'+id);
  function refresh(){
    const selected=$('Select').value;
    $('Select').replaceChildren(new Option('Choose a preset',''));
    const all=readAll();
    for(const name of Object.keys(all).sort((a,b)=>a.localeCompare(b)))$('Select').add(new Option(name,name));
    if(all[selected])$('Select').value=selected;
  }
  window.ScudAP.refreshPresets=refresh;
  function capture(){
    const result={};
    for(const field of form.querySelectorAll('[name]')){
      if(field.name==='player'||field.name==='preset')continue;
      if(field.type==='checkbox')result[field.name]=field.checked;
      else if(field.type==='number')result[field.name]=Number(field.value);
      else if(field.tagName==='SELECT')result[field.name]=field.value;
    }
    return result;
  }
  function validatePreset(values){
    if(!values||typeof values!=='object'||Array.isArray(values))throw new Error('Preset must contain a settings object.');
    const clean={};
    for(const [name,value] of Object.entries(values)){
      const field=form.elements.namedItem(name);
      if(!field||name==='player'||name==='preset'||field.type==='submit'||field.type==='file')continue;
      if(field.type==='checkbox'){
        if(typeof value!=='boolean')throw new Error('Invalid toggle value: '+name);
        clean[name]=value;
      }else if(field.type==='number'){
        if(typeof value!=='number'||!Number.isFinite(value))throw new Error('Invalid numeric value: '+name);
        const min=field.min===''?-Infinity:Number(field.min),max=field.max===''?Infinity:Number(field.max);
        const step=field.step&&field.step!=='any'?Number(field.step):0;
        if(value<min||value>max||(step>0&&Math.abs((value-min)%step)>1e-8&&Math.abs((value-min)%step-step)>1e-8))
          throw new Error('Value outside the allowed range: '+name);
        clean[name]=value;
      }else if(field.tagName==='SELECT'){
        if(typeof value!=='string'||!Array.from(field.options).some(option=>option.value===value))
          throw new Error('Invalid selection: '+name);
        clean[name]=value;
      }
    }
    return clean;
  }
  function apply(values){
    const clean=validatePreset(values);
    for(const [name,value] of Object.entries(clean)){
      const field=form.elements.namedItem(name);
      if(field.type==='checkbox')field.checked=value;
      else field.value=String(value);
      field.dispatchEvent(new Event('change',{bubbles:true}));
    }
    form.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function message(text,kind){window.ScudAP?.ui?.toast(text,kind||'success');}
  $('Save').addEventListener('click',()=>{
    const name=$('Name').value.trim();
    if(!name){message('Enter a preset name.','warn');return;}
    const all=readAll();
    if(!all[name]&&Object.keys(all).length>=30){message('The limit is 30 saved presets.','warn');return;}
    all[name]=capture();writeAll(all);refresh();$('Select').value=name;message('Preset saved.');
  });
  $('Load').addEventListener('click',()=>{
    const name=$('Select').value,values=readAll()[name];
    if(!values){message('Choose a saved preset first.','warn');return;}
    apply(values);$('Name').value=name;message('Preset loaded.');
  });
  $('Delete').addEventListener('click',()=>{
    const name=$('Select').value;if(!name)return;
    const all=readAll();delete all[name];writeAll(all);refresh();message('Preset deleted.');
  });
  $('Export').addEventListener('click',()=>{
    const blob=new Blob([JSON.stringify({schema:1,presets:readAll()},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download='scudrace-custom-presets.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
  });
  $('Import').addEventListener('click',()=>$('File').click());
  $('File').addEventListener('change',async()=>{
    const file=$('File').files?.[0];if(!file)return;
    try{
      if(file.size>100000)throw new Error('Preset file exceeds 100 KB.');
      const doc=JSON.parse(await file.text()),incoming=doc?.presets;
      if(doc?.schema!==1||!incoming||typeof incoming!=='object'||Array.isArray(incoming))throw new Error('Unsupported preset file.');
      const all=readAll();
      for(const [name,values] of Object.entries(incoming)){
        if(typeof name!=='string'||!name.trim()||name.length>40||!values||typeof values!=='object'||Array.isArray(values))continue;
        const clean=validatePreset(values);
        if(Object.keys(clean).length)all[name]=clean;
      }
      if(Object.keys(all).length>30)throw new Error('Import would exceed the 30-preset limit.');
      writeAll(all);refresh();message('Presets imported.');
    }catch(error){message('Import failed: '+error.message,'warn');}
    $('File').value='';
  });
  refresh();
})();
'use strict';
// Meshes stay in this process. Identify body sections by vertex count and a
// fingerprint of model-space positions in the pinned Model 3 renderer.
(() => {
  const ScudAP = window.ScudAP || {};
  // Factory colors are approximations from Scud Race Plus gameplay captures.
  // Tuple: [name, primary HEX, front axle, rear axle, model fingerprints, secondary HEX].
  const cars = [
    ['Porsche 911 GT2', '#ffd330', 1.05, 1.30, [[1230,1059512320,2833246157],[942,1028521984,3559811661],[486,3205177344,713786093]], '#c92f35'],
    ['Dodge Viper GTS-R', '#f2f0e9', 1.20, 1.24, [[966,1059840000,2814099821],[387,3206717440,2819548687],[354,1027735552,3213822781]], '#2861a8'],
    ['Ferrari F40', '#f5dc20', 1.15, 1.42, [[1227,1061003264,1613052207],[420,3209297920,559688309],[696,3201646592,3240266597]], '#183f8a'],
    ['McLaren F1 GTR', '#174778', 1.13, 1.61, [[1260,3197386752,952124117],[1041,3184197632,3290767655],[714,1053687808,3493372957]], '#f07828'],
  ];
  const Paint = window.ScudAPPaint;
  if (!Paint) {
    console.error('[ScudAP] Paint utilities did not load; GT paint studio was skipped.');
    return;
  }
  function initializeGarage(experimentalPanel) {
    if (ScudAP.garage) return;
  const byX = new Map(), models = cars.map(() => new Map());
  cars.forEach((car, id) => car[4].forEach(([size, x, hash], section) =>
    byX.set(x, {size, hash, id, section})));
  const key = (id, channel) => 'scudap.paint.' + id + '.' + channel;
  const legacyKey = id => 'scudap.paint.' + id;
  const valid = Paint.validHex;
  function storedPaint(id, channel) {
    const current = localStorage.getItem(key(id, channel));
    if (valid(current)) return current;
    // Migrate the former single-color key without losing existing preferences.
    if (channel === 'primary') {
      const legacy = localStorage.getItem(legacyKey(id));
      if (valid(legacy)) {
        localStorage.setItem(key(id, channel), legacy);
        localStorage.removeItem(legacyKey(id));
        return legacy;
      }
    }
    return null;
  }
  function storedDesign(id) {
    const finish = localStorage.getItem(key(id, 'finish'));
    const number = localStorage.getItem(key(id, 'number'));
    return {
      finish: ['matte', 'metallic'].includes(finish) ? finish : 'standard',
      number: /^\d{2}$/.test(number) ? number : '',
      rims: storedPaint(id, 'rims'),
      primary: storedPaint(id, 'primary'),
      secondary: storedPaint(id, 'secondary'),
    };
  }
  const paintColors = cars.map((_, id) => storedDesign(id));
  // Static meshes include the cabin, decals and trim. Keep them for the
  // studio only. The game renders the painted bodywork as CPU vertices.
  function capture(heap, blocks, base, start, end) {
    if (!byX.size) return;
    const words = new Uint32Array(heap.buffer);
    const ptr = v => blocks[Math.floor((v-base)/65536)] / 4 + (v % 65536) * 24;
    for (let v = start; v < end; v += 3) {
      const x = words[ptr(v)];
      const info = byX.get(x);
      if (!info || v + info.size > end) continue;
      const {id, size, hash, section} = info;
      let fingerprint = 2166136261;
      for (let triangle = 0; triangle < size; triangle += 3) {
        const first = ptr(v + triangle);
        const second = ptr(v + triangle + 1);
        const third = ptr(v + triangle + 2);
        fingerprint = Math.imul(fingerprint ^ words[first], 16777619) >>> 0;
        fingerprint = Math.imul(fingerprint ^ words[first + 1], 16777619) >>> 0;
        fingerprint = Math.imul(fingerprint ^ words[first + 2], 16777619) >>> 0;
        fingerprint = Math.imul(fingerprint ^ words[second], 16777619) >>> 0;
        fingerprint = Math.imul(fingerprint ^ words[third + 1], 16777619) >>> 0;
      }
      if (fingerprint !== hash) continue;
      const original = new Uint32Array(size * 24);
      for (let n = 0; n < size; n++) {
        const p = ptr(v+n);
        original.set(words.subarray(p,p+24), n*24);
      }
      models[id].set(section, original);
      byX.delete(x);
      if (models[id].size === 3 && id === selected()) refresh();
      if (!byX.size) break;
      v += size-3;
    }
  }

  const surfaces = new Map();
  const views = cars.map(() => new Set());
  const faces = cars.map(() => new Set());
  let scratch = new Uint32Array(0);
  // R3DVertex stores position at words 0..2 and normal at 3..5. Only
  // positions need the instance translation removed before inverse rotation.
  const panelVertexOffsets = [0, 3];
  const instanceCopy = new Uint32Array(8 * 20);
  let activeModel = -1;
  function styleInstances(heap, u, queue, buffer) {
    const paint = paintColors[activeModel];
    if (!paint || (!paint.rims && !paint.number) || u[32] < 8) return;
    const words = new Uint32Array(heap.buffer, u[33], u[32]*20);
    const base = Paint.vehicleBase(words, activeModel);
    if (base < 0) return;
    instanceCopy.set(words.subarray(base, base+160));
    if (paint.rims) {
      const rim = 0xa7000000 | parseInt(paint.rims.slice(1), 16);
      for (let i=4; i<8; i++) instanceCopy[i*20+18] = rim;
    }
    if (paint.number) {
      const number = 0xa8000000 | Number(paint.number);
      for (let i=0; i<4; i++) instanceCopy[i*20+19] = number;
    }
    queue.writeBuffer(buffer, base*4, instanceCopy);
  }
  function panels(heap, u) {
    activeModel = -1;
    if (!u[1] || u[1] % 3) return;
    const showroom = u[32] === 8 || u[32] === 9;
    let model = -1;
    if (!showroom) {
      const ram = ScudAP.engine?.ram;
      if (!ram || u[32] < 20) return;
      const stage = heap[ram + 0x104004];
      model = heap[ram + 0x104f47] - 4;
      if (stage < 19 || stage > 23 || !paintColors[model]) return;
    }
    const scene = new Uint32Array(heap.buffer, u[2], u[1] * 20);
    if (showroom) {
      for (let i = 0; i < scene.length; i += 60) {
        const tex = scene[i + 9];
        const id = Paint.SHOWROOM_BASES.indexOf(tex & ~0x80);
        if (id >= 0 && Paint.panelRole(id, true, tex, scene[i + 10], scene[i + 8])) {
          model = id;
          break;
        }
      }
      if (model < 0) return;
      captureView(heap, u, scene, model);
    }

    activeModel = model;
    const {primary, secondary} = targets[model];
    if (primary === null && secondary === null) return;
    const primaryFlag = Paint.panelFlags(model, Paint.PRIMARY, paintColors[model].finish);
    const secondaryFlag = Paint.panelFlags(model, Paint.SECONDARY, paintColors[model].finish);
    let copy;
    for (let i = 0; i < scene.length; i += 60) {
      const role = Paint.panelRole(model, showroom, scene[i + 9], scene[i + 10], scene[i + 8]);
      if (!role) continue;
      const target = role === Paint.PRIMARY ? primary : secondary;
      if (target === null) continue; // zero is a valid target (black)
      if (!copy) {
        // writeBuffer snapshots the data. Reuse this storage on the next frame
        // and never change the engine's shared memory.
        if (scratch.length < scene.length) scratch = new Uint32Array(scene.length + 4096);
        copy = scratch.subarray(0, scene.length);
        copy.set(scene);
      }
      const marker = role === Paint.PRIMARY ? primaryFlag : secondaryFlag;
      for (let k = i; k < i + 60; k += 20) {
        copy[k + 10] = (copy[k + 10] & ~Paint.FLAG_MASK) | marker;
        copy[k + 19] = (copy[k + 19] & 0xff) | target;
      }
    }
    return copy;
  }

  function captureView(heap, u, scene, model) {
    if (views[model].size === 8 || u[1] < 1500) return;
    const m=new Float32Array(heap.buffer,u[33],u[32]*20);
    const base=u[32]===9 ? 20 : 0;
    if (Math.abs(m[base+11]+6)>.01 || Math.abs(m[base+10]+1.64)>.02) return;
    const f=new Float32Array(heap.buffer,u[2],u[1]*20);
    // CPU panels are culled by the game's camera. Collect complementary
    // angles as the vehicle turns, keeping a single copy of each triangle.
    const sector = (Math.round(Math.atan2(m[base+2],m[base])*4/Math.PI)+8)%8;
    if (views[model].has(sector)) return;
    const vertices=surfaces.get(model) || [];
    for (let i=0;i<scene.length;i+=60) {
      const start = vertices.length;
      const material = Paint.panelRole(model, true, scene[i+9], scene[i+10], scene[i+8])
        || ((scene[i+8] >>> 24) < 255 ? .18 : .13);
      for(let j=i;j<i+60;j+=20) {
        for(const offset of panelVertexOffsets) {
          const x=f[j+offset]-(offset?0:m[base+9]);
          const y=f[j+offset+1]-(offset?0:m[base+10]);
          const z=f[j+offset+2]-(offset?0:m[base+11]);
          for(let a=base;a<base+9;a+=3) vertices.push(x*m[a]+y*m[a+1]+z*m[a+2]);
        }
        vertices.push(material);
      }
      const signature = Math.round(vertices[start] * 500) + ',' +
        Math.round(vertices[start + 1] * 500) + ',' + Math.round(vertices[start + 2] * 500) + ',' +
        Math.round(vertices[start + 7] * 500) + ',' + Math.round(vertices[start + 8] * 500) + ',' +
        Math.round(vertices[start + 9] * 500) + ',' + Math.round(vertices[start + 14] * 500) + ',' +
        Math.round(vertices[start + 15] * 500) + ',' + Math.round(vertices[start + 16] * 500);
      if (faces[model].has(signature)) vertices.length=start;
      else faces[model].add(signature);
    }
    if (!surfaces.size) el('Car').value = String(model);
    surfaces.set(model,vertices);
    views[model].add(sector);
    if (model===selected()) refresh();
  }

  const card = document.createElement('details');
  card.className = 'scud-card garage';
  card.innerHTML = `<summary>GT paint studio · Experimental</summary>
    <div class="scud-grid">
      <div class="studio"><canvas width="840" height="460" aria-label="Rotating 3D car paint preview"></canvas>
      <p class="studio-status"></p></div>
      <div class="swatches">
        <label>Vehicle<select id="paintCar">${cars.map(([name],i)=>'<option value="'+i+'">'+name+'</option>').join('')}</select></label>
        <label>Paint area<select id="paintArea"><option value="primary">Primary body color</option><option value="secondary">Secondary body color</option></select></label>
        <label>Paint color<input id="paintColor" type="color"></label>
        <label>HEX<input id="paintHex" maxlength="7" placeholder="#FF831A" spellcheck="false"></label>
        <p>Factory colors are approximate. Factory paint restores both original colors.</p>
        <div id="paintPalette" class="paint-palette" role="group" aria-label="Quick paint colors"></div>
        <div class="scud-actions"><button type="button" id="paintReset">Factory paint</button>
        <label><input id="paintSpin" type="checkbox" checked> Rotate</label></div>
        <label>Race number<input id="paintNumber" inputmode="numeric" maxlength="2" pattern="[0-9]{1,2}" placeholder="Factory"></label>
        <label>Wheel color<input type="color" id="paintRims"></label>
        <button type="button" id="paintRimReset">Factory wheels</button>
        <label>Custom paint finish<select id="paintFinish"><option value="standard">Standard</option>
        <option value="matte">Matte</option><option value="metallic">Metallic</option></select></label>
        <label>Preset<select id="paintSlot"></select></label>
        <div class="scud-actions"><button type="button" id="paintSave">Save preset</button>
        <button type="button" id="paintLoad">Load</button><button type="button" id="paintDelete">Delete</button></div>
        <label>Paint code<input id="paintCode" maxlength="40" spellcheck="false" placeholder="SRP1-0-FFD330-STOCK"></label>
        <div class="scud-actions"><button type="button" id="paintCopy">Copy code</button>
        <button type="button" id="paintApply">Apply code</button></div>
        <p id="paintFeedback" role="status"></p>
        <p>Drag to turn the model. Select primary or secondary paint independently. Clear Race number to restore the original markings. Wheel colors and numbers appear on the 3D models.</p>
      </div>
    </div>`;
  experimentalPanel.prepend(card);
  const el = suffix => card.querySelector('#paint' + suffix);
  const selected = () => +el('Car').value;
  const palette = [
    ['Azure Blue', '#2366e8'], ['Racing Red', '#d93636'],
    ['Golden Yellow', '#f2c230'], ['Emerald Green', '#239b68'],
    ['Midnight Black', '#202936'], ['Pearl White', '#f2f0e8'],
    ['Royal Violet', '#8056c7'], ['Carbon Silver', '#8c969f'],
  ];
  const paletteBox = card.querySelector('#paintPalette');
  const paletteStyle = document.createElement('style');
  paletteStyle.textContent = `.paint-palette{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 8px}.paint-swatch{width:28px;height:28px;border:2px solid #9aa4b2;border-radius:3px;cursor:pointer;position:relative}.paint-swatch[aria-pressed="true"]{outline:2px solid #f28b32;outline-offset:2px}.paint-swatch:focus-visible{outline:2px solid #fff;outline-offset:3px}`;
  card.appendChild(paletteStyle);
  // RAM phase 17 spans all three menus. Only substates 3 and 4 show
  // the four GT cards (including the blinking confirmation).
  function carSelect(heap) {
    const ram = ScudAP.engine?.ram;
    if (!ram || heap[ram + 0x104004] !== 17) return false;
    const step = heap[ram + 0x180337];
    return step === 3 || step === 4;
  }
  const cardOrder = [0, 2, 1, 3]; // Porsche, Ferrari, Viper, McLaren
  const channels = ['primary', 'secondary'];
  const targets = cars.map(() => ({}));
  const cardColors = new Float32Array(cardOrder.length * channels.length * 4);
  let hasOverrides;
  // Prepare both renderers' inputs together, only when local preferences change.
  // Alpha enables each override independently, so black is distinct from reset.
  function updatePaint() {
    let offset = 0;
    hasOverrides = false;
    for (const id of cardOrder) {
      for (const channel of channels) {
        const hex = paintColors[id][channel];
        const target = hex ? Paint.encodeTarget(0, hex) : null;
        targets[id][channel] = target;
        cardColors[offset] = (target >>> 24) / 255;
        cardColors[offset+1] = ((target >>> 16) & 255) / 255;
        cardColors[offset+2] = ((target >>> 8) & 255) / 255;
        cardColors[offset+3] = hex ? 1 : 0;
        if (hex) hasOverrides = true;
        offset += 4;
      }
    }
  }
  updatePaint();
  function cardPaint(data, offset) {
    data.set(cardColors, offset);
    return hasOverrides;
  }
  const swatches = palette.map(([name, hex]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'paint-swatch';
    button.style.background = hex;
    button.title = name;
    button.setAttribute('aria-label', name);
    button.addEventListener('click', () => change(hex));
    paletteBox.appendChild(button);
    return button;
  });
  function renderPalette(hex) {
    const current = hex.toLowerCase();
    swatches.forEach((button, i) => button.setAttribute('aria-pressed', String(current === palette[i][1])));
  }
  const status = card.querySelector('.studio-status');
  const canvas = card.querySelector('canvas');
  const spin = el('Spin');
  let render, rotation = .72, frame = null, last, visible = false;
  const presetKey = slot => 'scudap.gtPreset.' + selected() + '.' + slot;
  function refreshPresets() {
    const slot = el('Slot');
    const current = slot.value || '1';
    slot.replaceChildren();
    for (let i = 1; i <= 5; i++) {
      const code = localStorage.getItem(presetKey(i));
      slot.add(new Option(i + ' · ' + (code ? code.slice(7) : 'Empty'), String(i)));
    }
    slot.value = current;
    el('Load').disabled = el('Delete').disabled = !localStorage.getItem(presetKey(current));
  }
  function applyCode(text) {
    const paint = Paint.parsePaintCode(text);
    if (!paint) { el('Feedback').textContent = 'Invalid paint code.'; return false; }
    el('Car').value = String(paint.id);
    setFinish(paint.finish);
    setRims(paint.rims || null);
    setNumber(paint.number || '');
    for (const channel of channels) change(paint[channel], channel);
    refresh();
    el('Feedback').textContent = 'Applied to ' + cars[paint.id][0] + '.';
    return true;
  }
  const currentCode = () => Paint.paintCode(selected(), paintColors[selected()]);
  el('Slot').onchange = refreshPresets;
  el('Save').onclick = () => {
    localStorage.setItem(presetKey(el('Slot').value), currentCode());
    refreshPresets();
    el('Feedback').textContent = 'Preset saved.';
  };
  el('Delete').onclick = () => {
    localStorage.removeItem(presetKey(el('Slot').value));
    refreshPresets();
    el('Feedback').textContent = 'Preset removed.';
  };
  el('Load').onclick = () => applyCode(localStorage.getItem(presetKey(el('Slot').value)));
  el('Apply').onclick = () => applyCode(el('Code').value);
  el('Copy').onclick = async () => {
    el('Code').value = currentCode();
    try {
      await navigator.clipboard.writeText(el('Code').value);
      el('Feedback').textContent = 'Code copied.';
    } catch {
      el('Code').select();
      el('Feedback').textContent = 'Copy the selected code.';
    }
  };
  function refresh() {
    const id = selected();
    refreshPresets();
    el('Feedback').textContent = '';
    el('Finish').value = paintColors[id].finish;
    el('Number').value = paintColors[id].number;
    el('Rims').value = paintColors[id].rims || '#bcbcbc';
    el('RimReset').disabled = !paintColors[id].rims;
    const activeChannel = el('Area').value;
    const activeHex = paintColors[id][activeChannel] || cars[id][activeChannel === 'primary' ? 1 : 5];
    el('Hex').value = activeHex.toUpperCase();
    el('Hex').setCustomValidity('');
    el('Color').value = activeHex;
    status.textContent = models[id].size === 3 ? '' : 'Choose colors now. Start Single Player to load the 3D preview from your ROM.';
    if (!status.textContent && !surfaces.has(id)) status.textContent = 'Highlight this GT car on the vehicle selection screen to load its bodywork.';
    canvas.hidden = !!status.textContent;
    renderPalette(activeHex);
    requestDraw();
  }
  function change(hex, channel = el('Area').value) {
    const id = selected();
    paintColors[id][channel] = hex;
    updatePaint();
    if (hex) localStorage.setItem(key(id, channel), hex);
    else localStorage.removeItem(key(id, channel));
    const display = hex || cars[id][channel === 'primary' ? 1 : 5];
    el('Hex').setCustomValidity('');
    el('Hex').value = display.toUpperCase();
    el('Color').value = display;
    renderPalette(display);
    requestDraw();
  }
  function setNumber(value) {
    const id = selected();
    const number = /^\d{1,2}$/.test(value) ? value.padStart(2, '0') : '';
    paintColors[id].number = number;
    if (number) localStorage.setItem(key(id, 'number'), number);
    else localStorage.removeItem(key(id, 'number'));
    requestDraw();
  }
  el('Number').oninput = e => {
    const value = e.target.value.replace(/\D/g, '').slice(0, 2);
    e.target.value = value;
    setNumber(value);
  };
  el('Number').onblur = () => { el('Number').value = paintColors[selected()].number; };
  function setRims(hex) {
    const id = selected();
    paintColors[id].rims = hex;
    if (hex) localStorage.setItem(key(id,'rims'),hex);
    else localStorage.removeItem(key(id,'rims'));
    el('Rims').value = hex || '#bcbcbc';
    el('RimReset').disabled = !hex;
    requestDraw();
  }
  el('Rims').oninput = e => setRims(e.target.value);
  el('RimReset').onclick = () => setRims(null);
  function setFinish(finish) {
    paintColors[selected()].finish = finish;
    if (finish === 'standard') localStorage.removeItem(key(selected(), 'finish'));
    else localStorage.setItem(key(selected(), 'finish'), finish);
    requestDraw();
  }
  el('Finish').onchange = () => setFinish(el('Finish').value);
  function resetFactoryPaint() {
    setFinish('standard');
    setRims(null);
    setNumber('');
    const id = selected();
    for (const channel of channels) {
      paintColors[id][channel] = null;
      localStorage.removeItem(key(id, channel));
    }
    localStorage.removeItem(legacyKey(id));
    updatePaint();
    refresh();
  }
  el('Car').onchange = refresh;
  el('Area').onchange = refresh;
  el('Color').oninput = e => change(e.target.value);
  el('Hex').oninput = e => {
    const hex = '#' + e.target.value.trim().replace(/^#/, '');
    if (valid(hex)) change(hex);
    else e.target.setCustomValidity('Enter six hexadecimal digits.');
  };
  el('Reset').onclick = resetFactoryPaint;
  canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); spin.checked = false; };
  canvas.onpointermove = e => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    rotation += e.movementX * .015;
    requestDraw();
  };
  window.ScudAP.garage = {capture, panels, styleInstances, carSelect, cardPaint, refresh, applyCode, currentCode};
  refresh();

  function createPreview() {
    const gl = canvas.getContext('webgl', {alpha:true, antialias:true});
    if (!gl) { status.textContent = 'WebGL unavailable. Paint selection still works.'; return null; }
    const program = gl.createProgram();
    function shader(type, source) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh,source); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(program,sh);
    }
    shader(gl.VERTEX_SHADER, `
      attribute vec3 position, normal;
      attribute float material;
      attribute vec2 plateUV;
      varying vec3 plate;
      uniform float angle;
      uniform vec2 finish;
      uniform vec4 rim;
      uniform vec3 paintPrimary, paintSecondary;
      varying vec3 color;
      vec3 rotate(vec3 v) {
        float c=cos(angle), s=sin(angle);
        vec3 p=vec3(c*v.x+s*v.z,v.y,c*v.z-s*v.x);
        return vec3(p.x,.92*p.y-.39*p.z,.39*p.y+.92*p.z);
      }
      void main(){
        plate=vec3(plateUV,material>3.5?1.:0.);
        vec3 p=rotate(position-vec3(0.,.44,.14));
        vec3 n=normalize(rotate(normal));
        float w=8.0-p.z;
        gl_Position=vec4(p.x*2.48,p.y*4.53,-p.z,w);
        vec3 base=material>1.5?paintSecondary:material>0.5?paintPrimary:vec3(material*.72,material*.9,material*1.25);
        if (material>3.5) base=vec3(.38);
        else if (material>2.5) base=mix(vec3(.4,.42,.45),rim.rgb,rim.a);
        float diffuse=.57+.48*abs(dot(n,normalize(vec3(.35,.8,.5))));
        float gleam=pow(abs(dot(n,normalize(vec3(.1,.6,1.)))),18.);
        float effect=material>2.5?0.:material>1.5?finish.y:material>0.5?finish.x:0.;
        float shine=effect>1.5?.68:effect>.5?.02:.34;
        color=base*diffuse+vec3(shine*gleam+.05*pow(1.-abs(n.z),2.));
      }`);
    shader(gl.FRAGMENT_SHADER, `
      precision highp float;
      varying vec3 color;
      varying vec3 plate;
      uniform vec2 digits;
      void main(){
        vec3 pixel=color;
        if(plate.z>.5 && digits.x>=0.){
          vec2 uv=fract(plate.xy);
          vec2 p=floor(vec2(fract(uv.x*2.)*4.-.5,uv.y*8.-1.5));
          float font=uv.x>=.5?digits.y:digits.x;
          float ink=mod(floor(font/exp2(14.-p.y*3.-p.x)),2.);
          pixel=ink>.5 && p.x>=0. && p.y>=0. && p.x<3. && p.y<5. ? vec3(.02,.04,.06) : vec3(.98);
        }
        gl_FragColor=vec4(pixel,1.);
      }`);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    for (const [name,n,offset] of [['position',3,0],['normal',3,12],['material',1,24],['plateUV',2,28]]) {
      const a=gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a,n,gl.FLOAT,false,36,offset);
    }
    const angle=gl.getUniformLocation(program,'angle');
    const finish=gl.getUniformLocation(program,'finish');
    const digits=gl.getUniformLocation(program,'digits');
    const rim=gl.getUniformLocation(program,'rim');
    const paintPrimary=gl.getUniformLocation(program,'paintPrimary');
    const paintSecondary=gl.getUniformLocation(program,'paintSecondary');
    let count=0, loadedId, loadedLength;
    function load(id) {
      // All three static sections are ready before the canvas is shown.
      // Body triangles only accumulate as new showroom angles are captured.
      const body = surfaces.get(id);
      if (id === loadedId && body.length === loadedLength) return;
      const vertices = [];
      for (let i=0; i<body.length; i+=7) {
        vertices.push(body[i],body[i+1],body[i+2],body[i+3],body[i+4],body[i+5],body[i+6],0,0);
      }
      for (const raw of models[id].values()) {
        const f=new Float32Array(raw.buffer);
        for (let i=0;i<raw.length;i+=24) {
          const material = Math.min(.4, Math.max(.095, (raw[i+14] & 255) / 320));
          const badge = (raw[i+16] & 0xffffff3f) === 0x02660400;
          vertices.push(f[i],f[i+1],f[i+2],f[i+6],f[i+7],f[i+8],badge ? 4 : material,f[i+12],f[i+13]);
        }
      }
      // Wheels are separate animated instances. Fit the tires to each wheelbase.
      for (const side of [-1,1]) for (const z of [-cars[id][2],cars[id][3]]) {
        const ring=(x,r,t)=>[side*x,.33+Math.sin(t)*r,z+Math.cos(t)*r];
        for(let i=0;i<32;i++) {
          const a=i*Math.PI/16,b=(i+1)*Math.PI/16;
          for(const [x,r,y,s,m] of [[.62,.33,.89,.33,.045],[.89,.33,.89,.24,.05],[.89,.24,.89,.18,.4],[.89,.18,.89,.05,i%4<2?.13:.37],[.89,.05,.89,0,.4]]) {
            for(const p of [ring(x,r,a),ring(y,s,a),ring(y,s,b),ring(x,r,a),ring(y,s,b),ring(x,r,b)])
              vertices.push(...p,side,0,0,m >= .37 ? 3 : m,0,0);
          }
        }
      }
      count=vertices.length/9;
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
      loadedId = id;
      loadedLength = body.length;
    }
    let previousPrimary, previousSecondary;
    return {draw(id) {
      load(id);
      const primary = paintColors[id].primary || cars[id][1];
      const secondary = paintColors[id].secondary || cars[id][5];
      if (primary !== previousPrimary || secondary !== previousSecondary) {
        const primaryRgb = parseInt(primary.slice(1), 16);
        const secondaryRgb = parseInt(secondary.slice(1), 16);
        gl.uniform3f(paintPrimary, (primaryRgb >> 16) / 255, ((primaryRgb >> 8) & 255) / 255, (primaryRgb & 255) / 255);
        gl.uniform3f(paintSecondary, (secondaryRgb >> 16) / 255, ((secondaryRgb >> 8) & 255) / 255, (secondaryRgb & 255) / 255);
        previousPrimary = primary;
        previousSecondary = secondary;
      }
      const material = paintColors[id].finish === 'metallic' ? 2 : paintColors[id].finish === 'matte' ? 1 : 0;
      const number = paintColors[id].number;
      gl.uniform2f(digits,Paint.digits[number[0]] ?? -1,Paint.digits[number[1]] ?? -1);
      const wheel = parseInt(paintColors[id].rims?.slice(1) || '0', 16);
      gl.uniform4f(rim, (wheel>>16)/255, ((wheel>>8)&255)/255, (wheel&255)/255, paintColors[id].rims ? 1 : 0);
      gl.uniform2f(finish, paintColors[id].primary ? material : 0, paintColors[id].secondary ? material : 0);
      gl.uniform1f(angle,rotation);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES,0,count);
    }};
  }
  function requestDraw() {
    if (frame === null && visible && !canvas.hidden) frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = null;
    if (!visible || !card.open || canvas.hidden) return;
    if (!render) render = createPreview();
    if (!render) return;
    if (spin.checked) rotation += Math.min(60, now - last) * .00048;
    last = now;
    render.draw(selected());
    if (spin.checked) requestDraw();
  }
  function resume() {
    visible = card.open && !document.hidden && !!card.getClientRects().length;
    if (!visible && frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
    last = performance.now();
    requestDraw();
  }
  ScudAP.refreshGarage = () => {
    // A settings import writes local storage directly.
    for (const [id, colors] of paintColors.entries()) {
      Object.assign(colors, storedDesign(id));
    }
    updatePaint();
    refresh();
  };
  spin.onchange = resume;
  document.addEventListener('visibilitychange', resume);
  card.ontoggle=resume;
  new ResizeObserver(resume).observe(card);
  }

  function mountGarage() {
    const experimentalPanel = document.getElementById('experimentalPanel');
    if (!experimentalPanel) return false;
    initializeGarage(experimentalPanel);
    return true;
  }

  if (!mountGarage()) {
    const observer = new MutationObserver(() => {
      if (mountGarage()) observer.disconnect();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
})();

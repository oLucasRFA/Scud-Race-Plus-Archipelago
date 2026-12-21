'use strict';
// Meshes stay in this process. Identify body sections by vertex count and a
// fingerprint of model-space positions in the pinned Model 3 renderer.
(() => {
  const ScudAP = window.ScudAP || {};
  const D = window.ScudAPData || {
    PAINT_SCHEMES: ['Azure Blue','Racing Red','Golden Yellow','Emerald Green','Midnight Black','Pearl White','Royal Violet','Carbon Silver'],
    paintItem: name => 'Paint Scheme: ' + name,
  };
  const cars = [
    ['Porsche 911 GT2', '#ffd330', 1.05, 1.30, [[1230,1059512320,2833246157],[942,1028521984,3559811661],[486,3205177344,713786093]]],
    ['Dodge Viper GTS-R', '#346ddd', 1.20, 1.24, [[966,1059840000,2814099821],[387,3206717440,2819548687],[354,1027735552,3213822781]]],
    ['Ferrari F40', '#ffd62f', 1.15, 1.42, [[1227,1061003264,1613052207],[420,3209297920,559688309],[696,3201646592,3240266597]]],
    ['McLaren F1 GTR', '#ff831a', 1.13, 1.61, [[1260,3197386752,952124117],[1041,3184197632,3290767655],[714,1053687808,3493372957]]],
  ];
  const byX = new Map(), models = cars.map(() => new Map());
  const primaryBodyColors = cars.map(() => null);
  cars.forEach((car, id) => car[4].forEach(([size, x, hash], section) =>
    byX.set(x, {size, hash, id, section})));
  const key = id => 'scudap.paint.' + id;
  const valid = value => /^#[0-9a-f]{6}$/i.test(value);
  let current, queue, generation, parts = [];
  function body(words, i) {
    const rgb = words[i + 14];
    // Preserve unlit black trim, glass, lamps and transparent faces.
    return !(words[i + 23] & 2) && words[i + 15] === 0x3f800000 &&
      (rgb === 0xffffff || rgb === 0x444444 || rgb === 0xcccccc || rgb === 0xfba || rgb === 0x80ff ||
       rgb === 0xb2b2b2 || rgb === 0x666666 || rgb === 0x545454 || rgb === 0x333333);
  }
  function findPrimaryBodyColor(id) {
    const frequencies = new Map();
    for (const section of models[id].values()) {
      for (let i = 0; i < section.length; i += 24) {
        if (!body(section, i)) continue;
        const color = section[i + 14] >>> 0;
        frequencies.set(color, (frequencies.get(color) || 0) + 1);
      }
    }
    let primary = null, highest = 0;
    for (const [color, count] of frequencies) {
      if (count > highest) { primary = color; highest = count; }
    }
    return primary;
  }
  function paint(part) {
    const locked = typeof randomizedPaints === 'function' && randomizedPaints()
      && typeof canUseCustomColor === 'function' && !canUseCustomColor();
    const hex = locked ? null : localStorage.getItem(key(part.id));
    const primary = primaryBodyColors[part.id];
    const data = part.original.slice();
    if (valid(hex) && primary !== null) {
      const color = parseInt(hex.slice(1),16);
      for (let i = 0; i < data.length; i += 24) {
        if (!body(data,i) || (data[i+14] >>> 0) !== primary) continue;
        data[i+14] = ((color & 255) << 16) | (color & 0xff00) | (color >>> 16);
        data[i+17] |= 0x80000000;
      }
    }
    queue.writeBuffer(current.statics, part.offset * 96, data);
  }
  function capture(heap, blocks, base, start, end, pull, gpu) {
    if (pull !== current || generation !== pull.generation) {
      current = pull; generation = pull.generation; parts = []; queue = gpu;
    }
    const words = new Uint32Array(heap.buffer);
    const ptr = v => blocks[Math.floor((v-base)/65536)] / 4 + (v % 65536) * 24;
    for (let v = start; v < end; v += 3) {
      const info = byX.get(words[ptr(v)]);
      if (!info || v + info.size > end) continue;
      const {id, size, hash, section} = info;
      let fingerprint = 2166136261;
      for (let triangle = 0; triangle < size; triangle += 3) {
        for (const index of [0,1,2,24,49]) {
          const word = words[ptr(v + triangle + Math.floor(index / 24)) + index % 24];
          fingerprint = Math.imul(fingerprint ^ word, 16777619) >>> 0;
        }
      }
      if (fingerprint !== hash) continue;
      const original = new Uint32Array(size * 24);
      for (let n = 0; n < size; n++) {
        const p = ptr(v+n);
        original.set(words.subarray(p,p+24), n*24);
      }
      const part = { id, offset:v, original };
      parts.push(part);
      if (localStorage.getItem(key(id))) paint(part);
      if (!models[id].has(section)) {
        models[id].set(section, original);
        if (models[id].size === 3) {
          primaryBodyColors[id] = findPrimaryBodyColor(id);
          if (id === selected()) refresh();
        }
      }
      v += size-3;
    }
  }

  const paintColors = cars.map((_,id) => localStorage.getItem(key(id)));
  // The renderer sends reflective panels separately in camera space. In the
  // showroom, invert the rigid car transform to recover local coordinates.
  const surfaces = new Map();
  const views = cars.map(() => new Set());
  const faces = cars.map(() => new Set());
  const textureIds = [0x4800400, 0x4880400, 0x4800600, 0x4880600];
  function panels(heap, u, pull, gpu) {
    if (!u[1] || !u[32] || !pull.cpu) return;
    const scene = new Uint32Array(heap.buffer,u[2],u[1]*20);
    const showroom = u[32] === 8 || u[32] === 9;
    if (!showroom && u[32] < 20) return;
    let driver = -1;
    if (!showroom) {
      const ram = window.ScudAP.engine.ram;
      if (!ram || ![19,20,21,22,23].includes(heap[ram+0x104004])) return;
      driver = heap[ram+0x104f47]-4;
      if (driver < 0 || driver > 3) return;
    }
    const colors = paintColors;
    if (!showroom && !colors.some(Boolean)) return;
    // Reflective panels use a separate render pass from the body's static
    // geometry. Identify each model's dominant opaque source color first.
    const panelColorCounts = new Map();
    for (let i=0; i<scene.length; i+=60) {
      const tex = scene[i+9];
      const id = showroom ? textureIds.indexOf(tex & 0xfffffe00)
        : (tex & 0xfffffe00) === 0x4a00400 ? driver : -1;
      if (id < 0 || (tex & 511) > 256 || (scene[i+10] & 0x500) !== 0x500
          || (scene[i+8] >>> 24) !== 255) continue;
      const rgb = scene[i+8] & 0x00ffffff;
      const key = id + ':' + rgb;
      panelColorCounts.set(key, (panelColorCounts.get(key) || 0) + 1);
    }
    const primaryPanelColors = new Map();
    for (const [key, count] of panelColorCounts) {
      const split = key.indexOf(':');
      const id = Number(key.slice(0, split)), rgb = Number(key.slice(split + 1));
      const previous = primaryPanelColors.get(id);
      if (!previous || count > previous.count) primaryPanelColors.set(id, { rgb, count });
    }
    let copy, model = -1;
    for (let i=0; i<scene.length; i+=60) {
      const tex=scene[i+9];
      const id=showroom ? textureIds.indexOf(tex & 0xfffffe00)
        : (tex & 0xfffffe00) === 0x4a00400 ? driver : -1;
      if (id<0 || (tex & 511)>256 || (scene[i+10]&0x500)!==0x500) continue;
      if (showroom) model=id;
      const hex=colors[id];
      const primary = primaryPanelColors.get(id);
      if (!hex || !valid(hex) || !primary || (scene[i+8]>>>24)!==255
          || (scene[i+8] & 0x00ffffff) !== primary.rgb) continue;
      if (!copy) copy=scene.slice();
      const color=parseInt(hex.slice(1),16);
      for (let k=i;k<i+60;k+=20) {
        copy[k+8]=0xff000000 | ((color & 255)<<16) | (color & 0xff00) | (color>>>16);
        copy[k+10]|=0x80000000;
      }
    }
    if (copy) gpu.writeBuffer(pull.cpu,0,copy);
    if (model<0 || views[model].size === 8 || u[1]<1500) return;
    const m=new Float32Array(heap.buffer,u[33],u[32]*20);
    const base=u[32]===9 ? 20 : 0;
    if (Math.abs(m[base+11]+6)>.01 || Math.abs(m[base+10]+1.64)>.02) return;
    const f=new Float32Array(heap.buffer,u[2],u[1]*20);
    // CPU panels are culled by the game's camera. Collect complementary
    // angles as the vehicle turns, keeping a single copy of each triangle.
    const sector = (Math.round(Math.atan2(m[base+2],m[base])*4/Math.PI)+8)%8;
    if (views[model].has(sector)) return;
    views[model].add(sector);
    const vertices=surfaces.get(model) || [];
    for (let i=0;i<scene.length;i+=60) {
      const start = vertices.length;
      const material=(scene[i+8]>>>24)<255 ? .18 : (scene[i+10]&1) ? 1 : .13;
      for(let j=i;j<i+60;j+=20) {
        for(const offset of [0,3]) {
          const x=f[j+offset]-(offset?0:m[base+9]);
          const y=f[j+offset+1]-(offset?0:m[base+10]);
          const z=f[j+offset+2]-(offset?0:m[base+11]);
          for(let a=base;a<base+9;a+=3) vertices.push(x*m[a]+y*m[a+1]+z*m[a+2]);
        }
        vertices.push(material);
      }
      const signature = [0,1,2,7,8,9,14,15,16].map(k => Math.round(vertices[start+k]*500)).join(',');
      if (faces[model].has(signature)) vertices.length=start;
      else faces[model].add(signature);
    }
    if (!surfaces.size) el('Car').value = String(model);
    surfaces.set(model,vertices);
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
        <label>Paint color<input id="paintColor" type="color"></label>
        <label>HEX<input id="paintHex" maxlength="7" placeholder="#FF831A" spellcheck="false"></label>
        <div id="paintPalette" class="paint-palette" role="group" aria-label="Archipelago paint unlocks"></div>
        <div class="scud-actions"><button type="button" id="paintReset">Factory paint</button>
        <label><input id="paintSpin" type="checkbox" checked> Rotate</label></div>
        <p>Drag to turn the model. Local paint changes the primary body color while preserving secondary materials, trim, glass and decals.</p>
      </div>
    </div>`;
  document.getElementById('experimentalPanel').prepend(card);
  const el = suffix => card.querySelector('#paint' + suffix);
  const selected = () => +el('Car').value;
  const paletteColors = ['#2366E8','#D93636','#F2C230','#239B68','#202936','#F2F0E8','#8056C7','#8C969F'];
  const palette = D.PAINT_SCHEMES.map((name, i) => ({ name, hex: paletteColors[i] }));
  const paletteBox = card.querySelector('#paintPalette');
  const paletteStyle = document.createElement('style');
  paletteStyle.textContent = `.paint-palette{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 8px}.paint-swatch{width:28px;height:28px;border:2px solid #9aa4b2;border-radius:3px;cursor:pointer;position:relative}.paint-swatch:disabled{opacity:.28;cursor:not-allowed;filter:grayscale(1)}.paint-swatch[aria-pressed="true"]{outline:2px solid #f28b32;outline-offset:2px}.paint-swatch:focus-visible{outline:2px solid #fff;outline-offset:3px}`;
  card.appendChild(paletteStyle);
  const randomizedPaints = () => !!(ScudAP.client?.isConnected && ScudAP.client.slotData?.paint_unlocks);
  const paintUnlocked = name => !randomizedPaints() || !!ScudAP.game?.has(D.paintItem(name));
  const canUseCustomColor = () => !randomizedPaints() || palette.some(p => paintUnlocked(p.name));
  function renderPalette() {
    const current = localStorage.getItem(key(selected())) || cars[selected()][1];
    paletteBox.innerHTML = '';
    for (const paint of palette) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'paint-swatch';
      button.style.background = paint.hex;
      button.title = paintUnlocked(paint.name) ? paint.name : paint.name + ' · locked';
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-pressed', current.toLowerCase() === paint.hex.toLowerCase() ? 'true' : 'false');
      button.disabled = !paintUnlocked(paint.name);
      button.addEventListener('click', () => { if (paintUnlocked(paint.name)) change(paint.hex); });
      paletteBox.appendChild(button);
    }
    const editable = canUseCustomColor();
    el('Color').disabled = !editable;
    el('Hex').disabled = !editable;
    if (randomizedPaints() && !editable) {
      status.textContent = 'Unlock a GT paint scheme through Archipelago to customize this car.';
    } else if (status.textContent.startsWith('Unlock a GT paint')) {
      status.textContent = '';
    }
  }
  const status = card.querySelector('.studio-status');
  const canvas = card.querySelector('canvas');
  let render, rotation = .72;
  function refresh() {
    const id = selected();
    // Reapply without deleting saved colors. Locked colors are temporarily
    // hidden from the game and restored automatically after an unlock.
    for (const part of parts) paint(part);
    const hex = localStorage.getItem(key(id)) || cars[id][1];
    el('Hex').value = hex.toUpperCase();
    el('Hex').setCustomValidity('');
    el('Color').value = hex;
    status.textContent = models[id].size === 3 ? '' : 'Start Single Player to load the 3D model from your ROM.';
    if (!status.textContent && !surfaces.has(id)) status.textContent = 'Highlight this GT car on the vehicle selection screen to load its bodywork.';
    canvas.hidden = !!status.textContent;
    if (render && !canvas.hidden) render.load(id);
    renderPalette();
  }
  function change(hex) {
    if (hex && randomizedPaints() && !canUseCustomColor()) return;
    paintColors[selected()] = hex;
    if (hex) localStorage.setItem(key(selected()),hex);
    else localStorage.removeItem(key(selected()));
    for (const part of parts) if (part.id === selected()) paint(part);
    el('Hex').setCustomValidity('');
    el('Hex').value = (hex || cars[selected()][1]).toUpperCase();
    el('Color').value = el('Hex').value;
    renderPalette();
  }
  el('Car').onchange = refresh;
  el('Color').oninput = e => change(e.target.value);
  el('Hex').oninput = e => {
    const hex = '#' + e.target.value.trim().replace(/^#/, '');
    if (valid(hex)) change(hex);
    else e.target.setCustomValidity('Enter six hexadecimal digits.');
  };
  el('Reset').onclick = () => change(null);
  ScudAP.client?.on('items', refresh);
  ScudAP.client?.on('connected', refresh);
  ScudAP.client?.on('disconnected', refresh);
  canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); el('Spin').checked = false; };
  canvas.onpointermove = e => { if (canvas.hasPointerCapture(e.pointerId)) rotation += e.movementX * .015; };
  window.ScudAP.garage = {capture, panels, refresh};
  window.ScudAP.refreshGarage = refresh;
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
      uniform float angle;
      uniform vec3 paint;
      varying vec3 color;
      vec3 rotate(vec3 v) {
        float c=cos(angle), s=sin(angle);
        vec3 p=vec3(c*v.x+s*v.z,v.y,c*v.z-s*v.x);
        return vec3(p.x,.92*p.y-.39*p.z,.39*p.y+.92*p.z);
      }
      void main(){
        vec3 p=rotate(position-vec3(0.,.44,.14));
        vec3 n=normalize(rotate(normal));
        float w=8.0-p.z;
        gl_Position=vec4(p.x*2.48,p.y*4.53,-p.z,w);
        vec3 base=material>0.5?paint:vec3(material*.72,material*.9,material*1.25);
        float diffuse=.57+.48*abs(dot(n,normalize(vec3(.35,.8,.5))));
        float gleam=pow(abs(dot(n,normalize(vec3(.1,.6,1.)))),18.);
        color=base*diffuse+vec3(.34*gleam+.05*pow(1.-abs(n.z),2.));
      }`);
    shader(gl.FRAGMENT_SHADER, 'precision mediump float; varying vec3 color; void main(){gl_FragColor=vec4(color,1.);}');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    for (const [name,n,offset] of [['position',3,0],['normal',3,12],['material',1,24]]) {
      const a=gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a,n,gl.FLOAT,false,28,offset);
    }
    const angle=gl.getUniformLocation(program,'angle'), paint=gl.getUniformLocation(program,'paint');
    let count=0;
    function load(id) {
      const vertices=(surfaces.get(id) || []).slice();
      for (const raw of models[id].values()) {
        const f=new Float32Array(raw.buffer);
        for (let i=0;i<raw.length;i+=24) {
          const material=body(raw,i)?1:Math.min(.4,Math.max(.095,(raw[i+14]&255)/320));
          vertices.push(f[i],f[i+1],f[i+2],f[i+6],f[i+7],f[i+8],material);
        }
      }
      // Wheels are separate animated instances. Fit the tires to each wheelbase.
      for (const side of [-1,1]) for (const z of [-cars[id][2],cars[id][3]]) {
        const ring=(x,r,t)=>[side*x,.33+Math.sin(t)*r,z+Math.cos(t)*r];
        for(let i=0;i<32;i++) {
          const a=i*Math.PI/16,b=(i+1)*Math.PI/16;
          for(const [x,r,y,s,m] of [[.62,.33,.89,.33,.045],[.89,.33,.89,.24,.05],[.89,.24,.89,.18,.4],[.89,.18,.89,.05,i%4<2?.13:.37],[.89,.05,.89,0,.4]]) {
            for(const p of [ring(x,r,a),ring(y,s,a),ring(y,s,b),ring(x,r,a),ring(y,s,b),ring(x,r,b)])
              vertices.push(...p,side,0,0,m);
          }
        }
      }
      count=vertices.length/7;
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
    }
    return {load,draw() {
      const rgb = parseInt(el('Color').value.slice(1),16);
      gl.uniform3f(paint,(rgb>>16)/255,((rgb>>8)&255)/255,(rgb&255)/255);
      gl.uniform1f(angle,rotation);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES,0,count);
    }};
  }
  let frame, last;
  function tick(now) {
    if (!card.open || !card.getClientRects().length) return;
    if (render && !canvas.hidden) {
      if (el('Spin').checked) rotation += Math.min(60,now-last)*.00048;
      render.draw();
    }
    last=now; frame=requestAnimationFrame(tick);
  }
  function resume() {
    cancelAnimationFrame(frame);
    if (!card.open || !card.getClientRects().length) return;
    if (!render) { render=createPreview(); if (render) refresh(); }
    last=performance.now(); frame=requestAnimationFrame(tick);
  }
  ScudAP.refreshGarage=refresh;
  card.ontoggle=resume;
  new ResizeObserver(resume).observe(card);
})();

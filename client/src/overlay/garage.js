'use strict';
// Meshes stay in this process. Identify body sections by vertex count and a
// fingerprint of model-space positions in the pinned Model 3 renderer.
(() => {
  const ScudAP = window.ScudAP || {};
  const D = window.ScudAPData || {
    PAINT_SCHEMES: ['Azure Blue','Racing Red','Golden Yellow','Emerald Green','Midnight Black','Pearl White','Royal Violet','Carbon Silver'],
    paintItem: name => 'Paint Scheme: ' + name,
  };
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
  const primaryBodyColors = cars.map(() => null);
  const secondaryBodyColors = cars.map(() => null);
  const emptyPaintColors = cars.map(() => Object.freeze({ primary: null, secondary: null }));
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
  const paintColors = cars.map((_, id) => ({
    primary: storedPaint(id, 'primary'),
    secondary: storedPaint(id, 'secondary'),
  }));
  const hasAnyPaint = id => !!(paintColors[id].primary || paintColors[id].secondary);
  let current, queue, generation, parts = [];

  function body(words, i) {
    const rgb = words[i + 14] >>> 0;
    const flags = words[i + 17] >>> 0;
    // Do not classify emissive, alpha-tested or translucent materials as paint.
    return !(words[i + 23] & 2) && words[i + 15] === 0x3f800000 &&
      !(flags & Paint.PROTECTED_FLAGS) &&
      (rgb === 0xffffff || rgb === 0x444444 || rgb === 0xcccccc || rgb === 0xfba || rgb === 0x80ff ||
       rgb === 0xb2b2b2 || rgb === 0x666666 || rgb === 0x545454 || rgb === 0x333333);
  }

  function findBodyMaterials(id) {
    const frequencies = new Map();
    for (const section of models[id].values()) {
      for (let i = 0; i < section.length; i += 24) {
        if (!body(section, i)) continue;
        const color = section[i + 14] >>> 0;
        frequencies.set(color, (frequencies.get(color) || 0) + 1);
      }
    }
    return Paint.classifyMaterials(frequencies);
  }

  function paint(part) {
    const locked = randomizedPaints() && !canUseCustomColor();
    const colors = locked ? emptyPaintColors[part.id] : paintColors[part.id];
    const primary = primaryBodyColors[part.id];
    const secondary = secondaryBodyColors[part.id];
    const primaryHex = primary === null ? null : colors.primary;
    const secondaryHex = secondary === null ? null : colors.secondary;
    // The renderer just uploaded the factory mesh. A newly captured angle
    // or a UI refresh must not copy and upload every unchanged car again.
    if (part.primaryHex === primaryHex && part.secondaryHex === secondaryHex) return;
    let data = part.original;
    if (primaryHex || secondaryHex) {
      data = data.slice();
      for (let i = 0; i < data.length; i += 24) {
        if (!body(data, i)) continue;
        const source = data[i + 14] >>> 0;
        const isPrimary = source === primary;
        const hex = isPrimary ? primaryHex : source === secondary ? secondaryHex : null;
        if (!hex) continue;
        const marker = isPrimary ? Paint.PRIMARY_FLAG : Paint.SECONDARY_FLAG;
        data[i + 17] = ((data[i + 17] & ~Paint.FLAG_MASK) | marker) >>> 0;
        data[i + 22] = Paint.encodeTarget(data[i + 22], hex);
      }
    }
    queue.writeBuffer(current.statics, part.offset * 96, data);
    part.primaryHex = primaryHex;
    part.secondaryHex = secondaryHex;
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
      const part = { id, offset:v, original, primaryHex: null, secondaryHex: null };
      parts.push(part);
      if (!models[id].has(section)) {
        models[id].set(section, original);
        if (models[id].size === 3) {
          const materials = findBodyMaterials(id);
          primaryBodyColors[id] = materials.primary;
          secondaryBodyColors[id] = materials.secondary;
          // Saved paint also belongs to cars that aren't selected in the studio.
          if (id === selected()) refresh();
          else if (hasAnyPaint(id)) {
            for (const other of parts) if (other.id === id) paint(other);
          }
        }
      } else if (hasAnyPaint(id)) {
        paint(part);
      }
      v += size-3;
    }
  }

  // Reflective panels are sent through the CPU vertex path; use the same two
  // material roles and packed shader targets as the static model geometry.
  const surfaces = new Map();
  const views = cars.map(() => new Set());
  const faces = cars.map(() => new Set());
  const textureIds = [0x4800400, 0x4880400, 0x4800600, 0x4880600];
  // R3DVertex stores position at words 0..2 and normal at 3..5. Only
  // positions need the instance translation removed before inverse rotation.
  const panelVertexOffsets = [0, 3];
  function panels(heap, u, pull, gpu) {
    if (!u[1] || u[1] % 3 || !u[32] || !pull.cpu) return;
    const showroom = u[32] === 8 || u[32] === 9;
    if (!showroom && u[32] < 20) return;
    let driver = -1;
    if (!showroom) {
      const ram = window.ScudAP.engine.ram;
      if (!ram || ![19,20,21,22,23].includes(heap[ram+0x104004])) return;
      driver = heap[ram+0x104f47]-4;
      if (driver < 0 || driver > 3) return;
    }
    const paintAllowed = !(randomizedPaints() && !canUseCustomColor());
    const colors = paintAllowed ? paintColors : emptyPaintColors;
    if (!showroom && (!paintAllowed || !hasAnyPaint(driver))) return;
    const scene = new Uint32Array(heap.buffer,u[2],u[1]*20);
    const panelColorCounts = new Map();
    for (let i=0; i<scene.length; i+=60) {
      const tex = scene[i+9];
      const id = showroom ? textureIds.indexOf(tex & 0xfffffe00)
        : (tex & 0xfffffe00) === 0x4a00400 ? driver : -1;
      const flags = scene[i+10] >>> 0;
      if (id < 0 || (tex & 511) > 256 || (flags & 0x500) !== 0x500
          || (flags & Paint.PROTECTED_FLAGS) !== 0 || (scene[i+8] >>> 24) !== 255) continue;
      const rgb = scene[i+8] & 0x00ffffff;
      if (!Paint.isChromatic(rgb) && rgb !== 0xffffff && rgb !== 0x444444 && rgb !== 0xcccccc
          && rgb !== 0xb2b2b2 && rgb !== 0x666666 && rgb !== 0x545454 && rgb !== 0x333333) continue;
      if (!panelColorCounts.has(id)) panelColorCounts.set(id, new Map());
      const frequencies = panelColorCounts.get(id);
      frequencies.set(rgb, (frequencies.get(rgb) || 0) + 1);
    }
    const panelMaterials = new Map();
    for (const [id, frequencies] of panelColorCounts) {
      panelMaterials.set(id, Paint.classifyMaterials(frequencies));
    }
    let copy, model = -1;
    for (let i=0; i<scene.length; i+=60) {
      const tex = scene[i+9];
      const id = showroom ? textureIds.indexOf(tex & 0xfffffe00)
        : (tex & 0xfffffe00) === 0x4a00400 ? driver : -1;
      const flags = scene[i+10] >>> 0;
      if (id < 0 || (tex & 511) > 256 || (flags & 0x500) !== 0x500
          || (flags & Paint.PROTECTED_FLAGS) !== 0 || (scene[i+8] >>> 24) !== 255) continue;
      if (showroom) model = id;
      const materials = panelMaterials.get(id);
      if (!materials) continue;
      const rgb = scene[i+8] & 0x00ffffff;
      const role = rgb === materials.primary ? 'primary'
        : rgb === materials.secondary ? 'secondary' : null;
      if (!role || !valid(colors[id][role])) continue;
      if (!copy) copy = scene.slice();
      const marker = role === 'primary' ? Paint.PRIMARY_FLAG : Paint.SECONDARY_FLAG;
      const hex = colors[id][role];
      for (let k=i; k<i+60; k+=20) {
        copy[k+10] = ((copy[k+10] & ~Paint.FLAG_MASK) | marker) >>> 0;
        copy[k+19] = Paint.encodeTarget(copy[k+19], hex);
      }
    }
    if (copy) gpu.writeBuffer(pull.cpu, 0, copy);
    if (model<0 || views[model].size === 8 || u[1]<1500) return;
    const m=new Float32Array(heap.buffer,u[33],u[32]*20);
    const base=u[32]===9 ? 20 : 0;
    if (Math.abs(m[base+11]+6)>.01 || Math.abs(m[base+10]+1.64)>.02) return;
    const f=new Float32Array(heap.buffer,u[2],u[1]*20);
    // CPU panels are culled by the game's camera. Collect complementary
    // angles as the vehicle turns, keeping a single copy of each triangle.
    const sector = (Math.round(Math.atan2(m[base+2],m[base])*4/Math.PI)+8)%8;
    if (views[model].has(sector)) return;
    const vertices=surfaces.get(model) || [];
    const panelRole = panelMaterials.get(model);
    for (let i=0;i<scene.length;i+=60) {
      const start = vertices.length;
      const panelRgb = scene[i+8] & 0x00ffffff;
      const material = (scene[i+8] >>> 24) < 255 ? .18
        : (scene[i+10] & Paint.PROTECTED_FLAGS) ? .13
        : panelRole && panelRgb === panelRole.primary ? 1
        : panelRole && panelRgb === panelRole.secondary ? 2 : .13;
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
        <p class="paint-secondary-note"></p>
        <div id="paintPalette" class="paint-palette" role="group" aria-label="Archipelago paint unlocks"></div>
        <div class="scud-actions"><button type="button" id="paintReset">Factory paint</button>
        <label><input id="paintSpin" type="checkbox" checked> Rotate</label></div>
        <p>Drag to turn the model. Select primary or secondary paint independently. Colored decal pixels, bright lights, dark trim, transparent and luminous materials are protected by the texture mask.</p>
      </div>
    </div>`;
  experimentalPanel.prepend(card);
  const el = suffix => card.querySelector('#paint' + suffix);
  const selected = () => +el('Car').value;
  const paletteColors = ['#2366E8','#D93636','#F2C230','#239B68','#202936','#F2F0E8','#8056C7','#8C969F'];
  const secondaryNote = card.querySelector('.paint-secondary-note');
  const palette = D.PAINT_SCHEMES.map((name, i) => ({ name, hex: paletteColors[i] }));
  const paletteBox = card.querySelector('#paintPalette');
  const paletteStyle = document.createElement('style');
  paletteStyle.textContent = `.paint-palette{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 8px}.paint-swatch{width:28px;height:28px;border:2px solid #9aa4b2;border-radius:3px;cursor:pointer;position:relative}.paint-swatch:disabled{opacity:.28;cursor:not-allowed;filter:grayscale(1)}.paint-swatch[aria-pressed="true"]{outline:2px solid #f28b32;outline-offset:2px}.paint-swatch:focus-visible{outline:2px solid #fff;outline-offset:3px}`;
  card.appendChild(paletteStyle);
  const randomizedPaints = () => !!(ScudAP.client?.isConnected && ScudAP.client.slotData?.paint_unlocks);
  const paintUnlocked = name => !randomizedPaints() || !!ScudAP.game?.has(D.paintItem(name));
  const canUseCustomColor = () => !randomizedPaints() || palette.some(p => paintUnlocked(p.name));
  function renderPalette() {
    const channel = el('Area').value;
    const current = paintColors[selected()][channel] || cars[selected()][channel === 'primary' ? 1 : 5];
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
      button.addEventListener('click', () => { if (paintUnlocked(paint.name)) change(paint.hex, channel); });
      paletteBox.appendChild(button);
    }
    const editable = canUseCustomColor();
    const secondaryAvailable = secondaryBodyColors[selected()] !== null;
    const secondaryOption = el('Area').querySelector('option[value="secondary"]');
    secondaryOption.disabled = !secondaryAvailable;
    if (!secondaryAvailable && el('Area').value === 'secondary') el('Area').value = 'primary';
    el('Color').disabled = !editable || (channel === 'secondary' && !secondaryAvailable);
    el('Hex').disabled = !editable || (channel === 'secondary' && !secondaryAvailable);
    secondaryNote.textContent = secondaryAvailable
      ? 'A separate secondary body material was detected for this car.'
      : 'Secondary color becomes available after the car model is fully captured and a separate painted material is detected.';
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
    if (el('Area').value === 'secondary' && secondaryBodyColors[id] === null) el('Area').value = 'primary';
    const activeChannel = el('Area').value;
    const activeHex = paintColors[id][activeChannel] || cars[id][activeChannel === 'primary' ? 1 : 5];
    el('Hex').value = activeHex.toUpperCase();
    el('Hex').setCustomValidity('');
    el('Color').value = activeHex;
    status.textContent = models[id].size === 3 ? '' : 'Start Single Player to load the 3D model from your ROM.';
    if (!status.textContent && !surfaces.has(id)) status.textContent = 'Highlight this GT car on the vehicle selection screen to load its bodywork.';
    canvas.hidden = !!status.textContent;
    if (render && !canvas.hidden) render.load(id);
    renderPalette();
  }
  function change(hex, channel = el('Area').value) {
    const id = selected();
    if (hex && randomizedPaints() && !canUseCustomColor()) return;
    if (hex && channel === 'secondary' && secondaryBodyColors[id] === null) return;
    paintColors[id][channel] = hex;
    if (hex) localStorage.setItem(key(id, channel), hex);
    else localStorage.removeItem(key(id, channel));
    for (const part of parts) if (part.id === id) paint(part);
    const display = hex || cars[id][channel === 'primary' ? 1 : 5];
    el('Hex').setCustomValidity('');
    el('Hex').value = display.toUpperCase();
    el('Color').value = display;
    renderPalette();
  }
  function resetFactoryPaint() {
    const id = selected();
    for (const channel of ['primary', 'secondary']) {
      paintColors[id][channel] = null;
      localStorage.removeItem(key(id, channel));
    }
    localStorage.removeItem(legacyKey(id));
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
      uniform vec3 paintPrimary, paintSecondary;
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
        vec3 base=material>1.5?paintSecondary:material>0.5?paintPrimary:vec3(material*.72,material*.9,material*1.25);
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
    const angle=gl.getUniformLocation(program,'angle');
    const paintPrimary=gl.getUniformLocation(program,'paintPrimary');
    const paintSecondary=gl.getUniformLocation(program,'paintSecondary');
    let count=0;
    function load(id) {
      const vertices=(surfaces.get(id) || []).slice();
      for (const raw of models[id].values()) {
        const f=new Float32Array(raw.buffer);
        for (let i=0;i<raw.length;i+=24) {
          const sourceColor = raw[i+14] >>> 0;
          const material = sourceColor === primaryBodyColors[id] ? 1
            : sourceColor === secondaryBodyColors[id] ? 2
            : Math.min(.4,Math.max(.095,(raw[i+14]&255)/320));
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
      const selectedPaints = randomizedPaints() && !canUseCustomColor()
        ? {primary: null, secondary: null} : paintColors[selected()];
      const primaryHex = selectedPaints.primary || cars[selected()][1];
      const secondaryHex = selectedPaints.secondary || cars[selected()][5];
      const primaryRgb = parseInt(primaryHex.slice(1), 16);
      const secondaryRgb = parseInt(secondaryHex.slice(1), 16);
      gl.uniform3f(paintPrimary, (primaryRgb >> 16) / 255, ((primaryRgb >> 8) & 255) / 255, (primaryRgb & 255) / 255);
      gl.uniform3f(paintSecondary, (secondaryRgb >> 16) / 255, ((secondaryRgb >> 8) & 255) / 255, (secondaryRgb & 255) / 255);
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

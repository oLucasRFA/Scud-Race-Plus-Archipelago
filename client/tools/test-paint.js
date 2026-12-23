'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createEnv } = require('./harness');
const Paint = require('../src/overlay/paint-utils');
const { createCardMask, patchCardShader } = require('../src/card-paint');
const { patch } = require('../src/menu-patch');
const garage = fs.readFileSync(path.join(__dirname, '..', 'src', 'overlay', 'garage.js'), 'utf8');
const inject = fs.readFileSync(path.join(__dirname, '..', 'src', 'overlay', 'ap-inject.js'), 'utf8');
const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
assert.match(garage, /GT paint studio · Experimental/, 'the car paint studio should remain in Experimental');
assert.match(garage, /function initializeGarage\(experimentalPanel\)/, 'the paint studio should initialize only after the game creates its Experimental panel');
assert.match(garage, /new MutationObserver\(/, 'the paint studio should wait for the dynamic game menu instead of failing during APK startup');
const paintLoaderOrder = inject.indexOf("'paint-utils.js'");
const gameLoaderOrder = inject.indexOf("'ap-game.js'");
const garageLoaderOrder = inject.indexOf("'garage.js'");
assert(paintLoaderOrder >= 0 && paintLoaderOrder < gameLoaderOrder && gameLoaderOrder < garageLoaderOrder,
  'the paint studio must load after its paint utilities and Archipelago game dependencies');
assert.doesNotMatch(main, /<script defer src="\/ap\/garage\.js"><\/script>/,
  'garage.js must not race the dynamically loaded paint utilities as a deferred script');
assert.match(garage, /if \(!Paint\) \{[\s\S]*?return;/,
  'a missing paint dependency must not throw an exception that aborts garage initialization');
assert.match(garage, /experimentalPanel\.prepend\(card\)/, 'the studio should mount into the actual Experimental panel');
assert.match(garage, /Primary body color[\s\S]*?Secondary body color/, 'the studio should expose independent primary and secondary paint areas');
assert.match(garage, /paintColors\[id\]\[channel\]/, 'each car should retain separate paint values per channel');
assert.match(garage, /key\(id, channel\)/, 'primary and secondary paint should persist independently per vehicle');
assert.doesNotMatch(garage, /for \(const index of \[0,1,2,24,49\]\)/,
  'model fingerprinting must not allocate a sample-offset array for every triangle');

// Run the same garage callback that WebGPU calls at car selection, including
// the preview capture path. The scene is synthetic and needs no ROM or GPU.
function testCar(instances, car, selection, race) {
  const { g, load, store } = createEnv();
  const elements = new Map();
  function element() {
    return {
      value: '', style: {}, textContent: '',
      replaceChildren() { this.children = []; }, add(option) { this.children.push(option); },
      children: [], appendChild(child) { this.children.push(child); }, prepend() {},
      setAttribute() {}, setCustomValidity() {}, addEventListener(type, fn) { this['on' + type] = fn; },
      querySelector(selector) {
        if (!elements.has(selector)) elements.set(selector, element());
        return elements.get(selector);
      },
    };
  }
  g.document = { getElementById: element, createElement: element, addEventListener() {} };
  g.Option = class { constructor(text, value) { this.text = text; this.value = value; } };
  g.ResizeObserver = class { observe() {} };
  elements.set('#paintCar', element());
  elements.set('#paintArea', { ...element(), value: 'primary' });
  load('paint-utils.js');
  let encodes = 0;
  const encode = g.ScudAPPaint.encodeTarget;
  g.ScudAPPaint.encodeTarget = (...args) => { encodes++; return encode(...args); };
  load('garage.js');
  const { panels, carSelect, cardPaint } = g.ScudAP.garage;
  const packet = new Uint32Array(44);
  packet[1] = 1500; // minimum CPU vertex count for showroom capture
  packet[32] = instances;
  packet[33] = packet[1] * 80;
  const ram = 0x40000;
  g.ScudAP.engine.ram = ram;
  const heap = new Uint8Array(ram + 0x180338);
  heap[ram + 0x104004] = 17;
  for (const step of [0, 2, 3, 4, 5, 7]) {
    heap[ram + 0x180337] = step;
    assert.equal(carSelect(heap), step === 3 || step === 4);
  }
  heap[ram + 0x180337] = 3;
  heap[ram + 0x104004] = 21;
  assert.equal(carSelect(heap), false, 'ignore the menu cursor in races');

  // The card order differs from carCursor. Check the actual uniform data,
  // including stale overrides from the previous draw and black vs disabled.
  const uniforms = new Float32Array(68).fill(-1);
  function checkCards(expected) {
    assert.equal(cardPaint(uniforms, 36), expected.length > 0);
    assert(uniforms.subarray(0, 36).every(v => v === -1));
    const slots = [];
    for (let i = 36; i < 68; i += 4) {
      if (uniforms[i+3] === 0) continue;
      assert.equal(uniforms[i+3], 1);
      const rgb = uniforms.slice(i, i+3).reduce((n, c) => n * 256 + Math.round(c * 255), 0);
      slots.push([(i - 36) / 4, rgb]);
    }
    assert.deepEqual(slots, expected);
  }
  const firstSlot = [0, 4, 2, 6];
  const slot = firstSlot[car];
  checkCards([]);
  const matrix = new Float32Array(heap.buffer, packet[33] + (instances === 9 ? 80 : 0), 20);
  matrix.set([1,0,0, 0,1,0, 0,0,1, 0,-1.64,-6]);
  const scene = new Uint32Array(heap.buffer, 0, packet[1] * 20);
  const floats = new Float32Array(heap.buffer);
  function triangle(index, texture, flags = 0x700531, rgba = 0xffffffff) {
    for (let i = index * 60; i < (index + 1) * 60; i += 20) {
      floats.set([i / 20000, -1, -6, 0, 1, 0], i);
      scene[i+8] = rgba;
      scene[i+9] = texture;
      scene[i+10] = flags;
      scene[i+19] = 0x35;
    }
  }
  function populate(primary, secondary) {
    // Even the contrasting stripes have a white tint in the vertex stream.
    triangle(0, primary);
    triangle(1, secondary);
    triangle(2, Math.min(primary, secondary) + 0x100); // glass
    triangle(3, primary, 0x700531, 0x80ffffff);
    triangle(4, secondary, 0x700531 | 2);   // alpha-test
    triangle(5, primary, 0x700531 | 64);    // luminous
    triangle(6, secondary, 0x700531 | 512); // texture alpha
    triangle(7, primary, 0x700531 | 0x800000); // secret sheet
    triangle(8, secondary, 0x700530); // not textured
    triangle(9, primary, 0x700431);   // not specular
    triangle(10, 0x304e0);           // unrelated texture
  }
  function checkUpload(data, primary, secondary) {
    assert(data);
    assert.equal(data.length, scene.length);
    for (const [index, color] of [primary, secondary].entries()) {
      for (const corner of [0, 20, 40]) {
        const i = index * 60 + corner;
        const flag = color === null ? 0 : index ? 0x40000000 : 0x80000000;
        assert.equal((data[i+10] & 0xc0000000) >>> 0, flag);
        const dark = [null, 1, 1, 0][car]; // factory blue uses a darker reflection map
        assert.equal(!!(data[i+10] & 0x20000000), color !== null && dark === index);
        assert.equal(data[i+10] & 0x1fffffff, scene[i+10]);
        assert.equal(data[i+19], color === null ? 0x35 : color * 256 + 0x35);
        assert.equal(scene[i+19], 0x35, 'never overwrite the shared engine heap');
        assert.equal(scene[i+10], 0x700531);
      }
    }
    assert(data.subarray(120).every((v, i) => v === scene[120 + i]), 'only the body maps are painted');
  }
  const draw = () => panels(heap, packet);
  const choose = (channel, value) => {
    elements.get('#paintArea').value = channel;
    elements.get('#paintArea').onchange();
    const hex = elements.get('#paintHex');
    assert(!hex.disabled);
    hex.oninput({target:{value}});
  };
  const reset = () => elements.get('#paintReset').onclick();
  populate(...selection);
  packet[1]--;
  assert.equal(draw(), undefined, 'ignore incomplete triangles');
  assert.equal(elements.get('#paintCar').value, '');
  packet[1]++;
  assert.equal(draw(), undefined, 'use the original buffer for factory paint');
  assert.equal(elements.get('#paintCar').value, String(car), 'first captured model selects its studio entry');
  choose('primary', '#A1B2C3');
  const first = draw();
  checkUpload(first, 0xA1B2C3, null);
  checkCards([[slot, 0xA1B2C3]]);
  reset();
  choose('secondary', '#000000');
  checkUpload(draw(), null, 0);
  checkCards([[slot + 1, 0]]);
  choose('primary', '#A1B2C3');
  checkUpload(draw(), 0xA1B2C3, 0);
  checkCards([[slot, 0xA1B2C3], [slot + 1, 0]]);
  assert.strictEqual(draw().buffer, first.buffer, 'reuse scratch memory across frames');
  assert.equal(store.get('scudap.paint.' + car + '.primary'), '#A1B2C3');
  assert.equal(store.get('scudap.paint.' + car + '.secondary'), '#000000');
  const encodesAtSelection = encodes;

  packet[32] = 2000;
  populate(...race);
  heap[ram + 0x104f47] = car + 4;
  for (const phase of [19, 21]) {
    heap[ram + 0x104004] = phase;
    checkUpload(draw(), 0xA1B2C3, 0);
  }
  assert.equal(encodes, encodesAtSelection, 'reuse the selected color targets during the race');
  heap[ram + 0x104004] = 17;
  assert.equal(draw(), undefined);
  heap[ram + 0x104004] = 21;
  for (const other of [8, 4 + (car + 1) % 4]) {
    heap[ram + 0x104f47] = other;
    assert.equal(draw(), undefined, 'do not apply this paint to another vehicle');
  }
  heap[ram + 0x104f47] = car + 4;
  g.ScudAP.engine.ram = 0;
  assert.equal(draw(), undefined);
  g.ScudAP.engine.ram = ram;
  // Cosmetics work during a connected session with an empty inventory.
  g.ScudAP.client = { isConnected: true, slotData: {} };
  g.ScudAP.game = { has: () => false };
  checkUpload(draw(), 0xA1B2C3, 0);
  checkCards([[slot, 0xA1B2C3], [slot + 1, 0]]);
  const swatches = elements.get('#paintPalette').children;
  assert.equal(swatches.length, 8);
  assert(swatches.every(button => !button.disabled));
  elements.get('#paintArea').value = 'secondary';
  swatches[0].onclick();
  checkUpload(draw(), 0xA1B2C3, 0x2366E8);
  choose('primary', '#012345');
  checkUpload(draw(), 0x012345, 0x2366E8);
  store.set('scudap.paint.' + car + '.primary', '#A1B2C3');
  store.set('scudap.paint.' + car + '.secondary', '#000000');
  g.ScudAP.refreshGarage();
  checkUpload(draw(), 0xA1B2C3, 0);
  const otherCar = (car + 1) % 4;
  const picker = elements.get('#paintCar');
  picker.value = String(otherCar);
  picker.onchange();
  choose('secondary', '#0180FF');
  checkUpload(draw(), 0xA1B2C3, 0); // the studio selection is independent of the driver
  picker.value = String(car);
  picker.onchange();
  reset();
  assert.equal(draw(), undefined, 'factory reset restores the original scene');
  checkCards([[firstSlot[otherCar] + 1, 0x0180FF]]);
  assert.deepEqual([...store], [['scudap.paint.' + otherCar + '.secondary', '#0180FF']]);
  const number = elements.get('#paintNumber');
  const numberKey = 'scudap.paint.' + car + '.number';
  const studio = g.ScudAP.garage;
  number.value = 'x7';
  number.oninput({target:number});
  number.onblur();
  assert.equal(number.value, '07');
  assert.equal(store.get(numberKey), '07');
  assert.equal(studio.currentCode(), 'SRP1-' + car + '-STOCK-STOCK-N07');
  elements.get('#paintSave').onclick();
  number.value = '';
  number.oninput({target:number});
  assert(!store.has(numberKey));
  elements.get('#paintLoad').onclick();
  assert.equal(number.value, '07');
  assert(studio.applyCode('SRP1-' + car + '-STOCK-STOCK'));
  assert.equal(number.value, '', 'old codes restore the stock number');
  assert(!store.has(numberKey));
  store.set(numberKey, '00');
  store.set('scudap.paint.' + car + '.rims', '#00aaff');
  store.set('scudap.paint.' + car + '.finish', 'matte');
  g.ScudAP.refreshGarage();
  assert.equal(studio.currentCode(), 'SRP1-' + car + '-STOCK-STOCK-M-W00AAFF-N00');
  reset();
  assert.equal(studio.currentCode(), 'SRP1-' + car + '-STOCK-STOCK');
  assert(!store.has(numberKey));
}
// Expected [primary, secondary] map pairs observed with the pinned game.
// The Ferrari has its yellow primary in the second slot in both scenes.
testCar(8, 0, [0x4800400, 0x4800480], [0x4a00400, 0x4a00480]);
testCar(9, 1, [0x4880400, 0x4880480], [0x4a00400, 0x4a00480]);
testCar(8, 2, [0x4800680, 0x4800600], [0x4a00480, 0x4a00400]);
testCar(9, 3, [0x4880600, 0x4880680], [0x4a00400, 0x4a00480]);
console.log('ok: all four GT paint pairs, showroom capture, race, unrestricted colors and factory reset');

assert.equal(Paint.encodeTarget(0x12345678, '#A1B2C3'), 0xA1B2C378);
assert.equal(Paint.encodeTarget(0xFFFFFF05, '#010203'), 0x01020305);
assert.throws(() => Paint.encodeTarget(0, '#12345'), /six-digit HEX/);

const shader = 'fn fs() {\n  var c = t * col;\n  return c;\n}';
const patched = Paint.patchPaintShader(shader);
assert(patched.includes('i.micro >> 8u'));
assert(patched.includes('flags & 0xC0000000u'));
assert(patched.includes('painted * col.rgb, c.a'));
assert.equal(patched.split('var c = t * col;').length, 2);
assert.throws(() => Paint.patchPaintShader('var c = t * col; var c = t * col;'), /exactly one/);
const mask = createCardMask();
assert.equal(mask.length, 496 * 110);
const at = (card, x, y) => mask[y * 496 + 16 + card * 118 + x];
for (let card = 0; card < 4; card++) {
  assert.equal(at(card, 55, 60), card + 1, 'hood');
  assert.equal(at(card, 55, 43), 0, 'windscreen');
  assert.equal(at(card, 45, 15), 0, 'background');
  assert.equal(at(card, 0, 55), 0, 'border');
}
assert.equal(at(0, 37, 70), 5, 'Porsche stripe');
assert.equal(at(0, 66, 74), 0, 'headlight');
assert.equal(at(3, 37, 74), 0, 'Gulf roundel');
assert.throws(() => patchCardShader(''), /Unsupported compose/);
console.log('ok: GT card regions and paint uniforms');

const pinnedShader = path.join(__dirname, '..', 'game', 'shaders', 'r3d.wgsl');
if (fs.existsSync(pinnedShader)) {
  const compose = fs.readFileSync(path.join(path.dirname(pinnedShader), 'compose.wgsl'), 'utf8');
  const composed = patchCardShader(compose);
  assert(composed.includes('front = paint_card(hq, front_s)'));
  assert.throws(() => patchCardShader(composed), /Unsupported compose/);
  const renderer = patch('webgpu-renderer.js', fs.readFileSync(path.join(__dirname, '..', 'game', 'webgpu-renderer.js'), 'utf8'));
  // Count the original fields rather than assuming that the renderer's
  // oversized backing array ends exactly where the shader's fields end.
  const fields = compose.match(/struct Compose \{([^}]+)\}/)[1];
  const offset = [...fields.matchAll(/vec([24])<f32>/g)].reduce((n, match) => n + Number(match[1]), 0);
  assert(renderer.includes('cardPaint(cu, ' + offset + ')'));
  assert(renderer.includes('this.composeUniform = device.createBuffer({ size: ' + (offset + 32) * 4 + ','));
  const realSource = fs.readFileSync(pinnedShader, 'utf8');
  const realPatched = Paint.patchPaintShader(realSource);
  assert(realPatched.includes('let plate = instances[ib + 19u];'));
  assert(realPatched.includes('font[index] >> bit'));
  assert(realPatched.includes('let packed_paint = i.micro >> 8u;'),
    'the pinned game shader receives the texture-aware paint branch');
  assert.equal(realPatched.split('var c = t * col;').length, 2,
    'the pinned shader has exactly one paint insertion point');
  console.log('ok: pinned game shader paint patch');
} else {
  console.log('skipped: pinned game shader not fetched (run npm run fetch-game)');
}

for (let id = 0; id < 4; id++) {
  const paint = {primary:'#000000', secondary:null, finish:'standard'};
  assert.deepStrictEqual(Paint.parsePaintCode(Paint.paintCode(id, paint)), {id, ...paint});
}
assert.strictEqual(Paint.parsePaintCode('SRP1-4-FFFFFF-STOCK'), null);
assert.strictEqual(Paint.parsePaintCode('SRP1-0-FFFFFF-STOCK<script>'), null);

for (const finish of ['matte', 'metallic']) {
  const paint = {primary:'#facade', secondary:'#000000', finish};
  assert.deepStrictEqual(Paint.parsePaintCode(Paint.paintCode(1,paint)), {id:1,...paint});
  assert.notEqual(Paint.panelFlags(1,Paint.PRIMARY,finish),Paint.panelFlags(1,Paint.PRIMARY));
}

// Match the player's axle layout without assuming a fixed instance index.
for (const [id, base, front, rear] of [[0,30,1.06,1.29],[1,48,1.22,1.22],[2,29,1.16,1.40],[3,42,1.14,1.59]]) {
  const words = new Uint32Array(20*60);
  const f = new Float32Array(words.buffer);
  const b = 43*20;
  f[b] = f[b+4] = f[b+8] = 1;
  words[b+96] = base;
  for (let i=0; i<4; i++) {
    f[b+89+20*i] = i%2 ? .72 : -.72;
    f[b+91+20*i] = i<2 ? -front : rear;
  }
  assert.equal(Paint.vehicleBase(words, id), b);
  f[b+89] = 0;
  assert.equal(Paint.vehicleBase(words, id), -1);
  const style = {primary:null,secondary:'#012345',finish:'metallic',rims:'#000000'};
  assert.deepStrictEqual(Paint.parsePaintCode(Paint.paintCode(id,style)), {id, ...style});
}
assert.equal(Paint.parsePaintCode('SRP1-0-STOCK-STOCK-Wxyz'), null);

for (const number of ['00', '07', '19', '85', '99']) {
  const style = {primary:'#123456', secondary:'#abcde0', finish:'metallic', rims:'#000000', number};
  const code = Paint.paintCode(2, style);
  assert.equal(code, 'SRP1-2-123456-ABCDE0-G-W000000-N' + number);
  assert.deepStrictEqual(Paint.parsePaintCode(code), {id:2, ...style});
}
for (const invalid of ['100', '1', '-1', 'AB', '00-N01']) {
  assert.equal(Paint.parsePaintCode('SRP1-0-STOCK-STOCK-N' + invalid), null);
}
assert.equal(new Set(Paint.digits).size, 10);

// Exercise the settings import path, including validation before storage writes.
async function testPaintBackup() {
  const { g, load, store } = createEnv();
  const controls = new Map();
  function control(id) {
    if (!controls.has(id)) controls.set(id, {
      style: {}, appendChild() {}, querySelector:control,
      addEventListener(event, fn) { this[event] = fn; },
    });
    return controls.get(id);
  }
  g.ScudAP.game = {};
  g.document = {getElementById:() => ({shadowRoot:control('root')}), createElement:control};
  load('paint-utils.js');
  load('settings-backup.js');
  const file = control('#backupFile');
  async function restore(preferences) {
    const data = JSON.stringify({schema:1, application:'ScudRaceAP', preferences});
    file.files = [{size:data.length, text:async () => data}];
    await file.change();
    return control('#backupStatus').textContent;
  }
  const design = {
    'scudap.paint.3.number':'07', 'scudap.paint.3.rims':'#123456',
    'scudap.paint.3.finish':'metallic', 'scudap.gtPreset.3.5':'SRP1-3-STOCK-STOCK-G-W123456-N07',
  };
  for (const invalid of [
    {'scudap.paint.3.number':'123'}, {'scudap.paint.3.finish':'invalid'},
    {'scudap.paint.3.rims':'#555'}, {'scudap.gtPreset.3.5':'SRP1-2-STOCK-STOCK-N07'},
  ]) {
    assert.match(await restore({...design, ...invalid}), /Import failed/);
    assert.equal(store.size, 0, 'invalid backup must not be applied in part');
  }
  assert.match(await restore(design), /Settings restored/);
  assert.deepStrictEqual(Object.fromEntries(store), design);
}
testPaintBackup().then(() => console.log('all paint customization tests passed'))
  .catch(error => { console.error(error); process.exitCode = 1; });

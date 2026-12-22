'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createEnv } = require('./harness');
const Paint = require('../src/overlay/paint-utils');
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
assert.match(garage, /const randomizedPaints = \(\) => !!\(ScudAP\.client\?\.isConnected && ScudAP\.client\.slotData\?\.paint_unlocks\)/, 'vanilla play should not require an Archipelago connection to customize paint');
assert.match(garage, /const canUseCustomColor = \(\) => !randomizedPaints\(\) \|\| palette\.some/, 'custom colors should remain enabled in vanilla play');
assert.match(garage, /Primary body color[\s\S]*?Secondary body color/, 'the studio should expose independent primary and secondary paint areas');
assert.match(garage, /paintColors\[id\]\[channel\]/, 'each car should retain separate paint values per channel');
assert.match(garage, /key\(id, channel\)/, 'primary and secondary paint should persist independently per vehicle');
assert.match(garage, /secondaryBodyColors\[selected\(\)\] !== null/, 'secondary paint should be enabled only when a distinct body material is detected');
assert.match(garage, /Paint\.encodeTarget\(data\[i \+ 22\], hex\)/, 'custom colors should be encoded into the game vertex material data');
assert.match(garage, /const emptyPaintColors = cars\.map\(/,
  'locked-paint fallback data is reused instead of allocated on every renderer call');
assert.doesNotMatch(garage, /for \(const index of \[0,1,2,24,49\]\)/,
  'model fingerprinting must not allocate a sample-offset array for every triangle');

// Run the same garage callback that WebGPU calls at car selection, including
// the preview capture path. The scene is synthetic and needs no ROM or GPU.
function testShowroom(instances, car, texture) {
  const { g, load, store } = createEnv();
  const elements = new Map();
  function element() {
    return {
      value: '', style: {}, textContent: '',
      appendChild() {}, prepend() {}, setAttribute() {}, setCustomValidity() {}, addEventListener() {},
      querySelector(selector) {
        if (!elements.has(selector)) elements.set(selector, element());
        return elements.get(selector);
      },
    };
  }
  g.document = { getElementById: element, createElement: element };
  g.ResizeObserver = class { observe() {} };
  elements.set('#paintCar', { ...element(), value: '0' });
  elements.set('#paintArea', { ...element(), value: 'primary' });
  load('paint-utils.js');
  load('garage.js');
  const { panels } = g.ScudAP.garage;
  const packet = new Uint32Array(44);
  packet[1] = 1500; // minimum CPU vertex count for showroom capture
  packet[32] = instances;
  packet[33] = packet[1] * 80;
  const heap = new Uint8Array(packet[33] + instances * 80);
  const matrix = new Float32Array(heap.buffer, packet[33] + (instances === 9 ? 80 : 0), 20);
  matrix.set([1,0,0, 0,1,0, 0,0,1, 0,-1.64,-6]);
  const scene = new Uint32Array(heap.buffer, 0, packet[1] * 20);
  const floats = new Float32Array(heap.buffer);
  for (let i = 0; i < scene.length; i += 20) {
    floats.set([i / 20000, -1, -6, 0, 1, 0], i);
    scene[i+8] = 0xffffffff;
    scene[i+9] = texture;
    scene[i+10] = 0x700531;
    scene[i+19] = 0x35;
  }
  scene[8] = 0x80ffffff; // translucent triangle
  const writes = [];
  const draw = () => panels(heap, packet, { cpu: {} }, {
    writeBuffer(buffer, offset, data) { writes.push(data); },
  });
  packet[1]--;
  draw();
  assert.equal(elements.get('#paintCar').value, '0', 'ignore incomplete triangles');
  packet[1]++;
  draw();
  assert.equal(elements.get('#paintCar').value, String(car), 'first captured model selects its studio entry');
  assert.equal(writes.length, 0, 'factory paint leaves the uploaded scene alone');
  elements.get('#paintHex').oninput({ target: { value: '#A1B2C3' } });
  draw();
  assert.equal(writes.length, 1, 'revisiting a captured angle still paints the game');
  assert.equal(writes[0][19], 0x35, 'translucent panel is protected');
  for (const i of [60, 80, 100]) {
    assert.equal(writes[0][i+19], 0xA1B2C335, 'all three corners retain the micro-texture byte');
    assert.equal(scene[i+19], 0x35, 'the game heap is unchanged');
  }
  g.ScudAP.client = { isConnected: true, slotData: { paint_unlocks: true } };
  draw();
  assert.equal(writes.length, 1, 'locked paint does not reach the GPU');
  assert.equal(store.get('scudap.paint.' + car + '.primary'), '#A1B2C3');
  g.ScudAP.client.isConnected = false;
  elements.get('#paintReset').onclick();
  draw();
  assert.equal(writes.length, 1, 'reset restores the factory scene');
}
testShowroom(8, 1, 0x4880400);
testShowroom(9, 2, 0x4800600);
console.log('ok: showroom capture, repaint, paint locks and factory reset');

assert.equal(Paint.encodeTarget(0x12345678, '#A1B2C3'), 0xA1B2C378);
assert.equal(Paint.encodeTarget(0xFFFFFF05, '#010203'), 0x01020305);
assert.throws(() => Paint.encodeTarget(0, '#12345'), /six-digit HEX/);

const materials = Paint.classifyMaterials(new Map([
  [0xFFFFFF, 1200],
  [0x444444, 950],
  [0x000080FF, 160],
  [0x00000FBA, 95],
]));
assert.equal(materials.primary, 0xFFFFFF);
assert.equal(materials.secondary, 0x000080FF,
  'the most common distinct chromatic panel color is selected as secondary');

assert.equal(Paint.paintMask([128, 128, 128]), 1,
  'neutral mid-tone texture is paintable');
assert.equal(Paint.paintMask([220, 35, 40]), 0,
  'saturated decal colors are preserved');
assert.equal(Paint.paintMask([255, 255, 255]), 0,
  'bright white decals and lamp surfaces are preserved');
assert.equal(Paint.paintMask([250, 250, 250]), 0,
  'near-white decal and lamp pixels are not tinted');
assert.equal(Paint.paintMask([255, 255, 255], 0, false), 1,
  'untextured opaque body panels use the selected paint color');
assert.equal(Paint.paintMask([5, 5, 5]), 0,
  'dark outlines and trim are preserved');
assert.equal(Paint.paintMask([8, 8, 8]), 0,
  'near-black outlines and trim are not tinted');
assert.equal(Paint.paintMask([128, 128, 128], Paint.PROTECTED_FLAGS & 64), 0,
  'luminous materials are never tinted');

const shader = 'fn fs() {\n  var c = t * col;\n  return c;\n}';
const patched = Paint.patchPaintShader(shader);
assert(patched.includes('i.micro >> 8u'));
assert(patched.includes('LUMINOUS | TEX_ALPHA | ALPHA_TEST'));
assert(patched.includes('colored_detail'));
assert(patched.includes('flags & TEXTURED'));
assert(patched.includes('paint_brightness'));
assert(patched.includes('mix(c.rgb, painted, paint_mask)'));
assert.equal(patched.split('var c = t * col;').length, 2);
assert.throws(() => Paint.patchPaintShader('var c = t * col; var c = t * col;'), /exactly one/);
const pinnedShader = path.join(__dirname, '..', 'game', 'shaders', 'r3d.wgsl');
if (fs.existsSync(pinnedShader)) {
  const realSource = fs.readFileSync(pinnedShader, 'utf8');
  const realPatched = Paint.patchPaintShader(realSource);
  assert(realPatched.includes('let textured = (flags & TEXTURED) != 0u;'),
    'the pinned game shader receives the texture-aware paint branch');
  assert.equal(realPatched.split('var c = t * col;').length, 2,
    'the pinned shader has exactly one paint insertion point');
  console.log('ok: pinned game shader paint patch');
} else {
  console.log('skipped: pinned game shader not fetched (run npm run fetch-game)');
}
console.log('all paint customization tests passed');

'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { patch } = require('../src/menu-patch');
const { patchAndroidRenderer } = require('../src/android-startup-patch');
const { patchRaceShader } = require('../src/race-shader');
const game = path.join(__dirname, '..', 'game');
if (!fs.existsSync(game) && !process.env.CI) {
  console.log('skipped: fetch the pinned game with "npm run fetch-game" to test race rendering');
  process.exit(0);
}
const read = file => fs.readFileSync(path.join(game, file), 'utf8');

const original = read('shaders/r3d.wgsl');
const shader = patchRaceShader(original);
const lf = original.replace(/\r\n?/g, '\n');
assert.equal(patchRaceShader(lf), shader);
assert.equal(patchRaceShader(lf.replace(/\n/g, '\r\n')), shader, 'Windows checkout must serve identical WGSL');
assert.throws(() => patchRaceShader(lf.replace('fn fetch(', 'fn changed(')), /Unsupported Real3D/);
assert.throws(() => patchRaceShader(shader), /Unsupported Real3D/);
assert.match(shader, /packed_paint/);
assert.match(shader, /let m = c & \(period - 1\)/);
const depth = shader.slice(shader.indexOf('@fragment fn fs_depth'));
assert.match(depth, /TEX_ALPHA \| ALPHA_TEST \| LUMINOUS/);
assert.match(depth, /i\.color\.a < 1\.0 \/ 32\.0/);
assert.match(depth, /vp\.fog_color\.w/);
assert.doesNotMatch(depth, /sample_texture|textureLoad|packed_paint/);

// Check negative UVs, mirrored edges, mips and the largest Model 3 texture.
for (let size = 1; size <= 4096; size *= 2) {
  for (const mirror of [false, true]) {
    const period = mirror ? size * 2 : size;
    for (let c = -2 * period - 1; c <= 2 * period + 1; c++) {
      assert.equal(c & (period - 1), ((c % period) + period) % period);
    }
  }
}

// Exercise the real patched renderer, stopping before any GPU allocation.
const desktop = patch('webgpu-renderer.js', read('webgpu-renderer.js'));
assert.match(desktop, /colorWrite \? 'fs' : 'fs_depth'/);
assert.doesNotMatch(desktop, /racePerformance|raceDensity/);
const mobile = patchAndroidRenderer(desktop);
let now = 500;
const ram = 4096;
const Renderer = vm.runInNewContext(mobile.replace(/^export /gm, '') + '\nDaytona2Renderer', {
  window: { devicePixelRatio: 2, ScudAP: { engine: { ram } } },
  document: { hidden: false }, performance: { now: () => now },
});
const heap = new Uint8Array(ram + 0x104005);
const stop = new Error('before GPU allocation');
const r = Object.assign(Object.create(Renderer.prototype), {
  device: { limits: { maxTextureDimension2D: 8192 } },
  canvas: { clientWidth: 960, clientHeight: 432 },
  widescreen: true, renderScale: 1, racePerformance: true,
  repair() {}, ensureTargets(w, h) { this.dims = [w, h]; throw stop; },
});
function frame(phase, dt = 17) {
  heap[ram + 0x104004] = phase;
  r.upload(heap, 0);
  now += dt;
  assert.throws(() => r.render(), err => err === stop);
  return r.dims;
}
assert.deepEqual(frame(17), [1920, 864], 'selection keeps the original resolution');
assert.deepEqual(frame(19), [1431, 644]);
assert.deepEqual([r.canvas.width, r.canvas.height], [1920, 864], 'HUD stays native');
for (let i = 0; i < 50; i++) frame(21, 24);
assert.equal(r.drsScale, 0.95, 'sustained slow frames lower the scale');
for (let i = 0; i < 320; i++) frame(21, 16);
assert.equal(r.drsScale, 1, 'recovery after sustained headroom');
r.overscanLimit = 25;
const [w, h] = frame(21);
assert(w * h < 925000, 'budget accounts for scene rotation padding');
r.overscanLimit = 0;
r.renderScale = 0.5;
assert.deepEqual(frame(21), [960, 432], 'respect a lower user scale');
r.renderScale = 1;
r.classic = true;
assert.deepEqual(frame(21), [496, 384]);
r.classic = false;
r.drsEnabled = true;
assert.deepEqual(frame(21), [1920, 864], 'explicit dynamic mode has its own ceiling');
r.drsTest = true;
r.drsFloor = 0.5;
assert.deepEqual(frame(21), [960, 432]);
r.drsTest = r.drsEnabled = false;
r.energyProfile = 'cool';
assert.deepEqual(frame(21), [1152, 518]);
r.energyProfile = 'off';
assert.deepEqual(frame(23), [1431, 644]);
assert.deepEqual(frame(26), [1920, 864]);
r.racePerformance = false;
assert.deepEqual(frame(21), [1920, 864], 'turning off the race setting restores native output');
console.log('ok: texture addressing, depth-only shader, Android race scaling and graphics preferences');

const {budget} = require('../src/overlay/race-profiles');
assert.equal(budget('auto', undefined), 1280*720);
assert.equal(budget('auto', 2), 960*540);
assert.equal(budget('auto', 3), 854*480);
assert.equal(budget('auto', 0), 1280*720);
assert.equal(budget('quality', 3), 1600*900);
assert.equal(budget('performance', 0), 960*540);

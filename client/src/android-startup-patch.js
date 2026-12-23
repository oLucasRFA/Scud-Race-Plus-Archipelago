'use strict';

// Android only: avoid eager WebGPU shader compilation and a 512 MiB shared
// WASM heap before the user has selected a ROM. Never modify the pinned source
// in place or the Windows client. Fail fast if the upstream startup changes.
function replaceOnce(source, needle, replacement, label) {
  if (source.indexOf(needle) < 0 || source.indexOf(needle) !== source.lastIndexOf(needle)) {
    throw new Error('Unsupported game revision for Android: ' + label);
  }
  return source.replace(needle, () => replacement);
}

function patchAndroidMain(source) {
  const replace = (needle, replacement, label) => { source = replaceOnce(source, needle, replacement, label); };
  replace("const params = new URLSearchParams(location.search);",
    "const params = new URLSearchParams(location.search);\n" +
    "const androidStage = stage => console.info('[ScudAP Android] ' + stage);\n" +
    "androidStage('menu');", 'startup stage');
  replace("const display = { mode: 'enhanced', scale: 1, motion: 'original',",
    "const display = { mode: 'enhanced', scale: params.has('cputile') ? 0.5 : 1, motion: 'original',", 'mobile render scale');
  replace('function applyDisplay() {', `const racePerformance = $('racePerformance');
racePerformance.addEventListener('change', () => {
  display.racePerformance = racePerformance.checked;
  applyDisplay();
});
function applyDisplay() {
  racePerformance.checked = display.racePerformance !== false;
  racePerformance.disabled = display.mode === 'classic';
  if (renderer) renderer.racePerformance = racePerformance.checked;`, 'race performance setting');
  replace("stage = 'checking WebGPU';", "stage = 'checking WebGPU'; androidStage('WebGPU adapter');", 'GPU stage');
  replace("navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })", "navigator.gpu.requestAdapter()", 'default Android adapter');
  replace("await Daytona2Renderer.create($('screen'), './shaders/', { gpuTilegen: !params.has('cputile') })",
    "await Daytona2Renderer.create($('screen'), './shaders/', { gpuTilegen: !params.has('cputile'), adapter })", 'reuse GPU adapter');
  replace("gpuReady = true; stage = 'loading the engine';", "gpuReady = true; stage = 'loading the engine'; androidStage('WASM engine');", 'WASM stage');
  replace("stage = 'waiting for the ROM';", "stage = 'waiting for the ROM'; androidStage('engine ready');", 'engine ready');
  replace("engineReady = loadEngine();\nengineReady.then(() => status('Choose your ROM to start.')).catch(e => {\n  status(e.message);\n  if (e instanceof GPUUnavailable) showError('Your graphics card is not available', GPU_HELP, e.message);\n  else showError('The game cannot start', 'The engine could not load in this browser.', e.message);\n});",
    `// Create a single engine only after the player needs it.
function ensureEngine() {
  if (!engineReady) {
    status('Preparing engine…');
    engineReady = loadEngine().catch(e => {
      status(e.message);
      if (e instanceof GPUUnavailable) showError('Your graphics card is not available', GPU_HELP, e.message);
      else showError('The game cannot start', 'The engine could not load in this browser.', e.message);
      throw e;
    });
  }
  return engineReady;
}
status('Choose your ROM to start.');`, 'deferred engine');
  replace("async function importZip(file) {\n  await engineReady;",
    "async function importZip(file) {\n  try { await ensureEngine(); } catch { return { ok: false }; }\n  androidStage('ROM import');", 'ROM invokes engine');
  replace("romReady = true; stage = 'ROM ready (modes)';", "romReady = true; stage = 'ROM ready (modes)'; androidStage('ROM ready');", 'ROM ready');
  replace("const romMemory = createROMMemory({ store: createROMStore({ timeoutMs: 60000 }), load: f => importZip(f), onBusy: b => { $('dropzone').classList.toggle('busy', b); }, onWarning: e => console.warn(e) });",
    `const androidRomStore = createROMStore({ timeoutMs: 60000 });
const savedRomButton = $('androidSavedRom');
let androidHasSavedRom = false;
const romMemory = createROMMemory({ store: androidRomStore,
  load: async f => { try { return await importZip(f); } catch (e) {
    showError('ROM import failed', 'The ROM could not be loaded. Reload and try again.', errorText(e));
    return { ok: false };
  } },
  onBusy: b => {
    $('dropzone').classList.toggle('busy', b);
    $('romInput').disabled = b;
    savedRomButton.disabled = b;
  }, onWarning: e => console.warn(e) });
async function restoreAndroidRom() {
  const restored = await romMemory.restore();
  if (!romReady) restartNotice(null);
  if (!restored && !errorShown) {
    status('Choose your ROM to start.');
    androidHasSavedRom = false;
    savedRomButton.hidden = true;
  }
}
savedRomButton.addEventListener('click', () => void restoreAndroidRom().catch(e => console.warn(e)));
`, 'saved ROM and busy handling');
  replace("$('dropzone').hidden = name !== 'rom'; $('playerModes').hidden = name !== 'modes';",
    "$('dropzone').hidden = name !== 'rom'; $('playerModes').hidden = name !== 'modes';\n  $('androidSavedRom').hidden = name !== 'rom' || !androidHasSavedRom;", 'saved ROM button visibility');
  replace("async function devRoms() {\n  await engineReady;", "async function devRoms() {\n  await ensureEngine();", 'development startup');
  replace("else engineReady.then(() => romMemory.restore()).catch(() => {}).finally(() => { if (!romReady) restartNotice(null); });",
    `else {
  // Restore automatically only on a deliberate in-game restart. On a cold
  // launch, reading the local record must not initialize GPU/WASM or import it.
  let restarting = false;
  try { restarting = !!sessionStorage.getItem(INTENT); } catch {}
  if (restarting) void restoreAndroidRom().catch(e => { restartNotice(null); console.warn(e); });
  else void androidRomStore.read().then(record => {
    androidHasSavedRom = !!record?.blob?.size;
    savedRomButton.hidden = !androidHasSavedRom || romReady || $('dropzone').hidden;
  }).catch(e => console.warn(e));
}`, 'cold launch vs internal restart');
  replace("stage = 'starting the race engine';", "stage = 'starting the race engine'; androidStage('race start');", 'race stage');
  return source;
}

// Serialized into the Android renderer. The budget includes the extra pixels
// needed for tilt, while the visible 3D scene keeps at least arcade height
// unless the user's own scale is lower. The HUD and canvas stay native.
function raceDensity(scale, adaptive, width, height, extent, pixels = 1280 * 720) {
  const budget = Math.sqrt(pixels / (width * height * extent.x * extent.y));
  const high = Math.min(scale, budget);
  return Math.min(scale, Math.max(384 / height, high * adaptive));
}

function patchAndroidRenderer(source) {
  source = replaceOnce(source, "{ gpuTilegen = true } = {}) {",
    "{ gpuTilegen = true, adapter: suppliedAdapter = null } = {}) {", 'adapter parameter');
  source = replaceOnce(source, "const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });",
    "const adapter = suppliedAdapter || await navigator.gpu.requestAdapter();", 'no duplicate adapter');
  for (const stage of ['device', 'shader files', 'pipelines and targets', 'checked']) {
    const needle = "Daytona2Renderer.step = '" + stage + "';";
    source = replaceOnce(source, needle, needle + " console.info('[ScudAP Android] WebGPU " + stage + "');", stage);
  }
  const replace = (needle, value, label) => { source = replaceOnce(source, needle, value, label); };
  replace('export class Daytona2Renderer', raceDensity.toString() + '\n\nexport class Daytona2Renderer', 'race pixel budget');
  replace('const u32 = new Uint32Array(heap.buffer, packet, PACKET_WORDS);',
    `const u32 = new Uint32Array(heap.buffer, packet, PACKET_WORDS);
    const ram = window.ScudAP?.engine?.ram;
    const phase = ram && heap[ram + 0x104004];
    this.racing = phase >= 19 && phase <= 23;`, 'race phase');
  // Reuse the engine's cadence filter, cooldowns and small resolution steps.
  // Explicit dynamic, manual and energy preferences keep their own controller.
  replace("const mode = this.classic ? 'Classic (fixed)' :",
    `const raceAuto = this.racing && this.racePerformance && !this.classic &&
      !this.drsEnabled && !this.drsTest && ceiling === 1;
    const mode = raceAuto ? 'Race auto' : this.classic ? 'Classic (fixed)' :`, 'automatic race mode');
  replace('if (mode !== this.drsMode) { this.drsMode = mode; this.drsScale = 1; this.drsAdjusted = now; }',
    `if (mode !== this.drsMode) {
      this.drsEMA = 0;
      this.drsStats = null;
      this.drsMode = mode;
      this.drsScale = 1;
      this.drsAdjusted = now;
    }`, 'reset race cadence on mode change');
  const dimensions = `    const baseW = this.classic ? SCREEN_W : Math.max(1, Math.round(lay.viewW * lay.scale * density));
    const baseH = this.classic ? SCREEN_H : Math.max(1, Math.round(SCREEN_H * lay.scale * density));`;
  replace('    const density = this.renderScale * this.drsScale;\n' + dimensions, '', 'move sizing after tilt extent');
  replace('    const maxDim = device.limits.maxTextureDimension2D;',
    `    const density = raceAuto
      ? raceDensity(this.renderScale, this.drsScale, lay.viewW * lay.scale, SCREEN_H * lay.scale, extent, window.ScudAP?.racePixelBudget)
      : this.renderScale * this.drsScale;
${dimensions}
    const maxDim = device.limits.maxTextureDimension2D;`, 'apply race budget');
  return source;
}

function patchAndroidHtml(source) {
  // The native loader already supplies isolation headers. The GitHub Pages
  // service-worker bootstrap is unnecessary here, and a reload can repeat the
  // failing startup. Other app assets, including worker scripts, are retained.
  source = replaceOnce(source, '<script src="coi-register.js"></script>', '', 'remove hosting-only COI reload');
  source = replaceOnce(source, '<fieldset class="distance-options"><legend>Render scale</legend>',
    `<fieldset class="distance-options"><legend>Race performance</legend>
            <label><input id="racePerformance" type="checkbox" checked><span><strong>Adaptive race resolution</strong><small>Adjusts 3D detail during races to improve frame rate. The HUD stays at full resolution. Dynamic resolution, manual override and energy saving take priority.</small></span></label>
            <label>Race profile<select id="raceProfile"><option value="auto">Automatic</option>
            <option value="performance">Performance</option><option value="balanced">Balanced</option>
            <option value="quality">Quality</option></select></label>
            <small id="raceThermal"></small>
          </fieldset>
          <fieldset class="distance-options"><legend>Render scale (maximum)</legend>`, 'race graphics control');
  source = replaceOnce(source, '<div class="rom-meta" id="romMeta"',
    '<button id="androidSavedRom" class="ui-button ui-secondary" type="button" hidden>Use saved ROM</button>\n        <div class="rom-meta" id="romMeta"', 'saved ROM action');
  return replaceOnce(source, 'role="status">Preparing engine…</span>', 'role="status">Choose your ROM to start.</span>', 'initial status');
}

module.exports = { patchAndroidMain, patchAndroidRenderer, patchAndroidHtml };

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

function patchAndroidRenderer(source) {
  source = replaceOnce(source, "{ gpuTilegen = true } = {}) {",
    "{ gpuTilegen = true, adapter: suppliedAdapter = null } = {}) {", 'adapter parameter');
  source = replaceOnce(source, "const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });",
    "const adapter = suppliedAdapter || await navigator.gpu.requestAdapter();", 'no duplicate adapter');
  for (const stage of ['device', 'shader files', 'pipelines and targets', 'checked']) {
    const needle = "Daytona2Renderer.step = '" + stage + "';";
    source = replaceOnce(source, needle, needle + " console.info('[ScudAP Android] WebGPU " + stage + "');", stage);
  }
  return source;
}

function patchAndroidHtml(source) {
  // The native loader already supplies isolation headers. The GitHub Pages
  // service-worker bootstrap is unnecessary here, and a reload can repeat the
  // failing startup. Other app assets, including worker scripts, are retained.
  source = replaceOnce(source, '<script src="coi-register.js"></script>', '', 'remove hosting-only COI reload');
  source = replaceOnce(source, '<div class="rom-meta" id="romMeta"',
    '<button id="androidSavedRom" class="ui-button ui-secondary" type="button" hidden>Use saved ROM</button>\n        <div class="rom-meta" id="romMeta"', 'saved ROM action');
  return replaceOnce(source, 'role="status">Preparing engine…</span>', 'role="status">Choose your ROM to start.</span>', 'initial status');
}

module.exports = { patchAndroidMain, patchAndroidRenderer, patchAndroidHtml };

#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const clientDir = path.resolve(__dirname, '..');
const www = path.join(clientDir, 'android', 'app', 'src', 'main', 'assets');
const read = relative => fs.readFileSync(path.join(www, relative), 'utf8');

assert.ok(fs.existsSync(path.join(www, 'index.html')), 'Android bundle must contain the game entry point');
assert.ok(fs.existsSync(path.join(www, 'scudplus.wasm')), 'Android bundle must contain the WebAssembly runtime');
assert.ok(fs.existsSync(path.join(www, 'd1', 'touch-tilt.js')), 'Android bundle must retain native device tilt steering');
assert.ok(fs.existsSync(path.join(www, 'd1', 'touch-layout.js')), 'Android bundle must retain the mobile touch layout');
assert.ok(fs.existsSync(path.join(www, 'ap', 'ap-inject.js')), 'Android bundle must contain the Archipelago injector');
assert.ok(fs.existsSync(path.join(www, 'ap', 'theme-utils.js')), 'Android bundle must contain the SEGA theme palettes');
assert.ok(fs.existsSync(path.join(www, 'ap', 'addresses.json')), 'Android bundle must contain the bundled RAM map');
assert.ok(fs.existsSync(path.join(www, 'ap', 'arcade-wheel.png')), 'Android bundle must contain the app icon asset');

const html = read('index.html');
assert.match(html, /\/ap\/ap-inject\.js/);
assert.match(html, /\/ap\/menu\.css/);
assert.doesNotMatch(html, /\/ap\/garage\.js/, 'the injector owns garage startup on Android too');
assert.match(read('ap/ap-inject.js'), /'paint-utils\.js'.*'ap-game\.js'.*'garage\.js'/);
assert.ok(fs.existsSync(path.join(www, 'ap', 'garage.js')));
assert.match(read('ap/ap-inject.js'), /'benchmark\.js'/);
assert.match(read('ap/benchmark.js'), /benchStart/);
assert.match(read('webgpu-renderer.js'), /raceProbe/);
assert.match(html, /data-client-version="[^"]+"/);
assert.doesNotMatch(html, /<script[^>]+coi-register\.js/);
assert.match(html, /id="androidSavedRom"/);
assert.match(html, /role="status">Choose your ROM to start\./);

// The mobile toolbar must expose the Archipelago panel without relying on F9.
const themeUi = read('ap/themes.js');
const themeUtils = read('ap/theme-utils.js');
assert.match(themeUi, /<option value="custom">Custom<\/option>/);
assert.match(themeUi, /uiThemePrimaryDark/);
assert.match(themeUtils, /crazy-taxi/);
assert.match(themeUtils, /initial-d/);
const touchUi = read('ap/ap-ui.js');
assert.match(touchUi, /if \(activeTab === 'conn'\) renderConn\(\);[\s\S]*?else if \(activeTab === 'items'\) renderItems\(\);[\s\S]*?else if \(activeTab === 'stats'\) renderStats\(\);/, 'menu refresh should render only the active tab');
assert.doesNotMatch(touchUi, /setTimeout\(\(\) => \{\s*if \(!\$\('checkUpdatesBtn'\)\.disabled\) \$\('checkUpdatesBtn'\)\.click\(\);\s*\}, 5000\)/, 'opening the game should not automatically fetch release metadata');
assert.match(touchUi, /}, 1000\);\s*\n\s*client\.on\('status'/, 'connection status polling should be limited to one update per second');
assert.match(touchUi, /id = 'scudap-touch-toggle'/);
assert.match(touchUi, /#touchControls \.touch-top \.touch-actions/);
assert.match(touchUi, /ui\.toggle\(undefined, \{ focus: false \}\)/);
assert.match(touchUi, /aria-expanded/);
assert.match(touchUi, /options\.focus !== false/);
const touchUiCss = read('ap/menu.css');
assert.match(touchUiCss, /\.touch-controls \.scudap-touch-toggle/);
assert.match(touchUiCss, /\.scudap-touch-toggle\.is-open/);

// Keep the fullscreen action from the pinned mobile-touch-layout source.
assert.match(html, /id="touchFullscreenBtn"/);

const main = read('main.js');
assert.ok(main.includes("const touchFullscreenButton = $('touchFullscreenBtn')"));
assert.ok(main.includes("touchFullscreenButton.hidden = !fullscreenAvailable"));
assert.ok(main.includes("touchFullscreenButton.addEventListener('pointerup'"));
assert.match(main, /async function importZip\(file\) \{\s*try \{ await ensureEngine\(\)/);
assert.match(main, /if \(restarting\) void restoreAndroidRom\(\)/);
assert.match(main, /else void androidRomStore\.read\(\)/);
assert.doesNotMatch(main, /else engineReady\.then\(/);
assert.match(main, /gpuTilegen: !params\.has\('cputile'\), adapter/);

// Exercise the actual generated startup function with a fake engine. Merely
// loading the module must not create an engine, and concurrent calls reuse it.
const startupFunction = main.match(/function ensureEngine\(\) \{[\s\S]*?\n\}\nstatus\('Choose your ROM to start\.'\);/);
assert.ok(startupFunction, 'Android bundle must lazily initialize the engine');
let loads = 0;
const context = vm.createContext({
  status() {}, loadEngine() { loads++; return Promise.resolve('ready'); }
});
vm.runInContext('let engineReady;\n' + startupFunction[0], context);
assert.equal(loads, 0);
assert.equal(vm.runInContext('ensureEngine() === ensureEngine()', context), true);
assert.equal(loads, 1);


const worker = read('engine-worker.js');
assert.match(worker, /__scudRamProbe/);
const host = read('engine-host.js');
assert.match(host, /filterInput/);
const renderer = read('webgpu-renderer.js');
assert.match(renderer, /ScudAP\?\.garage/);
assert.match(renderer, /suppliedAdapter \|\| await navigator\.gpu\.requestAdapter\(\)/);
const shader = read('shaders/r3d.wgsl');
assert.match(shader, /packed_paint/);
assert.match(shader, /@fragment fn fs_depth/);
assert.match(renderer, /colorWrite \? 'fs' : 'fs_depth'/);
assert.match(html, /id="racePerformance" type="checkbox" checked/);
assert.match(main, /display\.racePerformance = racePerformance\.checked/);
assert.match(main, /racePerformance\.checked = display\.racePerformance !== false/);
assert.match(renderer, /raceDensity\(this\.renderScale, this\.drsScale/);
assert.match(renderer, /cardPaint\(cu,/);
assert.match(read('shaders/compose.wgsl'), /front = paint_card\(hq, front_s\)/);
const version = read('version.js');
const packageVersion = require('../package.json').version;
assert.ok(version.includes(`CLIENT_VERSION = '${packageVersion}'`));

const nativePath = path.join(clientDir, 'android', 'app', 'src', 'main', 'java', 'io', 'github', 'scudraceap', 'MainActivity.java');
const nativeHost = fs.readFileSync(nativePath, 'utf8');
assert.match(nativeHost, /WebViewAssetLoader/);
assert.match(nativeHost, /WindowInsetsCompat\.Type\.systemBars\(\)/, 'Android must hide status and navigation bars');
assert.match(nativeHost, /BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE/, 'system bars should only reappear temporarily after a swipe');
assert.match(nativeHost, /WindowCompat\.setDecorFitsSystemWindows\(getWindow\(\), false\)/, 'the WebView must use the full edge-to-edge viewport');
assert.match(nativeHost, /onWindowFocusChanged\(boolean hasFocus\)[\s\S]*?if \(hasFocus\) hideSystemBars\(\)/, 'immersive mode should be restored after focus returns');
assert.match(nativeHost, /protected void onResume\(\)[\s\S]*?hideSystemBars\(\)/, 'immersive mode should be restored after resuming the app');
assert.match(nativeHost, /CROSS_ORIGIN_ISOLATED_ALLOWLIST/);
assert.match(nativeHost, /setCrossOriginIsolatedAllowlist/);
assert.match(nativeHost, /Document-Isolation-Policy/);
assert.match(nativeHost, /onShowFileChooser/);
assert.match(nativeHost, /onRenderProcessGone[\s\S]*?disposeWebView\(view, true\)/);
assert.match(nativeHost, /removeView\(view\)[\s\S]*?view\.destroy\(\)/);
assert.match(nativeHost, /showRecovery\(reason,/);
assert.doesNotMatch(nativeHost.match(/public boolean onRenderProcessGone[\s\S]*?return true;\s*\}/)[0], /createWebView\(/);
assert.match(nativeHost, /application\/wasm/);
// AssetsPathHandler returns a null body with raw status 0/reason null for
// missing optional files. Never copy those values into the validated response.
assert.match(nativeHost, /boolean missing = data == null;/);
assert.match(nativeHost, /int statusCode = missing \? 404 : 200;/);
assert.match(nativeHost, /String reasonPhrase = missing \? "Not Found" : "OK";/);
assert.doesNotMatch(nativeHost, /response\.getStatusCode\(\)|response\.getReasonPhrase\(\)/);
assert.match(nativeHost, /ServiceWorkerControllerCompat/);
assert.match(nativeHost, /\?cputile=1/);
const manifest = fs.readFileSync(path.join(clientDir, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
assert.match(manifest, /android:usesCleartextTraffic="true"/);

assert.match(nativeHost, /parseResult/);

const addressSource = fs.readFileSync(path.join(clientDir, 'src', 'overlay', 'ap-game.js'), 'utf8');
assert.match(addressSource, /LOCAL_ADDRESSES_KEY/);
assert.match(addressSource, /writeLocalAddresses/);

const gradle = fs.readFileSync(path.join(clientDir, 'android', 'app', 'build.gradle'), 'utf8');
assert.match(gradle, /androidx\.webkit:webkit:1\.18\.0/);
assert.match(gradle, /compileSdk 36/);
assert.match(gradle, /minSdk 26/);

const metadata = JSON.parse(read('scudap-build.json'));
const gameSource = JSON.parse(fs.readFileSync(path.join(clientDir, 'game-source.json'), 'utf8'));
assert.equal(metadata.clientVersion, packageVersion);
assert.equal(metadata.gameCommit, gameSource.ref);
assert.equal(metadata.buildTarget, 'android-webview');

console.log('Android WebView bundle passed: mobile input, Archipelago hooks, deferred startup, recovery and explicit HTTP status handling.');
assert.match(read('ap/ap-inject.js'), /'diagnostics\.js'/);
assert.match(read('ap/diagnostics.js'), /Export diagnostics/);
assert.match(html, /id="raceProfile"/);
assert.match(html, /race-profiles\.js/);
assert.match(renderer, /racePixelBudget/);
assert.match(read('ap/race-profiles.js'), /raceHaptics/);
assert.match(read('ap/ap-game.js'), /'drive', kind, delta/);

#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const clientDir = path.resolve(__dirname, '..');
const www = path.join(clientDir, 'android', 'app', 'src', 'main', 'assets');
const read = relative => fs.readFileSync(path.join(www, relative), 'utf8');

assert.ok(fs.existsSync(path.join(www, 'index.html')), 'Android bundle must contain the game entry point');
assert.ok(fs.existsSync(path.join(www, 'scudplus.wasm')), 'Android bundle must contain the WebAssembly runtime');
assert.ok(fs.existsSync(path.join(www, 'd1', 'touch-tilt.js')), 'Android bundle must retain native device tilt steering');
assert.ok(fs.existsSync(path.join(www, 'd1', 'touch-layout.js')), 'Android bundle must retain the mobile touch layout');
assert.ok(fs.existsSync(path.join(www, 'ap', 'ap-inject.js')), 'Android bundle must contain the Archipelago injector');
assert.ok(fs.existsSync(path.join(www, 'ap', 'addresses.json')), 'Android bundle must contain the bundled RAM map');
assert.ok(fs.existsSync(path.join(www, 'ap', 'arcade-wheel.png')), 'Android bundle must contain the app icon asset');

const html = read('index.html');
assert.match(html, /\/ap\/ap-inject\.js/);
assert.match(html, /\/ap\/menu\.css/);
assert.match(html, /\/ap\/garage\.js/);
assert.match(html, /data-client-version="[^"]+"/);

const worker = read('engine-worker.js');
assert.match(worker, /__scudRamProbe/);
const host = read('engine-host.js');
assert.match(host, /filterInput/);
const renderer = read('webgpu-renderer.js');
assert.match(renderer, /ScudAP\?\.garage/);
const shader = read('shaders/r3d.wgsl');
assert.match(shader, /packed_paint/);
const version = read('version.js');
const packageVersion = require('../package.json').version;
assert.ok(version.includes(`CLIENT_VERSION = '${packageVersion}'`));

const nativePath = path.join(clientDir, 'android', 'app', 'src', 'main', 'java', 'io', 'github', 'scudraceap', 'MainActivity.java');
const nativeHost = fs.readFileSync(nativePath, 'utf8');
assert.match(nativeHost, /WebViewAssetLoader/);
assert.match(nativeHost, /CROSS_ORIGIN_ISOLATED_ALLOWLIST/);
assert.match(nativeHost, /setCrossOriginIsolatedAllowlist/);
assert.match(nativeHost, /Document-Isolation-Policy/);
assert.match(nativeHost, /onShowFileChooser/);
const manifest = fs.readFileSync(path.join(clientDir, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
assert.match(manifest, /android:usesCleartextTraffic="true"/);

assert.match(nativeHost, /parseResult/);

const addressSource = fs.readFileSync(path.join(clientDir, 'src', 'overlay', 'ap-game.js'), 'utf8');
assert.match(addressSource, /LOCAL_ADDRESSES_KEY/);
assert.match(addressSource, /writeLocalAddresses/);

const gradle = fs.readFileSync(path.join(clientDir, 'android', 'app', 'build.gradle'), 'utf8');
assert.match(gradle, /androidx\.webkit:webkit:1\.18\.0/);
assert.match(gradle, /compileSdk 37/);
assert.match(gradle, /minSdk 26/);

const metadata = JSON.parse(read('scudap-build.json'));
const gameSource = JSON.parse(fs.readFileSync(path.join(clientDir, 'game-source.json'), 'utf8'));
assert.equal(metadata.clientVersion, packageVersion);
assert.equal(metadata.gameCommit, gameSource.ref);
assert.equal(metadata.buildTarget, 'android-webview');

console.log('Android WebView bundle passed: mobile touch + tilt, Archipelago overlay, RAM hooks and paint shader are present.');

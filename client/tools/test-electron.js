'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');

const electronPackage = require('../node_modules/electron/package.json');
const electronBinary = require('electron');

assert.equal(electronPackage.version, '45.8.2', 'Electron must match the pinned project version');
assert.equal(typeof electronBinary, 'string', 'Electron must resolve to its executable path');
assert.ok(fs.existsSync(electronBinary), `Electron executable is missing: ${electronBinary}`);

const electronArgs = process.platform === 'linux' ? ['--no-sandbox', '--version'] : ['--version'];
const result = spawnSync(electronBinary, electronArgs, {
  encoding: 'utf8',
  timeout: 30000,
  windowsHide: true,
});

if (result.error) throw result.error;
assert.equal(
  result.status,
  0,
  `Electron failed to start.\nstdout: ${result.stdout}\nstderr: ${result.stderr}`,
);

const actual = String(result.stdout || result.stderr).trim().replace(/^v/, '');
assert.equal(actual, electronPackage.version, 'Electron executable reports an unexpected version');
console.log(`ok: Electron ${actual} binary is installed and starts successfully`);

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const window = { ScudAP: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/overlay/yaml.js'), 'utf8'), {
  window, document: {},
});
const yaml = window.ScudAP.serializeYaml('Racer', {
  goal: 'podium', podium_required: 5, podium_position: 5, reverse_mode: 'single_item',
});
assert.match(yaml, /goal: "podium"/);
assert.match(yaml, /podium_position: 5/);
assert(yaml.includes('\n'), 'YAML must contain actual line breaks');
assert(!yaml.includes('\\n'), 'YAML must not contain literal backslash-n');
assert.equal(yaml.split('\n').filter(line => line.trim().startsWith('podium_position:')).length, 1);
assert.doesNotMatch(yaml, /podium_position: 3/);
assert.match(window.ScudAP.serializeYaml('Racer', { goal: 'podium', podium_position: 99 }), /podium_position: 5/);
console.log('ok: YAML preserves the configured Top N podium position');

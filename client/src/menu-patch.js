'use strict';
// Adapt only the pinned host modules. Keep the fetched game tree disposable.
function patch(file, source) {
  function replace(needle, replacement) {
    if (!source.includes(needle)) throw new Error('Unsupported game revision in ' + file);
    source = source.replace(needle, () => replacement);
  }
  if (file === 'main.js') {
    replace("getPad: navigationGamepad, isOpen:", `getPad: () => {
    // Let the bindings, axis meters and deadzone tests own every button.
    const editing = !$('settingsModal').hidden &&
      (!$('controllerPanel').hidden || !$('inputPanel').hidden || !$('experimentalPanel').hidden);
    return editing ? null : navigationGamepad();
  }, isOpen:`);
  } else if (file === 'input.js') {
    replace('if (motion) pad.steer = motion.read(pad.steer);', `if (window.ScudAP?.motion?.enabled) pad.steer = window.ScudAP.motion.read(pad.steer);
        else if (motion) pad.steer = motion.read(pad.steer);`);
  } else if (file === 'webgpu-renderer.js') {
    replace("put('cpu', u32[2], u32[1] * VERTEX_BYTES);", `put('cpu', u32[2], u32[1] * VERTEX_BYTES);
    window.ScudAP?.garage?.panels(heap, u32, P, queue);`);
    replace('      P.uploaded = count;', `      window.ScudAP?.garage?.capture(heap, blocks, base, P.uploaded, count, P, queue);
      P.uploaded = count;`);
  }
  return source;
}
module.exports = { patch };

'use strict';
// Adapt only the pinned host modules. Keep the fetched game tree disposable.
function patch(file, source) {
  function replace(needle, replacement) {
    if (!source.includes(needle)) throw new Error('Unsupported game revision in ' + file);
    source = source.replace(needle, () => replacement);
  }
  if (file === 'main.js') {
    replace("import { CLIENT_VERSION, RELEASE_DATE } from './version.js';", "import { CLIENT_VERSION } from './version.js';");
    replace("// Footer version from version.js, the same one the rooms check (2026-11-18).\n{ const el = $('buildVersion'), time = document.createElement('time'), [y, m, d] = RELEASE_DATE.split('-'); time.dateTime = RELEASE_DATE; time.textContent = `${d}.${m}.${y.slice(2)}`; el?.replaceChildren(`v${CLIENT_VERSION} · `, time); }", "// Display the desktop application version, not the embedded web-port version/date.\n{ const el = $('buildVersion'); el?.replaceChildren(`v${CLIENT_VERSION}`); }");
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
/** Validate a dotted desktop application version before embedding it in game source. */
function validatedVersion(version) {
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error('Invalid ScudRaceAP application version.');
  }
  return version;
}

/** Align the embedded game's linked-room compatibility ID with this desktop release. */
function patchVersion(source, clientVersion) {
  const version = validatedVersion(clientVersion);
  const declaration = /export const CLIENT_VERSION = '[^']+';/g;
  const matches = source.match(declaration) || [];
  if (matches.length !== 1 || !source.includes('export const BUILD_ID') || !source.includes('scudplus-web-')) {
    throw new Error('Unsupported game version.js; cannot align the desktop build version.');
  }
  return source.replace(declaration, "export const CLIENT_VERSION = '" + version + "';");
}

/** Replace the stale upstream HTML placeholder before the main menu is first painted. */
function patchBuildVersionHtml(source, clientVersion) {
  const version = validatedVersion(clientVersion);
  const footer = /(<small\b(?=[^>]*\bid=["']buildVersion["'])[^>]*>)[\s\S]*?(<\/small>)/i;
  if (!footer.test(source)) throw new Error('Unsupported game index.html; build version footer was not found.');
  return source.replace(footer, (_match, open, close) => open + 'v' + version + close);
}
module.exports = { patch, patchVersion, patchBuildVersionHtml };

'use strict';

const { patchPaintShader } = require('./overlay/paint-utils');

// Shared by Electron's local server and the Android asset builder. Keep the
// shader and the depth-only pipeline in menu-patch.js on the same revision.
function patchRaceShader(source) {
  // Git on Windows can check out WGSL with CRLF. JS template literals use LF.
  source = source.replace(/\r\n?/g, '\n');

  function replace(needle, value) {
    if (!source.includes(needle) || source.indexOf(needle) !== source.lastIndexOf(needle)) {
      throw new Error('Unsupported Real3D shader near ' + needle.slice(0, 45));
    }
    source = source.replace(needle, () => value);
  }

  // Model 3 dimensions are 32 << n. Mip levels, micro textures (128)
  // and doubled mirror periods remain powers of two. This also handles
  // negative UVs without two signed integer remainders per axis and tap.
  const sizes = 'let size = vec2<i32>(32 << ((tex >> 22u) & 7u), 32 << ((tex >> 25u) & 7u));';
  if (!source.includes(sizes)) throw new Error('Unsupported Real3D texture dimensions');
  replace('let m = ((c % period) + period) % period;', 'let m = c & (period - 1);');

  // Adjacent texels share both their row and column wrapping calculations.
  replace(`fn fetch(base: vec2<i32>, size: vec2<i32>, c0: vec2<i32>, fmt: u32, addressing: u32, flags: u32) -> vec4<f32> {
  let cx = wrap(c0.x, size.x, (addressing & MIRROR_U) != 0u);
  let cy = wrap(c0.y, size.y, (addressing & MIRROR_V) != 0u);`,
    'fn fetch(base: vec2<i32>, cx: i32, cy: i32, fmt: u32, flags: u32) -> vec4<f32> {');
  replace(`  var a = fetch(b, s, i0, fmt, addressing, flags);
  var bb = fetch(b, s, vec2<i32>(i1.x, i0.y), fmt, addressing, flags);
  var c = fetch(b, s, vec2<i32>(i0.x, i1.y), fmt, addressing, flags);
  var d = fetch(b, s, i1, fmt, addressing, flags);`,
    `  let x0 = wrap(i0.x, s.x, (addressing & MIRROR_U) != 0u);
  let x1 = wrap(i1.x, s.x, (addressing & MIRROR_U) != 0u);
  let y0 = wrap(i0.y, s.y, (addressing & MIRROR_V) != 0u);
  let y1 = wrap(i1.y, s.y, (addressing & MIRROR_V) != 0u);
  var a = fetch(b, x0, y0, fmt, flags);
  var bb = fetch(b, x1, y0, fmt, flags);
  var c = fetch(b, x0, y1, fmt, flags);
  var d = fetch(b, x1, y1, fmt, flags);`);

  // Avoid dynamically indexed arrays in the per-pixel alpha edge fixup.
  // Preserve the order: later taps can read RGB propagated by earlier ones.
  const taps = ['a', 'bb', 'c', 'd'];
  const edges = [[0,1], [0,2], [1,0], [1,3], [2,0], [2,3], [3,2], [3,1]];
  replace(`    var taps = array<vec4<f32>, 4>(a, bb, c, d);
    var src = array<i32, 8>(0, 0, 1, 1, 2, 2, 3, 3);
    var dst = array<i32, 8>(1, 2, 0, 3, 0, 3, 2, 1);
    for (var e = 0; e < 8; e++) {
      if (taps[src[e]].a > taps[dst[e]].a) { taps[dst[e]] = vec4<f32>(taps[src[e]].rgb, taps[dst[e]].a); }
    }
    return mix(mix(taps[0], taps[1], f.x), mix(taps[2], taps[3], f.x), f.y);`,
    edges.map(([from, to]) => {
      const src = taps[from], dst = taps[to];
      return `    if (${src}.a > ${dst}.a) { ${dst} = vec4<f32>(${src}.rgb, ${dst}.a); }`;
    }).join('\n') + '\n    return mix(mix(a, bb, f.x), mix(c, d, f.x), f.y);');

  // No color writes in this pass. Every surface whose texture could affect
  // alpha is discarded, so only vertex alpha and the clip plane are needed.
  const clip = 'if (vp.fog_color.w < 0.0 && dot(i.view_pos, vp.sun.xyz) + vp.fog_color.x > vp.fog_color.y) { discard; }';
  if (!source.includes(clip)) throw new Error('Unsupported Real3D clip plane');
  replace(`  if (vp.quality.x <= -1000.0) {   // translucent depth prepass
    if ((flags & (TEX_ALPHA | ALPHA_TEST | LUMINOUS)) != 0u) { discard; }
    return c;
  }`, '');
  source += `
@fragment fn fs_depth(i: VOut) -> @location(0) vec4<f32> {
  if ((i.flags & (TEX_ALPHA | ALPHA_TEST | LUMINOUS)) != 0u || i.color.a < 1.0 / 32.0) { discard; }
  ${clip}
  return vec4<f32>(0.0);
}
`;
  return patchPaintShader(source);
}

module.exports = { patchRaceShader };

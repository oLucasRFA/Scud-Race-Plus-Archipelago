'use strict';
(function (root) {
  const PRIMARY_FLAG = 0x80000000;
  const SECONDARY_FLAG = 0x40000000;
  const FLAG_MASK = (PRIMARY_FLAG | SECONDARY_FLAG) >>> 0;
  const PROTECTED_FLAGS = 2 | 64 | 512; // alpha-test, luminous, texture-alpha
  const NEEDLE = 'var c = t * col;';

  function validHex(value) {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  }

  function encodeTarget(micro, hex) {
    if (!validHex(hex)) throw new Error('Paint color must be a six-digit HEX value.');
    const rgb = parseInt(hex.slice(1), 16);
    // Model 3 micro-texture sampling only consumes the low byte. Keep it intact
    // and store the RGB target in the otherwise unused upper 24 bits.
    return ((((rgb & 0xffffff) << 8) | (micro & 0xff)) >>> 0);
  }

  function isChromatic(color) {
    const rgb = Number(color) & 0xffffff;
    const channels = [rgb & 255, (rgb >>> 8) & 255, (rgb >>> 16) & 255];
    return Math.max(...channels) - Math.min(...channels) >= 48;
  }

  function classifyMaterials(frequencies) {
    const entries = Array.from(frequencies instanceof Map ? frequencies.entries() : frequencies || [])
      .map(([color, count]) => [Number(color) >>> 0, Number(count)])
      .filter(([color, count]) => Number.isFinite(count) && count > 0)
      .sort((a, b) => b[1] - a[1]);
    if (!entries.length) return { primary: null, secondary: null };
    const [primary, primaryCount] = entries[0];
    const secondaryEntry = entries.slice(1).find(([color, count]) =>
      color !== primary && isChromatic(color) && count >= Math.max(3, primaryCount * 0.002));
    return { primary, secondary: secondaryEntry ? secondaryEntry[0] : null };
  }

  function smoothstep(edge0, edge1, value) {
    const x = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
    return x * x * (3 - 2 * x);
  }

  function paintMask(rgb, flags = 0, textured = true) {
    if ((flags & PROTECTED_FLAGS) !== 0) return 0;
    if (!textured) return 1;
    const r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const coloredDetail = smoothstep(0.08, 0.22, chroma);
    const brightDetail = smoothstep(0.93, 0.99, luminance);
    const darkDetail = 1 - smoothstep(0.025, 0.12, luminance);
    return (1 - Math.max(coloredDetail, brightDetail, darkDetail));
  }

  function patchPaintShader(source) {
    if (typeof source !== 'string' || source.split(NEEDLE).length !== 2) {
      throw new Error('Unsupported r3d.wgsl: expected exactly one paint shader insertion point.');
    }
    return source.replace(NEEDLE, `var c = t * col;
  // ScudAP paint targets travel in the unused upper 24 bits of micro. The
  // low byte remains untouched for the game's micro-texture selection.
  if ((flags & 0xC0000000u) != 0u) {
    let packed_paint = i.micro >> 8u;
    let paint_rgb = vec3<f32>(
      f32((packed_paint >> 16u) & 255u),
      f32((packed_paint >> 8u) & 255u),
      f32(packed_paint & 255u)
    ) / 255.0;
    let tex_luma = dot(t.rgb, vec3<f32>(0.299, 0.587, 0.114));
    let tex_chroma = max(t.r, max(t.g, t.b)) - min(t.r, min(t.g, t.b));
    let colored_detail = smoothstep(0.08, 0.22, tex_chroma);
    let bright_detail = smoothstep(0.78, 0.94, tex_luma);
    let dark_detail = 1.0 - smoothstep(0.025, 0.12, tex_luma);
    let protected_material = select(0.0, 1.0, (flags & (LUMINOUS | TEX_ALPHA | ALPHA_TEST)) != 0u);
    let textured = (flags & TEXTURED) != 0u;
    let texture_mask = 1.0 - max(colored_detail, max(bright_detail, dark_detail));
    let paint_mask = select(1.0, texture_mask, textured) * (1.0 - protected_material);
    let paint_brightness = select(1.0, max(tex_luma, 0.06), textured);
    let painted = paint_rgb * paint_brightness;
    c = vec4<f32>(mix(c.rgb, painted, paint_mask), c.a);
  }`);
  }

  const api = {
    PRIMARY_FLAG, SECONDARY_FLAG, FLAG_MASK, PROTECTED_FLAGS,
    validHex, encodeTarget, isChromatic, classifyMaterials, paintMask, patchPaintShader,
  };
  root.ScudAPPaint = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

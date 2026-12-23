'use strict';
(function (root) {
  const PRIMARY_FLAG = 0x80000000;
  const SECONDARY_FLAG = 0x40000000;
  const DARK_BASE_FLAG = 0x20000000;
  const MATTE = 0x10000000, METALLIC = 0x08000000;
  const FLAG_MASK = (PRIMARY_FLAG | SECONDARY_FLAG | DARK_BASE_FLAG | MATTE | METALLIC) >>> 0;
  const BODY_FLAGS = 1 | 256; // textured, specular
  const PROTECTED_FLAGS = 2 | 64 | 512 | 0x800000; // alpha-test, luminous, texture-alpha, secret sheet
  const NEEDLE = 'var c = t * col;';

  function validHex(value) {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  }

  function paintCode(id, paint) {
    if (!Number.isInteger(id) || id < 0 || id > 3) throw new Error('Invalid GT car');
    const color = hex => {
      if (hex == null) return 'STOCK';
      if (!validHex(hex)) throw new Error('Invalid paint');
      return hex.slice(1).toUpperCase();
    };
    const code = ['SRP1', id, color(paint.primary), color(paint.secondary)].join('-');
    return code + (paint.finish === 'matte' ? '-M' : paint.finish === 'metallic' ? '-G' : '');
  }

  function parsePaintCode(text) {
    const m = /^SRP1-([0-3])-(STOCK|[A-F0-9]{6})-(STOCK|[A-F0-9]{6})(?:-([MG]))?$/.exec(String(text).trim().toUpperCase());
    if (!m) return null;
    const color = value => value === 'STOCK' ? null : '#' + value.toLowerCase();
    return { id: Number(m[1]), primary: color(m[2]), secondary: color(m[3]), finish: m[4] === 'M' ? 'matte' : m[4] === 'G' ? 'metallic' : 'standard' };
  }

  function encodeTarget(micro, hex) {
    if (!validHex(hex)) throw new Error('Paint color must be a six-digit HEX value.');
    const rgb = parseInt(hex.slice(1), 16);
    // Model 3 micro-texture sampling only consumes the low byte. Keep it intact
    // and store the RGB target in the otherwise unused upper 24 bits.
    return ((((rgb & 0xffffff) << 8) | (micro & 0xff)) >>> 0);
  }

  // The pinned renderer stores two adjacent 128x128 reflection maps per GT.
  // Order follows carCursor 4..7, not the left-to-right order on screen.
  const RACE_BASE = 0x4a00400;
  const PRIMARY = 1, SECONDARY = 2;
  const LIVERIES = [
    { showroom: 0x4800400, first: PRIMARY,   dark: 0 },         // Porsche: yellow, red
    { showroom: 0x4880400, first: PRIMARY,   dark: SECONDARY }, // Viper: white, blue
    { showroom: 0x4800600, first: SECONDARY, dark: SECONDARY }, // Ferrari: blue, yellow
    { showroom: 0x4880600, first: PRIMARY,   dark: PRIMARY },   // McLaren: blue, orange
  ];

  const SHOWROOM_BASES = LIVERIES.map(car => car.showroom);

  // The vertex tint alone is usually white for BOTH maps. Match only opaque
  // textured, specular body panels. The third map (+0x100) belongs to glass.
  function panelRole(id, showroom, tex, flags, rgba) {
    if (!LIVERIES[id] || (flags & BODY_FLAGS) !== BODY_FLAGS ||
        (flags & PROTECTED_FLAGS) || (rgba >>> 24) !== 255) return 0;
    const base = showroom ? SHOWROOM_BASES[id] : RACE_BASE;
    if (tex !== base && tex !== base + 0x80) return 0;
    const first = LIVERIES[id].first;
    return tex === base ? first : (first === PRIMARY ? SECONDARY : PRIMARY);
  }

  function panelFlags(id, role, finish) {
    const marker = role === PRIMARY ? PRIMARY_FLAG : SECONDARY_FLAG;
    const material = finish === 'matte' ? MATTE : finish === 'metallic' ? METALLIC : 0;
    return (marker | material | (LIVERIES[id].dark === role ? DARK_BASE_FLAG : 0)) >>> 0;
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
    // These maps contain factory paint baked into the reflection. Keep its
    // shading and specular peaks, without mixing the old hue into the new one.
    let peak = max(t.r, max(t.g, t.b));
    let low = min(t.r, min(t.g, t.b));
    let gain = select(1.0, 1.9, (flags & 0x20000000u) != 0u);
    let shade = min(1.0, peak * gain);
    let glint = smoothstep(0.83, 1.0, low * gain);
    let matte = (flags & 0x10000000u) != 0u;
    let metal = (flags & 0x08000000u) != 0u;
    let tone = select(shade, 0.42 + 0.48 * shade, matte);
    let shine = select(glint, 0.04 * glint, matte);
    let coated = mix(paint_rgb * tone, vec3<f32>(1.0), shine);
    let metallic = mix(paint_rgb * shade * shade, mix(paint_rgb, vec3<f32>(1.0), 0.72),
                       0.52 * smoothstep(0.65, 1.0, peak * gain) + 0.48 * glint);
    let painted = select(coated, metallic, metal);
    c = vec4<f32>(painted * col.rgb, c.a);
  }`);
  }

  const api = {
    FLAG_MASK, SHOWROOM_BASES, PRIMARY, SECONDARY,
    validHex, paintCode, parsePaintCode, encodeTarget, panelRole, panelFlags, patchPaintShader,
  };
  root.ScudAPPaint = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

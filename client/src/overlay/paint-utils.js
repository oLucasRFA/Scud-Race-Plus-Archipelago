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
    return code + (paint.finish === 'matte' ? '-M' : paint.finish === 'metallic' ? '-G' : '') +
      (paint.rims ? '-W' + color(paint.rims) : '') +
      (/^\d{2}$/.test(paint.number) ? '-N' + paint.number : '');
  }

  function parsePaintCode(text) {
    const m = /^SRP1-([0-3])-(STOCK|[A-F0-9]{6})-(STOCK|[A-F0-9]{6})(?:-([MG]))?(?:-W([A-F0-9]{6}))?(?:-N([0-9]{2}))?$/.exec(String(text).trim().toUpperCase());
    if (!m) return null;
    const color = value => value === 'STOCK' ? null : '#' + value.toLowerCase();
    return { id: Number(m[1]), ...(m[6] ? {number:m[6]} : {}), ...(m[5] ? {rims:color(m[5])} : {}), primary: color(m[2]), secondary: color(m[3]), finish: m[4] === 'M' ? 'matte' : m[4] === 'G' ? 'metallic' : 'standard' };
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

  // The four wheel instances follow four body sections. Require a matching
  // colour-table layout and verify both axles in the car's local coordinates.
  const wheelLayouts = [[30,1.06,1.29], [48,1.22,1.22], [29,1.16,1.40], [42,1.14,1.59]];
  function vehicleBase(words, model) {
    const layout = wheelLayouts[model];
    if (!layout) return -1;
    const f = new Float32Array(words.buffer, words.byteOffset, words.length);
    const last = Math.min(words.length - 160, 20 * 128);
    for (let b=0; b<=last; b+=20) {
      if (words[b+16] !== 0 || words[b+96] !== layout[0]) continue;
      let valid = true;
      for (let i=0; i<4; i++) {
        const w = b + 80 + i*20;
        const x = f[w+9]-f[b+9], y = f[w+10]-f[b+10], z = f[w+11]-f[b+11];
        const side = x*f[b]+y*f[b+1]+z*f[b+2];
        const axle = x*f[b+6]+y*f[b+7]+z*f[b+8];
        if (!(Math.abs(side - (i%2 ? .72 : -.72)) < .22 &&
              Math.abs(axle - (i<2 ? -layout[1] : layout[2])) < .18)) {
          valid = false;
          break;
        }
      }
      if (valid) return b;
    }
    return -1;
  }

  // Five rows of three pixels. Keep a single font for WebGL and WebGPU.
  const digits = ['75557','26227','71747','71717','55711','74717','74757','71111','75757','75717']
    .map(value => parseInt(value, 8));

  function patchPaintShader(source) {
    if (typeof source !== 'string' || source.split(NEEDLE).length !== 2) {
      throw new Error('Unsupported r3d.wgsl: expected exactly one paint shader insertion point.');
    }
    source = source.replace('if ((flags & INVERT_RGB)', `if ((flags & 0x02000000u) != 0u) {
      // Each side and hood plate has its own integral UV origin.
      let uv = fract(i.uv);
      let d = (i.micro >> 8u) & 255u;
      let index = select(d / 10u, d % 10u, uv.x >= 0.5);
      let font = array<u32,10>(${digits.map(n=>n+'u').join(',')});
      let p = vec2<i32>(floor(vec2<f32>(fract(uv.x*2.0)*4.0-0.5, uv.y*8.0-1.5)));
      let inside = p.x >= 0 && p.y >= 0 && p.x < 3 && p.y < 5;
      let bit = u32(clamp(14 - (p.y*3 + p.x), 0, 14));
      let ink = inside && ((font[index] >> bit) & 1u) != 0u;
      t = vec4<f32>(select(vec3<f32>(0.98), vec3<f32>(0.018,0.035,0.06), ink), 1.0);
    }
    if ((flags & INVERT_RGB)`);
    source = source.replace('v.micro = statics[b + 22u];', `v.micro = statics[b + 22u];
  // The pinned instance layout reserves words 18 and 19. Tag player
  // body plates and rims separately, leaving tyre textures untouched.
  let plate = instances[ib + 19u];
  if ((plate >> 24u) == 0xA8u && (st & 0xffffff3fu) == 0x02660400u) {
    v.flags |= 0x02000000u;
    v.micro = (plate << 8u) | (v.micro & 255u);
  }
  let rim = instances[ib + 18u];
  if ((rim >> 24u) == 0xA7u && (st == 0x74ac0080u || st == 0x74a80080u ||
       st == 0x74a80000u || st == 0x74ac0000u)) {
    v.flags |= 0x04000000u;
    v.micro = (rim << 8u) | (v.micro & 255u);
  }`);
    return source.replace(NEEDLE, `var c = t * col;
  // ScudAP paint targets travel in the unused upper 24 bits of micro. The
  // low byte remains untouched for the game's micro-texture selection.
  if ((flags & 0x04000000u) != 0u) {
    let wheel = unpack4x8unorm(i.micro).wzy;
    let light = dot(t.rgb, vec3<f32>(0.3, 0.6, 0.1));
    c = vec4<f32>(wheel * (0.25 + 0.85 * light), c.a);
  }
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
    digits, vehicleBase, validHex, paintCode, parsePaintCode, encodeTarget, panelRole, panelFlags, patchPaintShader,
  };
  root.ScudAPPaint = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

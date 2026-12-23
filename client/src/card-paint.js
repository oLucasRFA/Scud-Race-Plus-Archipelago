'use strict';

// The car cards are part of the 496x384 front layer.
// Draw only a coverage mask, once per renderer. All picture data, including
// the two brightness levels of each card, stays in the game's front texture.
function createCardMask() {
  const mask = new Uint8Array(496 * 110);
  // Local coordinates in each 110x110 picture. Scan at pixel centres so
  // that the mask uses exactly the same grid as the nearest HUD sampler.
  // 0 keeps the original pixel, 1..4 identify the card and 5 is the
  // Porsche band, whose lettering has the same hue as its body.
  function polygon(card, points, value = card + 1) {
    for (let y = 0; y < 110; y++) {
      const edges = [];
      for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
        const x0 = points[j], y0 = points[j+1], x1 = points[i], y1 = points[i+1];
        if ((y0 > y + .5) !== (y1 > y + .5)) {
          edges.push(Math.round(x0 + (x1 - x0) * (y + .5 - y0) / (y1 - y0)));
        }
      }
      edges.sort((a, b) => a - b);
      const row = y * 496 + 16 + card * 118;
      for (let i = 0; i < edges.length; i += 2) mask.fill(value, row + edges[i], row + edges[i+1]);
    }
  }
  // Porsche 911 GT2. Exclude the windscreen, wheels, lamps and hood badge.
  polygon(0, [9,76,10,70,13,62,21,57,41,48,86,53,86,37,51,37,56,34,81,34,90,36,
    87,49,94,47,96,42,103,47,100,64,89,77,89,68,86,69,81,82,79,94,65,103,49,102,25,98,10,91,11,82]);
  polygon(0, [71,31,97,31,97,41,95,41,95,34,71,34]);
  polygon(0, [37,45,41,44,41,48,37,48]);
  polygon(0, [14,62,20,58,26,66,60,70,72,65,87,64,89,66,86,71,68,71,61,79,17,72], 5);
  polygon(0, [97,44,103,47,100,63,90,75], 5);
  polygon(0, [11,70,14,64,19,62,21,65,20,69,16,71,12,72], 0);
  polygon(0, [59,77,60,72,64,68,69,68,71,71,70,77,66,80,61,80], 0);
  polygon(0, [31,53,40,51,47,53,37,58], 0);

  // Ferrari F40. Leave the headlight covers, number panels and logos intact.
  polygon(1, [6,36,25,32,48,32,54,33,61,37,50,36,30,38,32,53,69,49,76,47,
    87,51,99,61,106,73,105,82,100,87,66,99,49,100,33,90,31,77,25,63,24,74,
    11,61,7,51,5,39,15,45,22,42,27,47,27,38,14,37,12,43]);
  polygon(1, [5,35,14,35,30,54,20,55,9,45]);
  polygon(1, [60,40,63,37,67,37,67,40,61,42]);
  polygon(1, [40,76,54,73,62,87,49,85], 0);
  polygon(1, [90,64,98,63,105,72,100,75], 0);
  polygon(1, [18,51,24,49,29,53,23,58,23,65,19,61], 0);
  polygon(1, [73,52,83,51,92,57,83,59], 0);
  polygon(1, [81,78,83,78,85,82,83,82], 0);

  // Dodge Viper. Its white body and the grey road cannot be separated by hue.
  polygon(2, [3,48,10,43,19,41,25,41,14,47,12,53,34,59,43,56,56,55,63,53,75,55,87,59,96,64,
    105,75,105,90,99,97,80,104,58,105,42,101,41,92,37,79,32,74,28,76,27,89,
    10,74,8,60,4,55]);
  polygon(2, [4,40,12,39,24,39,35,39,43,42,47,46,30,46,22,43,5,43]);
  polygon(2, [96,65,104,71,105,78,99,75], 0);
  polygon(2, [33,62,40,60,48,63,42,66], 0);
  polygon(2, [51,96,54,91,61,92,63,98,57,99], 0);
  polygon(2, [35,75,47,75,61,78,72,83,67,87,54,85,43,82,39,79], 0);

  // McLaren F1 GTR. Keep the Gulf roundel and the orange wheels as supplied.
  polygon(3, [10,78,15,63,22,53,31,49,40,47,40,52,48,55,82,55,82,38,59,37,
    63,34,78,33,89,35,101,39,101,54,94,67,94,55,87,65,82,82,81,92,73,98,
    63,101,40,100,21,95,12,89]);
  polygon(3, [39,43,42,42,43,45,39,48]);
  polygon(3, [17,65,22,55,29,57,24,68], 0);
  polygon(3, [54,78,62,67,78,64,70,78,63,80], 0);
  polygon(3, [65,57,78,55,80,61,65,65], 0);
  polygon(3, [27,79,28,73,34,67,43,65,48,69,47,75,40,81,32,82], 0);
  polygon(3, [43,93,68,93,68,96,44,96], 0);
  return mask;
}

function patchCardShader(source) {
  const fields = 'scene_coeff: vec4<f32>,';
  const sample = 'front = front_s;';
  const fragment = '@fragment fn fs(';
  if (source.includes('card_paint:') || [fields, sample, fragment].some(needle => source.split(needle).length !== 2)) {
    throw Error('Unsupported compose.wgsl car card layout');
  }
  return source.replace(fields, fields + '\n  card_paint: array<vec4<f32>, 8>,').replace(fragment, `
@group(0) @binding(6) var card_mask: texture_2d<u32>;

fn paint_card(uv: vec2<f32>, original: vec4<f32>) -> vec4<f32> {
  let pos = vec2<i32>(floor(uv * vec2<f32>(496.0, 384.0)));
  if (pos.y < 88 || pos.y >= 198 || original.a == 0.0) { return original; }
  let region = textureLoad(card_mask, pos - vec2<i32>(0, 88), 0).r;
  if (region == 0u) { return original; }
  let card = select(region - 1u, 0u, region == 5u);
  let rgb = original.rgb;
  let peak = max(rgb.r, max(rgb.g, rgb.b));
  let low = min(rgb.r, min(rgb.g, rgb.b));
  // The selected card flashes independently of the cursor. Read its border
  // to preserve the dimmed palette even when the selected paint is white.
  let edge = textureLoad(front_tex, vec2<i32>(16 + i32(card) * 118, 65), 0).rgb;
  // Reject other art during transitions between the course, car and gear menus.
  if (edge.r != edge.g || abs(edge.b - edge.r * 0.667) > 0.06 || edge.r < 0.4) { return original; }
  let light = select(0.57, 1.0, edge.r > 0.7);
  var secondary = false;
  switch card {
    case 0u: { secondary = region == 5u; }
    case 1u: { // Ferrari: keep the white IGOL lettering on the blue hood.
      secondary = rgb.b > rgb.r;
      if (secondary && rgb.r > 0.4 * light) { return original; }
    }
    case 2u: { // Viper: separate the blue stripes from shaded white paint.
      secondary = rgb.b - rgb.r > 0.16 * light && rgb.b > 1.14 * rgb.g;
    }
    default: { secondary = rgb.r > rgb.b; }
  }
  let paint = pc.card_paint[card * 2u + select(0u, 1u, secondary)];
  if (paint.a == 0.0) { return original; }
  let white_body = card == 2u && !secondary;
  let blue_base = (card == 1u && secondary) || (card == 3u && !secondary);
  let brightness = min(light, peak * select(1.0, 1.23, blue_base));
  // Keep highlights visible on black paint and avoid flattening white panels.
  let gloss = select(0.62 * low / light, smoothstep(0.78, 1.0, low / light), white_body);
  let sheen = 0.13 * (1.0 - max(paint.r, max(paint.g, paint.b)));
  let painted = mix(paint.rgb + vec3<f32>(sheen), vec3<f32>(1.0), gloss) * brightness;
  let coverage = select(smoothstep(0.06, 0.25, (peak - low) / max(peak, 0.01)), 1.0, white_body);
  return vec4<f32>(mix(rgb, painted, coverage), original.a);
}
` + fragment).replace(sample, `front = front_s;
      if (pc.fill.y > 0.0) { front = paint_card(hq, front_s); }`);
}

module.exports = { createCardMask, patchCardShader };

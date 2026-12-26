// Dệt ảnh người mẫu từ một tấm lưới chỉ: mỗi ô là chỗ một sợi dọc hoặc sợi ngang nằm trên,
// và từng sợi chạy tới vào lúc khác nhau theo `progress`.
uniform sampler2D map;
uniform float progress, time;
uniform vec2 grid;
uniform vec3 thread, coral;
varying vec2 vUv;

float random(float n) { return fract(sin(n * 127.1) * 43758.5453); }

void main() {
  vec4 photo = texture2D(map, vUv);
  if (photo.a < 0.02) discard;

  vec2 scaled = vUv * grid, cell = floor(scaled), inside = fract(scaled);
  float fromTop = 1.0 - vUv.y;
  float warpOnTop = mod(cell.x + cell.y, 2.0);
  float reach = progress * 2.05;
  float fromEdge = mod(cell.y, 2.0) < 0.5 ? vUv.x : 1.0 - vUv.x;
  float warp = reach - fromTop * 1.05 - random(cell.x) * 0.55;
  float weft = reach - fromTop * 1.05 - fromEdge * 0.35 - random(cell.y + 31.0) * 0.3;
  float arrived = mix(weft, warp, warpOnTop);

  float woven = smoothstep(0.0, 0.03, arrived);
  float fresh = woven * (1.0 - smoothstep(0.03, 0.2, arrived));
  float bulge = mix(sin(3.1416 * inside.y), sin(3.1416 * inside.x), warpOnTop);
  float flatness = smoothstep(0.12, 0.5, arrived);
  vec3 cloth = photo.rgb * mix(0.45 + 0.75 * bulge, 1.0, flatness) + coral * fresh * 0.35 * bulge;

  float lineX = 1.0 - smoothstep(0.06, 0.22, abs(inside.x - 0.5));
  float lineY = 1.0 - smoothstep(0.06, 0.22, abs(inside.y - 0.5));
  float shimmer = 0.5 + 0.5 * sin(fromTop * 18.0 - time * 1.6);
  float line = max(lineX * mix(0.55, 1.0, warpOnTop), lineY * mix(1.0, 0.55, warpOnTop));
  vec4 net = vec4(thread * (0.62 + 0.38 * shimmer), line * 0.62);

  gl_FragColor = mix(net, vec4(cloth, 1.0), woven);
  gl_FragColor.a *= photo.a;
  #include <colorspace_fragment>
}

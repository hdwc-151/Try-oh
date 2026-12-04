const FitsySampleMesh = (() => {
  const materials = [
    { rgb: [0.23, 0.16, 0.12], alpha: 1 },
    { rgb: [0.52, 0.38, 0.26], alpha: 0.35 },
    { rgb: [0.72, 0.50, 0.29], alpha: 1 },
  ];
  const faces = [];
  const triangle = (color, a, b, c) => faces.push({ color, points: [a, b, c] });
  const quad = (color, a, b, c, d) => {
    triangle(color, a, b, c);
    triangle(color, a, c, d);
  };

  function box(color, x0, x1, y0, y1, z0, z1) {
    const a = [x0, y0, z0], b = [x1, y0, z0], c = [x1, y1, z0], d = [x0, y1, z0];
    const e = [x0, y0, z1], f = [x1, y0, z1], g = [x1, y1, z1], h = [x0, y1, z1];
    quad(color, d, c, b, a);
    quad(color, e, f, g, h);
    quad(color, a, b, f, e);
    quad(color, b, c, g, f);
    quad(color, c, d, h, g);
    quad(color, d, a, e, h);
  }

  function lens(center) {
    const sections = 28;
    const point = (index, radius, depth) => {
      const angle = index * 2 * Math.PI / sections;
      return [center + Math.cos(angle) * 0.032 * radius, Math.sin(angle) * 0.026 * radius, depth];
    };
    for (let index = 0; index < sections; index++) {
      const next = index + 1;
      const a = point(index, 1, 0.004), b = point(next, 1, 0.004);
      const c = point(next, 0.86, 0.004), d = point(index, 0.86, 0.004);
      const e = point(index, 1, 0), f = point(next, 1, 0);
      const g = point(next, 0.86, 0), h = point(index, 0.86, 0);
      quad(0, a, b, c, d);
      quad(0, h, g, f, e);
      quad(0, e, f, b, a);
      quad(0, d, c, g, h);
      triangle(1, [center, 0, 0.002], point(index, 0.86, 0.002), point(next, 0.86, 0.002));
    }
  }

  lens(-0.037);
  lens(0.037);
  box(0, -0.009, 0.009, 0.004, 0.009, 0, 0.004);
  for (const side of [-1, 1]) {
    const center = 0.065 * side;
    box(0, center - 0.002, center + 0.002, 0.002, 0.007, -0.115, 0);
    box(2, center - 0.003, center + 0.003, 0.004, 0.008, -0.006, 0);
  }
  return { materials, faces };
})();

if (typeof module !== 'undefined') module.exports = FitsySampleMesh;

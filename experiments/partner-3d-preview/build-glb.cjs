const { writeFileSync } = require('node:fs');
const path = require('node:path');
const mesh = require('./geometry.js');

const views = [];
const accessors = [];
const vertexData = [];
let offset = 0;

function accessor(values, withBounds = false) {
  const bytes = Buffer.alloc(values.length * 4);
  values.forEach((value, index) => bytes.writeFloatLE(value, index * 4));
  const view = views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target: 34962 }) - 1;
  offset += bytes.length;
  vertexData.push(bytes);
  const props = { bufferView: view, componentType: 5126, count: values.length / 3, type: 'VEC3' };
  if (withBounds) {
    const vectors = [0, 1, 2].map(axis => values.filter((_value, index) => index % 3 === axis));
    props.min = vectors.map(axis => Math.min(...axis));
    props.max = vectors.map(axis => Math.max(...axis));
  }
  return accessors.push(props) - 1;
}

function normal([a, b, c]) {
  const u = b.map((value, i) => value - a[i]);
  const v = c.map((value, i) => value - a[i]);
  const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const len = Math.hypot(...cross);
  return cross.map(value => len ? value / len : 0);
}

const primitives = mesh.materials.map((_material, index) => {
  const faces = mesh.faces.filter(face => face.color === index);
  const positions = faces.flatMap(({ points }) => points.flat());
  const normals = faces.flatMap(({ points }) => {
    const direction = normal(points);
    return [...direction, ...direction, ...direction];
  });
  return { attributes: { POSITION: accessor(positions, true), NORMAL: accessor(normals) }, material: index };
});
const gltf = {
  asset: { version: '2.0', generator: 'Fitsy partner preview' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0 }],
  meshes: [{ name: 'Sample eyewear', primitives }],
  materials: mesh.materials.map(({ rgb, alpha }) => ({
    pbrMetallicRoughness: { baseColorFactor: [...rgb, alpha], metallicFactor: 0, roughnessFactor: 0.48 },
    doubleSided: true, ...(alpha < 1 ? { alphaMode: 'BLEND' } : {}),
  })),
  accessors, bufferViews: views, buffers: [{ byteLength: offset }],
};
const alignment = size => Math.ceil(size / 4) * 4;
const json = Buffer.from(JSON.stringify(gltf));
const paddedJson = Buffer.alloc(alignment(json.length), 0x20);
json.copy(paddedJson);
const bytes = Buffer.concat(vertexData);
const header = Buffer.alloc(12);
header.write('glTF', 0, 'ascii');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(header.length + 16 + paddedJson.length + bytes.length, 8);
function chunk(data, kind) {
  const header = Buffer.alloc(8);
  header.writeUInt32LE(data.length, 0);
  header.writeUInt32LE(kind, 4);
  return Buffer.concat([header, data]);
}
writeFileSync(path.join(__dirname, 'assets', 'kinh-tron.glb'),
  Buffer.concat([header, chunk(paddedJson, 0x4e4f534a), chunk(bytes, 0x004e4942)]));

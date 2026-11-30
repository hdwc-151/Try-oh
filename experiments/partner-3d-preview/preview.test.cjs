const { strict: assert } = require('node:assert');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { resolve, sampleUrl } = require('./catalog.js');

test('maps a supported link to a local development SKU', () => {
  const result = resolve(sampleUrl + '/?utm_source=demo');
  assert.equal(result.canonical, sampleUrl);
  assert.equal(result.product.sku, 'FITSY-DEMO-EY01');
  assert.equal(result.product.media, 'model3d');
  assert.equal(resolve(sampleUrl + '-anh').product.media, 'poster');
});

test('shows an explanation for an unsupported partner, variant or SKU', () => {
  assert.ok(resolve('https://other.example/san-pham/kinh-tron').error);
  assert.ok(resolve('http://catalog.fitsy.invalid/san-pham/kinh-tron').error);
  assert.ok(resolve(sampleUrl + '?size=L').error);
  assert.ok(resolve(sampleUrl + '-khac').error);
  assert.ok(resolve('khong-la-link').error);
});

test('includes a GLB version 2 with matching chunk lengths', () => {
  const glb = readFileSync(path.join(__dirname, 'assets', 'kinh-tron.glb'));
  assert.equal(glb.toString('ascii', 0, 4), 'glTF');
  assert.equal(glb.readUInt32LE(4), 2);
  assert.equal(glb.readUInt32LE(8), glb.length);
  const jsonSize = glb.readUInt32LE(12);
  const mesh = JSON.parse(glb.toString('utf8', 20, 20 + jsonSize));
  assert.equal(mesh.asset.version, '2.0');
  assert.equal(mesh.meshes[0].primitives.length, 3);
  assert.equal(mesh.buffers[0].byteLength, glb.readUInt32LE(20 + jsonSize));
});

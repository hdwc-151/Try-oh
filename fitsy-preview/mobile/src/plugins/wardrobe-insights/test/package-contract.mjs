import assert from 'node:assert/strict';
import test from 'node:test';
const { summarizeWardrobe } = await import(new URL('../dist/index.js', import.meta.url).href);

const now = Date.UTC(2026, 10, 24);
const ago = days => new Date(now - days * 86_400_000).toISOString();
const item = (id, age = 35) => Object.freeze({ id, category: 'top', createdAt: ago(age) });
const run = (garments, outfits = [], colors = []) => summarizeWardrobe({ now, garments, outfits, colors, categories: ['shoe', 'top'] });

test('empty wardrobe keeps configured category order with zeroes', () => {
  assert.deepEqual(run([]), { total: 0, outfitTotal: 0, byCategory: [{ category: 'shoe', count: 0 }, { category: 'top', count: 0 }], favorites: [], dormant: [], colorGroups: [] });
});

test('time boundaries, ties and counts preserve the mobile screen semantics', () => {
  const garments = Object.freeze([item('a'), item('b'), item('c', 7), item('d')]);
  const result = run(garments, [
    { garmentIds: ['a', 'b'], createdAt: ago(30) },
    { garmentIds: ['d', 'deleted'], createdAt: ago(31) },
  ]);
  assert.equal(result.total, 4);
  assert.equal(result.outfitTotal, 2);
  assert.deepEqual(result.favorites.map(entry => entry.item.id), ['a', 'b', 'd']);
  assert.deepEqual(result.dormant.map(entry => entry.id), ['d']);
  assert.equal(result.byCategory[1].count, 4);
});

test('palette excludes removed or incomplete rows and preserves first swatch', () => {
  const color = (id, name, hex) => ({ id, name, hex });
  const result = run([item('a'), item('b')], [], [
    color('a', 'blue', '#125'), color('deleted', 'tan', '#abc'), color('b', 'blue', '#12a'), color('b', null, '#baa'),
  ]);
  assert.deepEqual(result.colorGroups, [{ name: 'blue', hex: '#125', count: 2 }]);
});

test('caps favorites and dormant rows without sorting the input', () => {
  const rows = Array.from({ length: 12 }, (_, i) => item(String(i)));
  const result = run(rows, [{ garmentIds: rows.map(row => row.id), createdAt: ago(31) }]);
  assert.deepEqual(result.favorites.map(entry => entry.item.id), ['0', '1', '2']);
  assert.deepEqual(result.dormant, rows.slice(0, 8));
});

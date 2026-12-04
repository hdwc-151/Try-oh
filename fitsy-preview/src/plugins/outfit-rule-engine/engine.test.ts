import { describe, expect, it } from 'vitest';
import { evaluateOutfit } from './engine.js';
import type { WardrobeItem } from './types.js';

const whiteTee: WardrobeItem = {
  id: 'top-white-tee',
  name: 'Áo phông trắng trơn',
  category: 'top',
  dominantHex: '#FFFFFF',
  hsv: { h: 0, s: 0, v: 98 },
  isNeutral: true,
  fit: 'fitted',
  formality: 2,
  pattern: 'solid',
  warmth: 1,
};

const blueJeans: WardrobeItem = {
  id: 'bottom-blue-jeans',
  name: 'Quần jean xanh ống suông',
  category: 'bottom',
  dominantHex: '#3B5998',
  hsv: { h: 221, s: 45, v: 60 },
  isNeutral: true,
  fit: 'oversized',
  formality: 2,
  pattern: 'solid',
  warmth: 2,
};

const neonRedTop: WardrobeItem = {
  id: 'top-neon-red',
  name: 'Áo đỏ chót',
  category: 'top',
  dominantHex: '#FF1100',
  hsv: { h: 4, s: 95, v: 95 },
  isNeutral: false,
  fit: 'regular',
  formality: 2,
  pattern: 'solid',
  warmth: 1,
};

const neonGreenPants: WardrobeItem = {
  id: 'bottom-neon-green',
  name: 'Quần xanh lá gắt',
  category: 'bottom',
  dominantHex: '#00DD22',
  hsv: { h: 129, s: 92, v: 85 },
  isNeutral: false,
  fit: 'regular',
  formality: 2,
  pattern: 'solid',
  warmth: 2,
};

describe('outfit-rule-engine (0đ)', () => {
  it('chặn tuyệt đối bộ áo đỏ chót + quần xanh lá gắt (Hard Veto)', () => {
    const res = evaluateOutfit([neonRedTop, neonGreenPants]);
    expect(res.vetoed).toBe(true);
    expect(res.score).toBe(0);
    expect(res.formattedScore).toBe('0,00');
  });

  it('chấm điểm cao (>= 90) với 2 chữ số thập phân cho combo áo phông trắng + quần jean ống suông', () => {
    const res = evaluateOutfit([whiteTee, blueJeans], {
      weather: { city: 'Hà Nội', temperatureC: 24, rainProbability: 10, fetchedAt: '' },
    });
    expect(res.vetoed).toBe(false);
    expect(res.score).toBeGreaterThanOrEqual(90);
    expect(res.formattedScore).toMatch(/^\d{2},\d{2}$/);
  });
});

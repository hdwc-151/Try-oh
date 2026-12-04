import type { Garment, GarmentCategory } from '@/types/api';
import type { WeatherNow } from '@/services/weather';

/** Bộ sinh số ngẫu nhiên có hạt giống: cùng ngày, cùng thành phố thì gợi ý giữ nguyên. */
export function seededRandom(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T,>(items: T[], random: () => number): T | undefined => items[Math.floor(random() * items.length)];

export type PickedOutfit = { ids: string[]; reason: string | null };

/** Mức nhiệt theo cảm giác (feels-like), xét cả lúc nóng nhất và lạnh nhất trong 12 giờ tới. */
export type TemperatureBand = 'hot' | 'warm' | 'mild' | 'cool' | 'cold';

export function temperatureBand(weather: Pick<WeatherNow, 'feelsMax' | 'feelsMin'>): TemperatureBand {
  if (weather.feelsMax >= 32) return 'hot';
  if (weather.feelsMax >= 26) return 'warm';
  if (weather.feelsMax < 18) return 'cold';
  // Người Việt thấy dưới ~22°C là đã se lạnh (sáng sớm, tối muộn, Đà Lạt).
  if (weather.feelsMin < 22) return 'cool';
  return 'mild';
}

/** Bỏ dấu để so khớp tên món đồ ("Áo len cổ lọ" → "ao len co lo"). */
const plain = (text: string) => ` ${text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
const has = (name: string, words: string[]) => words.some((word) => name.includes(` ${word} `));

/**
 * Tủ đồ chỉ có loại và tên món đồ (AI đặt tên kiểu "Áo thun trắng", "Quần short jean"),
 * nên độ dày/mỏng được đoán từ tên. Tên chung chung ("Áo trong", "Quần") thì không đoán.
 */
export type GarmentTraits = { light: boolean; warm: boolean; heavy: boolean; rain: boolean; open: boolean; sun: boolean; coldAccessory: boolean; umbrella: boolean; delicate: boolean };

export function garmentTraits(garment: Pick<Garment, 'name' | 'category'>): GarmentTraits {
  const name = plain(garment.name);
  const traits: GarmentTraits = { light: false, warm: false, heavy: false, rain: false, open: false, sun: false, coldAccessory: false, umbrella: false, delicate: false };
  switch (garment.category) {
    case 'tops':
      traits.light = has(name, ['thun', 'phong', 'ba lo', 'sat nach', 'hai day', '2 day', 'tank', 'croptop', 'crop', 'tay ngan', 'ngan tay', 'coc tay', 'tay coc', 'polo', 'tee', 't shirt', 'tshirt', 'linen', 'lanh']);
      traits.warm = has(name, ['len', 'ni', 'hoodie', 'sweater', 'sweatshirt', 'cardigan', 'giu nhiet', 'co lo', 'turtleneck', 'flannel', 'tay dai', 'dai tay', 'long sleeve']);
      break;
    case 'bottoms':
      traits.light = has(name, ['short', 'shorts', 'dui', 'quan ngan', 'vay ngan', 'mini', 'lung', 'ngan']);
      traits.warm = !traits.light && has(name, ['jean', 'jeans', 'dai', 'kaki', 'khaki', 'tay', 'au', 'jogger', 'ni', 'len', 'nhung', 'legging', 'cargo']);
      break;
    case 'outerwear':
      traits.rain = has(name, ['gio', 'du', 'chong nuoc', 'chong tham', 'ao mua', 'windbreaker', 'raincoat']);
      traits.heavy = !has(name, ['mong', 'nhe']) && has(name, ['phao', 'da', 'mang to', 'trench', 'long', 'parka', 'puffer', 'coat']);
      traits.warm = traits.heavy || (!has(name, ['mong', 'nhe']) && has(name, ['len', 'ni', 'hoodie', 'bomber', 'nhung']));
      traits.light = !traits.warm && (traits.rain || has(name, ['chong nang', 'mong', 'cardigan', 'so mi', 'nhe', 'blazer', 'jean', 'kimono']));
      break;
    case 'shoes':
      traits.open = has(name, ['sandal', 'sandals', 'dep', 'tong', 'guoc', 'quai hau', 'slide', 'slides', 'crocs']);
      traits.warm = has(name, ['boot', 'boots', 'bot', 'chelsea']);
      traits.delicate = has(name, ['da lon', 'suede', 'canvas', 'vai', 'nhung']);
      break;
    case 'accessories': {
      // Cùng quy tắc với attribute-inferrer của bộ máy dùng chung:
      // - Ô/dù phải là danh từ chính ("O gap gon", "Cay du"): "vai du" (nylon), "ke o" (hoạ tiết), "du lich" không phải ô.
      // - "xanh non" là màu, không phải nón; "bucket" của túi ("Tui bucket") không phải mũ; chỉ "kinh" (kính cận) không che nắng.
      // - Đồ chống nắng (găng tay, khăn chống nắng/UV) dùng khi nắng, không phải đồ giữ ấm.
      const head = name.trim().split(' ').find((word) => !['cay', 'chiec', 'cai'].includes(word));
      const text = name.split(' xanh non ').join(' ');
      const bag = has(text, ['tui', 'balo', 'ba lo', 'bag', 'backpack', 'tote', 'clutch']);
      const sunProtection = has(text, ['chong nang', 'che nang', 'chong uv']);
      traits.sun = sunProtection || has(text, ['mu', 'non', 'hat', 'cap', 'kinh ram', 'kinh mat', 'sunglasses']) || (!bag && has(text, ['bucket']));
      traits.coldAccessory = !sunProtection && has(text, ['khan', 'gang tay', 'mu len', 'beanie', 'scarf']) && !has(text, ['lua', 'silk', 'bandana']);
      traits.umbrella = head === 'o' || head === 'du' || has(text, ['umbrella']);
      if (traits.coldAccessory) traits.sun = false;
      break;
    }
  }
  return traits;
}

export type Conditions = { band: TemperatureBand; rainy: boolean };
const BAND_INDEX: Record<TemperatureBand, number> = { hot: 2, warm: 1, mild: 0, cool: -1, cold: -2 };

/** Điểm phù hợp thời tiết: dương là hợp, âm là nên tránh, 0 là không rõ/trung tính. */
export function weatherScore(garment: Pick<Garment, 'name' | 'category'>, { band, rainy }: Conditions): number {
  const t = garmentTraits(garment);
  const heat = BAND_INDEX[band];
  switch (garment.category) {
    case 'tops':
    case 'onepiece':
      // Đồ một mảnh chấm như áo (độ dày/độ thoáng); bộ máy gợi ý mới dùng thuộc tính AI riêng.
      // Trời se lạnh đã có áo khoác bên ngoài nên áo trong không cần dày; chỉ rét mới ưu tiên áo len/nỉ.
      return (t.light ? heat : 0) + (t.warm ? { hot: -3, warm: -2, mild: -1, cool: 0, cold: 2 }[band] : 0);
    case 'bottoms':
      return (t.light ? heat + (heat < 0 ? heat : 0) : 0) + (t.warm && heat < 0 ? -heat : 0) + (t.warm && heat === 2 ? -1 : 0);
    case 'outerwear':
      return (t.warm ? (band === 'cold' ? (t.heavy ? 3 : 2) : band === 'cool' ? (t.heavy ? 0 : 1) : -2) : 0)
        + (t.light ? (band === 'cool' ? 2 : band === 'mild' ? 1 : 0) : 0)
        + (t.rain && rainy ? 2 : 0);
    case 'shoes':
      return (t.open ? (heat > 0 ? 1 : heat < 0 ? heat - 1 : 0) + (rainy ? 1 : 0) : 0)
        + (t.warm ? -heat : 0)
        + (t.delicate && rainy ? -2 : 0);
    case 'accessories':
      return (t.sun ? (heat > 0 && !rainy ? 2 : -1) : 0) + (t.coldAccessory ? (heat < 0 ? 2 : -2) : 0) + (t.umbrella ? (rainy ? 3 : -1) : 0);
  }
}

/** Chọn ngẫu nhiên trong nhóm điểm cao nhất, để vẫn đổi bộ được mà không chọn món trái thời tiết. */
const pickBest = (items: Garment[], score: (item: Garment) => number, random: () => number) => {
  if (!items.length) return undefined;
  const scored = items.map((item) => ({ item, score: score(item) }));
  const best = Math.max(...scored.map((entry) => entry.score));
  return pick(scored.filter((entry) => entry.score === best).map((entry) => entry.item), random);
};

/**
 * Ghép một bộ từ tủ đồ: luôn cố có áo + quần/váy + giày; áo khoác và phụ kiện tuỳ thời tiết.
 * Có thời tiết thì ưu tiên món hợp nhiệt độ/mưa (đoán từ tên); lời giải thích chỉ nhắc món thật sự đã chọn.
 */
export function pickOutfit(garments: Garment[], options: { random: () => number; maxItems: number; weather?: WeatherNow | null }): PickedOutfit {
  const byCategory = (category: GarmentCategory) => garments.filter((item) => item.category === category);
  const { random, weather } = options;
  const conditions: Conditions | null = weather ? { band: temperatureBand(weather), rainy: weather.rainChance >= 50 || weather.raining } : null;
  const score = (item: Garment) => conditions ? weatherScore(item, conditions) : 0;
  const choose = (category: GarmentCategory) => pickBest(byCategory(category), score, random);
  const band = conditions?.band;
  const rainy = conditions?.rainy ?? false;
  const wantOuterwear = conditions ? band === 'cool' || band === 'cold' || (rainy && band !== 'hot' && band !== 'warm') : random() < 0.35;

  const chosen: Garment[] = [];
  const add = (item: Garment | undefined) => { if (item && chosen.length < options.maxItems && !chosen.includes(item)) chosen.push(item); };
  add(choose('tops'));
  add(choose('bottoms'));
  const outer = wantOuterwear ? choose('outerwear') : undefined;
  add(outer);
  add(choose('shoes'));
  const accessory = choose('accessories');
  // Phụ kiện hợp thời tiết (mũ khi nắng, khăn khi lạnh, ô khi mưa) thì luôn thêm; còn lại thêm ngẫu nhiên.
  if (accessory && (score(accessory) > 0 || (score(accessory) === 0 && random() < 0.35))) add(accessory);
  // Tủ đồ lệch loại (ví dụ toàn áo): vẫn trả ít nhất 2 món để có gì mà thử.
  if (chosen.length < 2) {
    // Ưu tiên món thuộc loại (category) chưa có trong chosen để không trùng loại
    const diffCategoryItems = garments.filter((item) => !chosen.some((c) => c.category === item.category));
    for (const item of [...diffCategoryItems].sort((a, b) => score(b) - score(a) || random() - 0.5)) {
      add(item);
      if (chosen.length >= 2) break;
    }
    // Nếu vẫn chưa đủ (tủ đồ chỉ có 1 loại duy nhất), thêm món cùng loại
    if (chosen.length < 2) {
      for (const item of [...garments].sort((a, b) => score(b) - score(a) || random() - 0.5)) {
        add(item);
        if (chosen.length >= 2) break;
      }
    }
  }

  return { ids: chosen.map((item) => item.id), reason: weather && conditions ? explain(weather, conditions, chosen, outer && chosen.includes(outer) ? outer : undefined, wantOuterwear) : null };
}

export function explain(weather: WeatherNow, { band, rainy }: Conditions, chosen: Garment[], outer: Garment | undefined, wantOuterwear: boolean): string {
  const max = Math.round(weather.feelsMax);
  const min = Math.round(weather.feelsMin);
  const matched = (pred: (t: GarmentTraits) => boolean) => chosen.filter((item) => item.category !== 'outerwear' && pred(garmentTraits(item))).map((item) => item.name);
  const list = (names: string[]) => names.slice(0, 2).join(', ');
  const parts: string[] = [];
  if (band === 'hot' || band === 'warm') {
    const light = matched((t) => t.light || t.open);
    parts.push(`Nóng nhất cảm giác ${max}°C`
      + (light.length ? ` — ${list(light)} cho thoáng.` : ' — nên mặc đồ mỏng, thoáng.'));
  } else if (band === 'cold' || band === 'cool') {
    parts.push(band === 'cold' ? `Lạnh, cảm giác ${min}–${max}°C` : `Sáng/tối xuống ${min}°C`);
    if (outer) parts[0] += ` — khoác ${outer.name}.`;
    else if (wantOuterwear) parts[0] += ' — nhớ mang áo khoác (tủ đồ chưa có).';
    else parts[0] += '.';
    const warm = matched((t) => t.warm || t.coldAccessory);
    if (warm.length) parts.push(`${list(warm)} giữ ấm.`);
  } else {
    parts.push(`Dễ chịu, ${min}–${max}°C` + (outer ? ` — mang ${outer.name} phòng khi trở gió.` : ' — mặc gì cũng hợp.'));
  }
  if (rainy) {
    const umbrella = chosen.find((item) => item.category === 'accessories' && garmentTraits(item).umbrella);
    const rainCoat = outer && garmentTraits(outer).rain;
    parts.push(`Có thể mưa (${weather.rainChance}%)` + (umbrella ? ` — mang ${umbrella.name}.` : rainCoat ? '.' : ' — mang theo áo mưa hoặc ô.'));
  }
  const unknown = chosen.filter((item) => item.category !== 'accessories' && weatherScore(item, { band, rainy }) === 0 && !Object.values(garmentTraits(item)).some(Boolean));
  if (unknown.length && unknown.length === chosen.filter((item) => item.category !== 'accessories').length && band !== 'mild') {
    parts.push('Tên món đồ chưa cho biết dày hay mỏng; đặt tên rõ hơn (vd. "Áo thun", "Áo len") để gợi ý chuẩn hơn.');
  }
  return parts.join(' ');
}

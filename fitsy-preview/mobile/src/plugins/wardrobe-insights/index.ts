const day = 86_400_000;

type Garment = { id: string; category: string; createdAt: string };
type Outfit = { createdAt: string; garmentIds: readonly string[] };
type Color = { id: string; name: string | null; hex: string | null };

/** Summarize already-loaded rows. The caller owns pagination, account scope and the clock. */
export function summarizeWardrobe<T extends Garment, C extends string>(input: {
  garments: readonly T[];
  outfits: readonly Outfit[];
  colors: readonly Color[];
  categories: readonly C[];
  now: number;
}) {
  const { garments, outfits, colors, categories, now } = input;
  const owned = new Set<string>();
  const categoryCounts = new Map<string, number>();
  for (const item of garments) {
    owned.add(item.id);
    categoryCounts.set(item.category, (categoryCounts.get(item.category) ?? 0) + 1);
  }

  const uses = new Map<string, number>();
  const recentlyWorn = new Set<string>();
  for (const outfit of outfits) {
    const recent = Date.parse(outfit.createdAt) >= now - 30 * day;
    for (const id of outfit.garmentIds) {
      uses.set(id, (uses.get(id) ?? 0) + 1);
      if (recent) recentlyWorn.add(id);
    }
  }

  const groups = new Map<string, { name: string; hex: string; count: number }>();
  for (const { id, name, hex } of colors) {
    if (!owned.has(id) || !name || !hex) continue;
    const group = groups.get(name);
    if (group) group.count += 1;
    else groups.set(name, { name, hex, count: 1 });
  }

  return {
    total: garments.length,
    outfitTotal: outfits.length,
    byCategory: categories.map(category => ({ category, count: categoryCounts.get(category) ?? 0 })),
    favorites: garments.map(item => ({ item, count: uses.get(item.id) ?? 0 }))
      .filter(entry => entry.count > 0).sort((a, b) => b.count - a.count).slice(0, 3),
    dormant: garments.filter(item => !recentlyWorn.has(item.id) && now - Date.parse(item.createdAt) > 7 * day).slice(0, 8),
    colorGroups: [...groups.values()].sort((a, b) => b.count - a.count),
  };
}

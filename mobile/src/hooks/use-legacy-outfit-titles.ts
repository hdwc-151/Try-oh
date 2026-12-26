import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { apiRequest } from '@/services/api-client';
import { readOutfitTitles, removeOutfitTitle } from '@/services/device-store';
import type { SavedOutfit } from '@/types/api';

export function useLegacyOutfitTitles(userId: string | undefined, outfits: readonly SavedOutfit[]) {
  const cache = useQueryClient();
  const ids = outfits.filter(outfit => outfit.title === undefined).map(outfit => outfit.id).join(',');
  const { data: localTitles, dataUpdatedAt } = useQuery({
    queryKey: ['legacy-outfit-titles', userId, ids],
    queryFn: () => readOutfitTitles(ids.split(',')),
    enabled: Boolean(userId && ids),
  });

  useEffect(() => {
    if (!userId || !ids || !localTitles) return;
    const controller = new AbortController();
    void (async () => {
      let refresh = false;
      for (const id of ids.split(',')) {
        const title = localTitles[id]?.trim();
        if (controller.signal.aborted) return;
        if (!title) continue;
        try {
          await apiRequest('/api/generations/outfits/' + encodeURIComponent(id) + '/title', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title, onlyIfUnset: true }),
            signal: controller.signal,
          });
          await removeOutfitTitle(id);
          refresh = true;
        } catch {
          // Để tên cũ trên máy và thử lại khi làm mới danh sách.
        }
      }
      if (refresh && !controller.signal.aborted) {
        void cache.invalidateQueries({ queryKey: ['saved-outfits', 'catalog', userId] });
        void cache.invalidateQueries({ queryKey: ['saved-outfits', 'search', userId] });
      }
    })();
    return () => controller.abort();
  }, [userId, ids, localTitles, dataUpdatedAt, cache]);

  return localTitles;
}

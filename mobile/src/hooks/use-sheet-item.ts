import { useState } from 'react';
import type { HostInstance } from 'react-native';

import { measureRect, type Rect } from '@/utils/measure-rect';

/**
 * Trạng thái cho tấm trượt hiển thị một mục: `hide()` cho tấm trượt chạy hiệu ứng đóng
 * trong khi vẫn giữ nội dung, `clear()` (gọi từ `onClosed`) mới bỏ mục đi.
 * Truyền khung ảnh của thẻ vào `show` thì `origin` cho biết ảnh phóng ra từ đâu (xem SheetHero).
 */
export function useSheetItem<T>() {
  const [item, setItem] = useState<T | null>(null);
  const [open, setOpen] = useState(false);
  const [origin, setOrigin] = useState<Rect | null>(null);
  return {
    item,
    origin,
    visible: open && item !== null,
    show: (next: T, from?: HostInstance | null) => {
      if (!from) { setOrigin(null); setItem(next); setOpen(true); return; }
      void measureRect(from).then((rect) => { setOrigin(rect); setItem(next); setOpen(true); });
    },
    /** Đóng mà không thu ảnh về thẻ, dùng khi rời sang màn khác. */
    leave: () => { setOrigin(null); setOpen(false); },
    hide: () => setOpen(false),
    clear: () => { setOpen(false); setItem(null); setOrigin(null); },
  };
}

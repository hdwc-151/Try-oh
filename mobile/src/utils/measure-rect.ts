import type { HostInstance } from 'react-native';

export type Rect = { x: number; y: number; width: number; height: number };

/** Vị trí của một View trong cửa sổ; null khi chưa gắn hoặc chưa có kích thước. */
export function measureRect(node: HostInstance | null | undefined): Promise<Rect | null> {
  return new Promise((resolve) => {
    if (!node) { resolve(null); return; }
    node.measureInWindow((x, y, width, height) => resolve(width > 0 && height > 0 ? { x, y, width, height } : null));
  });
}

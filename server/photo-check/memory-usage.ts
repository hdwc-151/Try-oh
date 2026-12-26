import { readFile } from 'node:fs/promises'

type ReadText = (path: string) => Promise<string>

const readText: ReadText = (path) => readFile(path, 'utf8')

/**
 * RAM đang dùng (MB) theo cách máy chủ tính giới hạn: mức dùng của container trừ phần đệm tệp có thể thu hồi.
 * RSS của tiến trình có thể cao hơn hẳn trong container, nên chỉ dùng khi không đọc được cgroup (máy cá nhân).
 */
export async function usedMemoryMb(read: ReadText = readText): Promise<number> {
  for (const [usagePath, statPath, key] of [
    ['/sys/fs/cgroup/memory.current', '/sys/fs/cgroup/memory.stat', 'inactive_file'],
    ['/sys/fs/cgroup/memory/memory.usage_in_bytes', '/sys/fs/cgroup/memory/memory.stat', 'total_inactive_file'],
  ] as const) {
    try {
      const [usage, stat] = await Promise.all([read(usagePath), read(statPath)])
      const cache = Number(stat.match(new RegExp(`^${key} (\\d+)$`, 'm'))?.[1] ?? 0)
      const used = Number(usage.trim()) - cache
      if (used > 0) return Math.round(used / 1048576)
    } catch {
      // Không có cgroup kiểu này: thử kiểu sau.
    }
  }
  return Math.round(process.memoryUsage.rss() / 1048576)
}

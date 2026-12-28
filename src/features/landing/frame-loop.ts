import { useEffect, useRef } from 'react'

/** Việc của một khung hình: phần thân chỉ đo kích thước, hàm trả về mới ghi, để trình duyệt không phải tính lại bố cục nhiều lần. */
export type FrameTask = (dt: number, time: number) => (() => void) | void

const tasks = new Set<FrameTask>()
let request = 0
let last = 0

export function runFrame(dt: number, time: number) {
  const writes = [...tasks].map(task => task(dt, time))
  for (const write of writes) write?.()
}

function tick(now: number) {
  request = requestAnimationFrame(tick)
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  runFrame(dt, now / 1000)
}

function addTask(task: FrameTask) {
  tasks.add(task)
  if (tasks.size === 1) {
    last = performance.now()
    request = requestAnimationFrame(tick)
  }
  return () => {
    tasks.delete(task)
    if (!tasks.size) cancelAnimationFrame(request)
  }
}

/** Chạy `task` mỗi khung hình trong một vòng lặp chung cho cả trang. */
export function useFrame(task: FrameTask, enabled: boolean) {
  const latest = useRef(task)
  useEffect(() => { latest.current = task })
  useEffect(() => (enabled ? addTask((dt, time) => latest.current(dt, time)) : undefined), [enabled])
}

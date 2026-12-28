/** Ảnh landing đi qua Vite để có tên kèm mã băm: máy chủ cho trình duyệt giữ vĩnh viễn, lần sau vào không tải lại. */
const files = import.meta.glob<string>('./images/*.webp', { eager: true, query: '?url', import: 'default' })

export function landingImage(id: string) {
  const url = files[`./images/${id}.webp`]
  if (!url) throw new Error(`Thiếu ảnh landing: ${id}`)
  return url
}

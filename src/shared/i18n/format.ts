/**
 * Dịch theo câu gốc tiếng Việt bằng một từ điển cho trước (null = giữ tiếng Việt).
 * `{0}`, `{1}`… được thay bằng tham số. Web dùng trực tiếp để từ điển tiếng Anh tải riêng (P7);
 * `translate.ts` (mobile, test) bọc lại với từ điển nạp sẵn.
 */
export function translateWith(dictionary: Record<string, string> | null, source: string, args: readonly unknown[]): string {
  const text = dictionary ? (dictionary[source] ?? source) : source
  if (args.length === 0) return text
  return text.replace(/\{(\d+)\}/g, (match, index: string) => {
    const position = Number(index)
    return position < args.length ? String(args[position]) : match
  })
}

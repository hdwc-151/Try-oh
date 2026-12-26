export const PRINT_FONT = '"Archivo Variable"'

const SPEC = `800 100px ${PRINT_FONT}`

/** Truyền chính dòng chữ sẽ in để trình duyệt tải cả phần dấu tiếng Việt của font. */
export const printFontReady = (print: string) => document.fonts?.check(SPEC, print) ?? true

/** Chờ font để chữ trên rèm lên đúng ngay từ đầu; mạng chậm thì chỉ chờ tối đa 1,5 giây. */
export const loadPrintFont = (print: string) => Promise.race([
  document.fonts?.load(SPEC, print).catch(() => undefined),
  new Promise(resolve => window.setTimeout(resolve, 1500)),
])

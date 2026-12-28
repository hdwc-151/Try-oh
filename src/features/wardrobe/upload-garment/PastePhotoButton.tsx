import { ClipboardPaste, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { intakeCopy } from '../../../shared/wardrobe/intake-copy'
import { wardrobePhotoTypes } from '../../../shared/wardrobe/photo-intake'
import { readWebWardrobeLanguage } from '../../../shared/wardrobe/ui-language'

/** Nút "Dán ảnh" cho màn hẹp: điện thoại không có Ctrl+V (màn rộng dán bằng phím tắt). Chỉ lấy 1 ảnh. */
export function PastePhotoButton({ disabled, onFile, onError }: { disabled: boolean; onFile: (file: File) => void; onError: (message: string) => void }) {
  const [isPasting, setIsPasting] = useState(false)
  const copy = intakeCopy[readWebWardrobeLanguage()]

  const paste = async () => {
    setIsPasting(true)
    try {
      if (!navigator.clipboard?.read) throw new Error('clipboard')
      for (const item of await navigator.clipboard.read()) {
        const type = wardrobePhotoTypes.find((value) => item.types.includes(value))
        if (!type) continue
        const blob = await item.getType(type)
        onFile(new File([blob], 'image.' + (type === 'image/jpeg' ? 'jpg' : type.slice(6)), { type }))
        return
      }
      onError(copy.emptyClipboard)
    } catch {
      onError(copy.pasteFallback)
    } finally {
      setIsPasting(false)
    }
  }

  return (
    <button
      type="button"
      onClick={() => void paste()}
      disabled={disabled || isPasting}
      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-4 text-sm font-semibold text-ink transition hover:bg-black/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 disabled:opacity-40 lg:hidden dark:border-white/15 dark:bg-white/[0.06]"
    >
      {isPasting ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : <ClipboardPaste size={15} aria-hidden="true" />}
      {copy.paste}
    </button>
  )
}

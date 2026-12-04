import { useEffect, useId, useRef, useState } from 'react'
import { intakeCopy } from '../../../shared/wardrobe/intake-copy'
import { wardrobePhotoTypes } from '../../../shared/wardrobe/photo-intake'
import type { WardrobeLanguage } from '../../../shared/wardrobe/ui-language'

function pastedImages(data: DataTransfer | null) {
  if (!data) return []
  const files = Array.from(data.files ?? [])
  if (files.length) return files
  return Array.from(data.items ?? []).flatMap(item => {
    if (item.kind !== 'file' || !item.type.startsWith('image/')) return []
    const file = item.getAsFile()
    return file ? [file] : []
  })
}

export function MultiPhotoPicker({ disabled, pending, current, notice, language, restore, onFiles, onSkip, onClear }: {
  disabled: boolean
  pending: readonly File[]
  current: boolean
  notice: string
  language: WardrobeLanguage
  restore: boolean
  onFiles: (files: File[]) => void
  onSkip: () => void
  onClear: () => void
}) {
  const copy = intakeCopy[language]
  const input = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLElement>(null)
  const hint = useId()
  const [over, setOver] = useState(false)
  const [pasting, setPasting] = useState(false)
  const [pasteNotice, setPasteNotice] = useState('')
  const activeFiles = useRef<typeof onFiles | null>(onFiles)
  useEffect(() => {
    activeFiles.current = disabled ? null : onFiles
    return () => { activeFiles.current = null }
  }, [disabled, onFiles])

  const pastePhoto = async () => {
    setPasting(true)
    setPasteNotice('')
    try {
      if (!navigator.clipboard?.read) throw new Error()
      const clipboard = await navigator.clipboard.read()
      const images: File[] = []
      for (const item of clipboard) {
        const type = wardrobePhotoTypes.find(value => item.types.includes(value))
        if (!type) continue
        const blob = await item.getType(type)
        images.push(new File([blob], 'image.' + (type === 'image/jpeg' ? 'jpg' : type.slice(6)), { type }))
      }
      if (images.length) activeFiles.current?.(images)
      else setPasteNotice(copy.emptyClipboard)
    } catch { setPasteNotice(copy.pasteFallback) }
    finally { setPasting(false) }
  }

  const unavailable = disabled || pasting
  useEffect(() => {
    const dialog = area.current?.closest('[role="dialog"]')
    if (!dialog || unavailable) return
    const pasteInsideDialog = (event: Event) => {
      if (event.defaultPrevented) return
      if (event.target instanceof Node && area.current?.contains(event.target)) return
      const files = pastedImages((event as ClipboardEvent).clipboardData)
      if (!files.length) return
      event.preventDefault()
      setPasteNotice('')
      activeFiles.current?.(files)
    }
    dialog.addEventListener('paste', pasteInsideDialog)
    return () => dialog.removeEventListener('paste', pasteInsideDialog)
  }, [unavailable])

  return (
    <section ref={area} lang={language} aria-label={copy.group}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        event.dataTransfer.dropEffect = unavailable ? 'none' : 'copy'
        if (!unavailable) setOver(true)
      }}
      onDragLeave={event => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOver(false)
      }}
      onDrop={event => {
        if (!event.dataTransfer.files.length) return
        event.preventDefault()
        setOver(false)
        if (!unavailable) { setPasteNotice(''); onFiles(Array.from(event.dataTransfer.files)) }
      }}
      onPaste={event => {
        if (unavailable) return
        const images = pastedImages(event.clipboardData)
        if (!images.length) return
        event.preventDefault()
        setPasteNotice('')
        onFiles(images)
      }}
      className={'shrink-0 space-y-2 rounded-2xl border border-dashed bg-panel px-3 py-2.5 text-xs ' +
        (over && !unavailable ? 'border-sage-700' : 'border-current/20')}>
      <input type="file" ref={input} aria-label={copy.files} hidden multiple
        accept={wardrobePhotoTypes.join(',')} disabled={unavailable}
        onChange={event => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          if (!unavailable && files.length) { setPasteNotice(''); onFiles(files) }
        }} />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={unavailable} aria-describedby={hint} onClick={() => input.current?.click()}
          className="min-h-11 rounded-lg border border-current/20 px-3 font-semibold text-ink focus-visible:ring-2 focus-visible:ring-sage-600 disabled:opacity-50">
          {copy.choose}
        </button>
        <button type="button" disabled={unavailable} onClick={() => void pastePhoto()}
          className="min-h-11 rounded-lg px-3 font-semibold text-ink focus-visible:ring-2 focus-visible:ring-sage-600 disabled:opacity-50">
          {copy.paste}
        </button>
      </div>
      <p id={hint} className="leading-relaxed text-ink/75">{copy.webHint}</p>
      {current && <p className="leading-relaxed text-ink/75">{restore ? copy.deviceHint : copy.sessionHint}</p>}
      {(notice || pasteNotice) && <p role="status" className="leading-relaxed text-ink">{pasteNotice || notice}</p>}
      {current && <div className="flex flex-wrap items-center gap-x-2 border-t border-current/15 pt-2">
        {pending.length > 0 && <p className="w-full break-words text-ink/75">{copy.pending(pending.length, pending[0].name)}</p>}
        {pending.length > 0 && <button type="button" disabled={unavailable} onClick={onSkip}
          className="min-h-11 rounded-lg px-2 font-semibold text-ink underline focus-visible:ring-2 focus-visible:ring-sage-600 disabled:opacity-50">
          {copy.skip}
        </button>}
        <button type="button" disabled={unavailable} onClick={onClear}
          className="min-h-11 rounded-lg px-2 font-semibold text-ink underline focus-visible:ring-2 focus-visible:ring-sage-600 disabled:opacity-50">
          {copy.discard}
        </button>
      </div>}
    </section>
  )
}

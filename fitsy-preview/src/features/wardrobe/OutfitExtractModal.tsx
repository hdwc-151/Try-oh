import { ImagePlus, Loader2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { garmentApi, GarmentRequestError } from '../../services/garment-api'
import { thumbnailProps } from '../../services/image-url'
import { useObjectUrl } from '../../shared/hooks/useObjectUrl'
import { extractPhotoCopy, intakeCopy, wardrobeBatchCopy } from '../../shared/wardrobe/intake-copy'
import { collectWardrobePhotos, wardrobePhotoBatchLimit, wardrobePhotoMaxBytes } from '../../shared/wardrobe/photo-intake'
import { useWebLanguage } from '../../shared/wardrobe/use-web-language'
import { useFittingRoomStore } from '../../store/useFittingRoomStore'
import type { Garment } from '../../types/fitting-room'
import { MultiPhotoPicker } from './upload-garment/MultiPhotoPicker'
import { readPhotoDraft, writePhotoDraft } from './upload-garment/photo-drafts'
import { wardrobeFile } from './upload-garment/wardrobe-file'

type PhotoResult = { id: number; name: string; garments: Garment[]; notice: string }

export function OutfitExtractModal({ onClose, remainingSlots, userId }: {
  onClose: () => void
  remainingSlots: number
  userId?: string
}) {
  const { language } = useWebLanguage()
  const copy = wardrobeBatchCopy[language]
  const photo = intakeCopy[language]
  const addGarment = useFittingRoomStore(state => state.addGarment)
  const [files, setFiles] = useState<File[]>([])
  const [results, setResults] = useState<PhotoResult[]>([])
  const [notice, setNotice] = useState('')
  const [progress, setProgress] = useState('')
  const [full, setFull] = useState(false)
  const [storageFailed, setStorageFailed] = useState(false)
  const busy = useRef(false)
  const importKeys = useRef(new WeakMap<File, string>())
  const lastWrite = useRef(Promise.resolve())
  const counter = useRef(0)
  const dialog = useRef<HTMLElement>(null)
  const draftKey = userId && typeof indexedDB !== 'undefined' ? JSON.stringify([userId, 'outfit']) : null
  const [ready, setReady] = useState(!draftKey)
  const previewUrl = useObjectUrl(files[0] ?? null)

  useEffect(() => {
    dialog.current?.focus()
  }, [])

  useEffect(() => {
    if (!draftKey) return
    let active = true
    void readPhotoDraft(draftKey).then(draft => {
      if (!active || !draft) return
      const drafts = [...(draft.front ? [draft.front] : []), ...draft.pending]
      drafts.forEach((file, index) => {
        const key = draft.importKeys?.[index]
        if (key && /^[a-zA-Z0-9_-]{8,122}$/.test(key)) importKeys.current.set(file, key)
      })
      setFiles(drafts)
    }).catch(() => { if (active) setStorageFailed(true) })
      .finally(() => { if (active) setReady(true) })
    return () => { active = false }
  }, [draftKey])

  function updateFiles(next: File[]) {
    setFiles(next)
    if (draftKey) {
      const [front, ...pending] = next
      const draft = { front: front ?? null, back: null, pending, importKeys: next.map(importKey) }
      lastWrite.current = lastWrite.current.then(() => writePhotoDraft(draftKey, draft))
        .catch(() => setStorageFailed(true))
    }
  }

  function importKey(file: File) {
    const existing = importKeys.current.get(file)
    if (existing) return existing
    const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
    importKeys.current.set(file, key)
    return key
  }

  function addFiles(picked: File[]) {
    const candidates = picked.map(wardrobeFile)
    const { accepted, rejected, overflow } = collectWardrobePhotos(candidates, files.length, file =>
      Boolean(file?.size && file.size <= wardrobePhotoMaxBytes))
    updateFiles([...files, ...accepted.filter((file): file is File => Boolean(file))])
    setNotice([rejected ? photo.rejected(rejected) : '', overflow ? photo.limit(wardrobePhotoBatchLimit) : ''].filter(Boolean).join(' '))
  }

  async function extract() {
    if (busy.current || !files.length || remainingSlots <= 0) return
    busy.current = true
    setFull(false)
    setNotice('')
    let available = remainingSlots
    let pending = [...files]
    try {
      updateFiles(pending)
      await lastWrite.current
      for (const [index, file] of files.entries()) {
        if (available <= 0) { setFull(true); break }
        setProgress(copy.working(index + 1, files.length))
        let result: PhotoResult
        try {
          const response = await garmentApi.aiExtract(file, 'auto', {
            output: 'crop', persist: true, language, expectedUserId: userId, importKey: importKey(file),
          })
          const garments = response.garments ?? []
          available -= garments.length
          if (garments.length) {
            garmentApi.clearCache()
            garments.forEach(addGarment)
            pending = pending.filter(item => item !== file)
            updateFiles(pending)
          }
          const failed = response.failed ?? []
          result = { id: ++counter.current, name: file.name, garments, notice: garments.length
            ? (failed.length ? copy.skipped(failed.length) : '')
            : copy.notDetected }
        } catch (error) {
          if (error instanceof GarmentRequestError && error.status === 409) { setNotice(copy.failed); break }
          if (!(error instanceof GarmentRequestError) || [401, 429, 502, 503, 504].includes(error.status)) {
            setNotice(error instanceof GarmentRequestError ? copy.failed : copy.uncertain)
            break
          }
          result = { id: ++counter.current, name: file.name, garments: [], notice: copy.failed }
        }
        setResults(current => [...current, result])
      }
    } finally {
      busy.current = false
      setProgress('')
    }
  }

  function close() {
    if (!busy.current) void lastWrite.current.then(onClose)
  }

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-6"
      onMouseDown={event => { if (event.target === event.currentTarget) close() }}>
      <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="outfit-extract-title" tabIndex={-1} lang={language}
        onKeyDown={event => { if (event.key === 'Escape') close() }}
        className="flex max-h-[100dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-panel text-ink shadow-xl sm:max-h-[92dvh] sm:rounded-3xl">
        <header className="flex items-start justify-between gap-3 border-b border-ink/10 px-5 py-4">
          <div>
            <h2 id="outfit-extract-title" className="font-display text-xl font-bold">{copy.title}</h2>
            <p className="mt-1 text-sm text-ink/75">{copy.hint}</p>
          </div>
          <button type="button" aria-label={copy.finish} disabled={Boolean(progress)} onClick={close}
            className="grid size-11 shrink-0 place-items-center rounded-full border border-ink/15"><X size={18} /></button>
        </header>
        <div className="space-y-4 overflow-y-auto p-5">
          <MultiPhotoPicker disabled={!ready || Boolean(progress)} current={Boolean(files.length)} pending={files.slice(1)}
            notice={[notice, storageFailed ? photo.cacheFailed : ''].filter(Boolean).join(' ')} language={language} restore={Boolean(draftKey && !storageFailed)}
            onFiles={addFiles} onSkip={() => updateFiles(files.slice(1))} onClear={() => updateFiles([])} />
          {files.length > 0 && <div className="flex gap-3 rounded-xl border border-ink/15 p-3">
            {previewUrl && <img src={previewUrl} alt={copy.preview} className="size-20 rounded-lg object-cover" />}
            <div className="min-w-0 self-center text-sm">
              <p className="break-words font-semibold">{files[0].name}</p>
              <p className="text-ink/75">{photo.nativePending(files.length)}</p>
              {files.length === 1 && <button type="button" disabled={Boolean(progress)} className="min-h-11 underline"
                onClick={() => updateFiles([])}>{copy.remove}</button>}
            </div>
          </div>}
          {(full || progress) && <p role="status" className="text-sm">{progress || copy.full}</p>}
          {results.map(result => <section key={result.id} className="space-y-2 rounded-xl border border-ink/15 p-3">
            <h3 className="break-words text-sm font-semibold">{result.name} · {copy.added(result.garments.length)}</h3>
            {result.garments.length > 0 && <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {result.garments.map(garment => <li key={garment.id} className="min-w-0 rounded-lg bg-canvas p-2">
                <img {...thumbnailProps(garment.frontProcessedUrl || garment.frontOriginalUrl)}
                  alt={garment.name} className="aspect-square w-full rounded-md object-contain" />
                <p className="mt-1 break-words text-xs font-semibold">{garment.name}</p>
                <p className="text-xs text-ink/70">{extractPhotoCopy[language].categories[garment.category]}</p>
              </li>)}
            </ul>}
            {result.notice && <p className="text-sm text-ink/80">{result.notice}</p>}
          </section>)}
        </div>
        <footer className="flex flex-wrap justify-end gap-2 border-t border-ink/10 p-4">
          <button type="button" onClick={() => void extract()} disabled={!ready || !files.length || Boolean(progress) || remainingSlots <= 0}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-sage-800 px-5 text-sm font-semibold text-white disabled:opacity-50">
            {progress ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />}
            {results.length ? copy.retry : copy.extractAll}
          </button>
        </footer>
      </section>
    </div>, document.body,
  )
}

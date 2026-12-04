import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../services/api-client'
import { StarterOutfitPreview } from './StarterOutfitPreview'
import { STARTER_CLOSET_ITEMS as items } from './starterClosetData'
import type { Closet } from '../../../server/starter/closet'
import { StarterPhoto } from './StarterPhoto'
import { closetUiCopy } from '../../shared/wardrobe/closet-ui-copy'
import { starterPieceName } from '../../shared/wardrobe/mix-copy'
import { useWebLanguage } from '../../shared/wardrobe/use-web-language'

export function AccountStarterCloset() {
  const { language } = useWebLanguage()
  const copy = closetUiCopy[language]
  const [saved, setSaved] = useState<Closet | null>(null)
  const [draft, setDraft] = useState<string[] | null>(null)
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const readCloset = useCallback(async (signal?: AbortSignal) => {
    const res = await apiFetch('/api/starter-closet', { signal })
    if (!res.ok) throw new Error('Chưa tải được lựa chọn của tài khoản.')
    return await res.json() as Closet
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    if (draft !== null || saving) return
    const refresh = () => readCloset(controller.signal).then(latest => {
      if (!controller.signal.aborted) setSaved(current => !current || current.revision < latest.revision ? latest : current)
    }).catch(() => {
      if (!controller.signal.aborted) setNotice(copy.reloadError)
    })
    void refresh()
    window.addEventListener('focus', refresh)
    return () => { controller.abort(); window.removeEventListener('focus', refresh) }
  }, [readCloset, draft, saving, copy.reloadError])
  async function edit() {
    setSaving(true)
    try {
      const latest = await readCloset()
      setSaved(latest)
      setDraft(latest.itemIds)
      setNotice('')
    } catch { setNotice(copy.reloadError) } finally { setSaving(false) }
  }
  async function save() {
    if (!saved || !draft) return
    setSaving(true)
    try {
      const res = await apiFetch('/api/starter-closet', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: saved.revision, itemIds: draft }) })
      if (res.status === 409) {
        setDraft(null)
        setSaved(await readCloset())
        setNotice(copy.syncConflict)
      } else if (!res.ok) setNotice(copy.saveError)
      else { setSaved(await res.json()); setDraft(null); setNotice(copy.saved) }
    } catch { setNotice(copy.saveError) } finally { setSaving(false) }
  }
  const catalog = saved?.revision ? items.filter(i => saved.itemIds.includes(i.id)) : items
  const selected = items.filter(item => draft?.includes(item.id))
  const complete = selected.length >= 4 && selected.some(item => item.category === 'top') && selected.some(item => item.category === 'bottom')
  return <>
    <div lang={language} className="mx-4 mb-2">
      <p className="mb-1.5 text-xs text-ink/75">
        {saved?.revision ? copy.choices(saved.itemIds.length, items.length) : copy.available(items.length)}
      </p>
      <button type="button" className="rounded-full border px-3 py-1.5 text-sm font-semibold" onClick={edit} disabled={saving}>
        {saved?.revision ? copy.edit : copy.choose}
      </button>
      {draft && <fieldset className="mt-2 max-h-[40dvh] overflow-y-auto rounded-xl border p-3" disabled={saving}>
        <legend className="text-xs">{copy.needed}</legend>
        <div className="grid gap-1 sm:grid-cols-2">{items.map(i => <label key={i.id} className="flex items-center gap-2 py-1 text-xs">
          <input type="checkbox" checked={draft.includes(i.id)} onChange={e => setDraft(e.target.checked ? [...draft, i.id] : draft.filter(id => id !== i.id))} />
          <StarterPhoto item={i} className="h-11 w-10 shrink-0 rounded-md object-contain" />{starterPieceName(i, language)}
        </label>)}</div>
        <button type="button" disabled={!complete} className="mt-2 min-h-11 rounded-full border border-ink/25 px-3 py-1.5 text-sm text-ink disabled:opacity-45" onClick={save}>{copy.save}</button>
        <button type="button" className="ml-3 min-h-11 text-sm" onClick={() => setDraft(null)}>{copy.cancel}</button>
      </fieldset>}
      {notice && <p role="status" className="mt-1 text-xs">{notice}</p>}
    </div>
    <StarterOutfitPreview key={saved?.revision ?? 0} catalog={catalog} />
  </>
}

import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../services/api-client'
import { StarterOutfitPreview } from './StarterOutfitPreview'
import { STARTER_CLOSET_ITEMS as items } from './starterClosetData'
import type { Closet } from '../../../server/starter/closet'

export function AccountStarterCloset() {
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
      if (!controller.signal.aborted) setNotice('Chưa tải được tủ cá nhân. Bạn vẫn có thể thử danh mục mẫu.')
    })
    void refresh()
    window.addEventListener('focus', refresh)
    return () => { controller.abort(); window.removeEventListener('focus', refresh) }
  }, [readCloset, draft, saving])
  async function edit() {
    setSaving(true)
    try {
      const latest = await readCloset()
      setSaved(latest)
      setDraft(latest.itemIds)
      setNotice('')
    } catch { setNotice('Chưa tải được lựa chọn. Hãy thử lại.') } finally { setSaving(false) }
  }
  async function save() {
    if (!saved || !draft) return
    setSaving(true)
    try {
      const res = await apiFetch('/api/starter-closet', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: saved.revision, itemIds: draft }) })
      if (res.status === 409) {
        setDraft(null)
        setSaved(await readCloset())
        setNotice('Tủ đã thay đổi trên thiết bị khác. Mở lại lựa chọn để chỉnh sửa.')
      } else if (!res.ok) setNotice((await res.json()).message)
      else { setSaved(await res.json()); setDraft(null); setNotice('Đã lưu các món vào tài khoản.') }
    } catch { setNotice('Chưa lưu được. Bạn có thể thử lại.') } finally { setSaving(false) }
  }
  const catalog = saved?.revision ? items.filter(i => saved.itemIds.includes(i.id)) : items
  return <>
    <div className="mx-4 mb-2">
      <p className="mb-1.5 text-xs text-ink/75">
        {saved?.revision ? `Tủ mẫu · ${saved.itemIds.length}/${items.length} món đã chọn` : `Tủ mẫu · ${items.length} món để thử phối`}
      </p>
      <button type="button" className="rounded-full border px-3 py-1.5 text-sm font-semibold" onClick={edit} disabled={saving}>
        {saved?.revision ? 'Chỉnh các món tôi có' : 'Chọn các món tôi có'}
      </button>
      {draft && <fieldset className="mt-2 max-h-[40dvh] overflow-y-auto rounded-xl border p-3" disabled={saving}>
        <legend className="text-xs">Chọn ít nhất 4 món, gồm áo và quần hoặc váy</legend>
        <div className="grid gap-1 sm:grid-cols-2">{items.map(i => <label key={i.id} className="flex items-center gap-2 py-1 text-xs">
          <input type="checkbox" checked={draft.includes(i.id)} onChange={e => setDraft(e.target.checked ? [...draft, i.id] : draft.filter(id => id !== i.id))} />
          <span aria-hidden="true" className="size-3 rounded-full border" style={{ background: i.dominantHex }} />{i.name}
        </label>)}</div>
        <button type="button" className="mt-2 rounded-full bg-ink px-3 py-1.5 text-sm text-white" onClick={save}>Lưu vào tài khoản</button>
        <button type="button" className="ml-3 text-sm" onClick={() => setDraft(null)}>Hủy</button>
      </fieldset>}
      {notice && <p role="status" className="mt-1 text-xs">{notice}</p>}
    </div>
    <StarterOutfitPreview key={saved?.revision ?? 0} catalog={catalog} />
  </>
}

import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { apiFetch } from '../../services/api-client'
import { useGuideStore } from '../guide/guide-store'
import { OutfitPicker, type PickableOutfit } from './OutfitPicker'
import { appLocale, t, tServer } from '../../i18n'

type Entry = { slug: string; expires: number; totals?: { A: number; B: number } }

/**
 * outfits phải dùng ảnh gốc trên máy chủ: đó là ảnh người có liên kết sẽ thấy.
 */
export function ShareOutfitPoll({ outfits, onSearch, onClose }: { outfits: PickableOutfit[]; onSearch: (query: string) => string[]; onClose: () => void }) {
  const [picked,setSelected]=useState<string[]>([])
  const selected=picked.filter(id=>outfits.some(outfit=>outfit.id===id))
  const [blind,setBlind]=useState(true)
  const [consent,setConsent]=useState(false)
  const [links,setLinks]=useState<Entry[]>([])
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const sectionRef=useRef<HTMLElement>(null)
  useEffect(()=>{ sectionRef.current?.scrollIntoView?.({block:'nearest',behavior:'smooth'}) },[])
  useEffect(()=>{
    const controller=new AbortController()
    setSelected([])
    setConsent(false)
    setError('')
    apiFetch('/api/shared-polls',{signal:controller.signal}).then(async r=>{
      if(!r.ok)throw new Error()
      const data=await r.json()
      if(!controller.signal.aborted)setLinks(data.items)
    }).catch(()=>{if(!controller.signal.aborted)setError(t('Chưa tải được danh sách liên kết.'))})
    return ()=>controller.abort()
  },[])
  async function change(slug?:string) {
    setError('');setBusy(true)
    try {
      const res=slug ? await apiFetch('/api/shared-polls/'+slug,{method:'DELETE'}) :
        await apiFetch('/api/shared-polls',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({a:selected[0],b:selected[1],blind,shareImages:consent})})
      if(!res.ok)throw new Error(tServer((await res.json().catch(()=>({}))).message) ?? t('Chưa cập nhật được liên kết.'))
      if(slug)setLinks(rows=>rows.filter(row=>row.slug!==slug))
      else { const entry=await res.json();setLinks(rows=>[entry,...rows]);setSelected([]);setConsent(false);useGuideStore.getState().complete('poll') }
    }catch(e){setError(e instanceof Error?e.message:t('Thao tác chưa thành công.'))}finally{setBusy(false)}
  }
  return <section ref={sectionRef} aria-label={t('Chia sẻ bình chọn A/B')} className="mb-5 scroll-mt-24 rounded-2xl border border-black/10 bg-white">
    <div className="flex items-center gap-2.5 py-2 pl-4 pr-2">
      <h3 className="min-w-0 flex-1 text-sm font-bold text-ink">{t('Chia sẻ bình chọn A/B')}</h3>
      <button type="button" onClick={onClose} aria-label={t('Đóng')} className="grid size-10 place-items-center rounded-full text-ink/60 transition hover:bg-black/5 hover:text-ink"><X size={16} aria-hidden="true" /></button>
    </div>
    <div className="space-y-4 px-4 pb-4">
      {outfits.length<2 ? <p className="text-sm">{t('Lưu hai outfit để tạo bình chọn bằng liên kết.')}</p> :
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div data-guide={selected.length < 2 ? 'poll-pick' : undefined} className="min-w-0">
          <p className="mb-2 text-xs text-ink/65">{t('Chọn hai ảnh mặt trước theo thứ tự A rồi B.')}</p>
          <OutfitPicker outfits={outfits} selected={selected} onChange={setSelected} slots={['A','B']} onSearch={onSearch} disabled={busy} />
        </div>
        <div className="flex flex-col gap-3 lg:pt-6">
          <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink"><input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-ink" checked={blind} onChange={e=>setBlind(e.target.checked)}/>{t('Ẩn kết quả tới khi khách bỏ phiếu')}</label>
          <label data-guide={selected.length===2 && !consent ? 'poll-consent' : undefined} className="flex cursor-pointer items-start gap-2.5 text-sm text-ink"><input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-ink" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{t('Cho bất kỳ ai có liên kết xem hai ảnh trong 24 giờ')}</label>
          <button type="button" data-guide="poll-submit" disabled={busy || !consent || selected.length!==2} onClick={()=>change()} className="min-h-11 rounded-full bg-ink px-5 text-sm font-semibold text-canvas transition disabled:cursor-not-allowed disabled:opacity-40">{busy?t('Đang tạo liên kết…'):t('Tạo liên kết')}</button>
        </div>
      </div>}
      {links.length>0 && <ul className="divide-y divide-black/[0.07] border-t border-black/[0.07]">{links.map(link=><li key={link.slug} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
        <a className="text-sm font-semibold text-ink underline underline-offset-2" href={'/p/'+link.slug}>{t('Bình chọn ·')}{' '}{new Date(link.expires).toLocaleString(appLocale())}</a>
        {link.totals && <span className="text-xs text-ink/70">{t('Bộ')}{' '}A · {link.totals.A}{t(' phiếu')}, {t('Bộ')}{' '}B · {link.totals.B}{t(' phiếu')}</span>}
        <span className="ml-auto flex gap-1">
          <button type="button" className="min-h-9 rounded-full px-3 text-xs font-semibold text-ink/70 transition hover:bg-black/[0.05] hover:text-ink" onClick={()=>navigator.clipboard.writeText(location.origin+'/p/'+link.slug).catch(()=>setError(t('Hãy sao chép địa chỉ của liên kết.')))}>{t('Sao chép')}</button>
          <button type="button" disabled={busy} className="min-h-9 rounded-full px-3 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-40" onClick={()=>change(link.slug)}>{t('Thu hồi')}</button>
        </span>
      </li>)}</ul>}
      {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  </section>
}

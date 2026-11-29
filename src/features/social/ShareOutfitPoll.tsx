import { useEffect, useState } from 'react'
import { apiFetch } from '../../services/api-client'
import { thumbnailProps } from '../../services/image-url'

type Entry = { slug: string; expires: number }
type Outfit = { id: string; frontImageUrl: string; createdAt: string }
export function ShareOutfitPoll() {
  const [outfits, setOutfits] = useState<Outfit[] | null>(null)
  const [open,setOpen]=useState(false)
  const [selected,setSelected]=useState<string[]>([])
  const [blind,setBlind]=useState(true)
  const [consent,setConsent]=useState(false)
  const [links,setLinks]=useState<Entry[]>([])
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    if(!open)return
    const controller=new AbortController()
    setSelected([])
    setConsent(false)
    setOutfits(null)
    setError('')
    apiFetch('/api/generations/outfits', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error()
      const { items } = await response.json() as { items: Outfit[] }
      if (!controller.signal.aborted) setOutfits(items)
    }).catch(() => {
      if (!controller.signal.aborted) setError('Chưa tải được ảnh đã lưu. Đóng rồi mở lại để thử tiếp.')
    })
    apiFetch('/api/shared-polls',{signal:controller.signal}).then(async r=>{
      if(!r.ok)throw new Error()
      const data=await r.json()
      if(!controller.signal.aborted)setLinks(data.items)
    }).catch(()=>{if(!controller.signal.aborted)setError('Chưa tải được danh sách liên kết.')})
    return ()=>controller.abort()
  },[open])
  async function change(slug?:string) {
    setError('');setBusy(true)
    try {
      const res=slug ? await apiFetch('/api/shared-polls/'+slug,{method:'DELETE'}) :
        await apiFetch('/api/shared-polls',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({a:selected[0],b:selected[1],blind,shareImages:consent})})
      if(!res.ok)throw new Error((await res.json().catch(()=>({}))).message ?? 'Chưa cập nhật được liên kết.')
      if(slug)setLinks(rows=>rows.filter(row=>row.slug!==slug))
      else { const entry=await res.json();setLinks(rows=>[entry,...rows]);setSelected([]);setConsent(false) }
    }catch(e){setError(e instanceof Error?e.message:'Thao tác chưa thành công.')}finally{setBusy(false)}
  }
  return <details className="my-3 rounded-2xl border border-black/10 bg-white p-4" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer text-sm font-bold">Chia sẻ bình chọn A/B</summary>
    {open && <div className="mt-3 space-y-3">
      {outfits === null ? (!error && <p role="status">Đang tải ảnh đã lưu…</p>) : outfits.length<2 ? <p className="text-sm">Lưu hai outfit để tạo bình chọn bằng liên kết.</p> :
      <><p className="text-sm">Chọn hai ảnh mặt trước theo thứ tự A rồi B.</p>
      <div className="flex gap-2 overflow-x-auto">{outfits.map((o,i)=>
        <button type="button" key={o.id} aria-pressed={selected.includes(o.id)} aria-label={'Chọn outfit '+(i+1)} disabled={busy || (!selected.includes(o.id)&&selected.length===2)}
          onClick={()=>setSelected(selected.includes(o.id)?selected.filter(id=>id!==o.id):[...selected,o.id])}
          className="w-20 shrink-0 rounded-xl border p-1 text-xs aria-pressed:border-ink disabled:opacity-50">
          <img {...thumbnailProps(o.frontImageUrl)} alt="" className="aspect-[3/4] w-full rounded-lg object-contain"/>
          {selected.includes(o.id)?'Bộ '+(selected[0]===o.id?'A':'B'):'Outfit '+(i+1)}
        </button>)}</div>
      <label className="block text-sm"><input type="checkbox" checked={blind} onChange={e=>setBlind(e.target.checked)}/> Ẩn kết quả tới khi khách bỏ phiếu</label>
      <label className="block text-sm"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> Cho bất kỳ ai có liên kết xem hai ảnh trong 24 giờ</label>
      <button type="button" disabled={busy || !consent || selected.length!==2} onClick={()=>change()} className="rounded-full bg-ink px-4 py-2 text-sm text-white disabled:opacity-40">Tạo liên kết</button></>}
      {links.map(link=><div key={link.slug} className="flex flex-wrap items-center gap-2">
        <a className="text-sm underline" href={'/p/'+link.slug}>Bình chọn · {new Date(link.expires).toLocaleString('vi-VN')}</a>
        <button type="button" className="text-sm underline" onClick={()=>navigator.clipboard.writeText(location.origin+'/p/'+link.slug).catch(()=>setError('Hãy sao chép địa chỉ của liên kết.'))}>Sao chép</button>
        <button type="button" disabled={busy} className="text-sm underline" onClick={()=>change(link.slug)}>Thu hồi</button>
      </div>)}
      {error&&<p role="alert">{error}</p>}
    </div>}
  </details>
}

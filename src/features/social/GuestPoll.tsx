import { reactions } from '../../../server/social/poll-reactions'
import { useEffect, useState } from 'react'
import { apiFetch } from '../../services/api-client'
import { t, tServer } from '../../i18n'

type View = { expired: boolean; choice: 'A'|'B'|null; reaction:keyof typeof reactions|null; reactions: Partial<Record<keyof typeof reactions,number>>; totals: {A:number;B:number}|null }

export function GuestPoll({slug}:{slug:string}) {
  const path='/api/public-polls/'+encodeURIComponent(slug)
  const [poll,setPoll]=useState<View|null>(null)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    const controller=new AbortController()
    fetch(path,{signal:controller.signal}).then(async r=>{
      if(!r.ok)throw new Error(t('Liên kết bình chọn không còn khả dụng.'))
      const data=await r.json()
      if(!controller.signal.aborted)setPoll(data)
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message)})
    return ()=>controller.abort()
  },[path])
  async function vote(choice:'A'|'B', reaction:keyof typeof reactions|'' = poll?.reaction ?? '') {
    setBusy(true);setError('')
    try {
      const r=await apiFetch(path+'/vote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({choice,reaction})})
      if(!r.ok)throw new Error(tServer((await r.json().catch(()=>({}))).message) ?? t('Bình chọn chưa được ghi nhận. Hãy tải lại trang.'))
      setPoll(await r.json())
    }catch(e){setError(e instanceof Error?e.message:t('Chưa ghi nhận được phiếu.'))}finally{setBusy(false)}
  }
  return <main className="mx-auto min-h-dvh max-w-3xl space-y-5 px-4 py-10 text-ink">
    <h1 className="font-display text-3xl font-bold">{t('Bạn chọn bộ nào?')}</h1>
    {error && <p role="alert">{error}</p>}
    {!poll && !error && <p>{t('Đang tải bình chọn…')}</p>}
    {poll && <><div className="grid grid-cols-2 gap-3">{(['A','B'] as const).map(letter=>
      <button key={letter} type="button" disabled={busy||poll.expired} aria-pressed={poll.choice===letter} onClick={()=>vote(letter)}
        className={'rounded-2xl border bg-white p-2 text-sm font-bold '+(poll.choice===letter?'ring-2 ring-ink':'')}>
        {!poll.expired && <img src={path+'/image/'+letter} alt={'Outfit '+letter} className="mb-2 aspect-[3/4] w-full rounded-xl object-contain"/>}{t('Bộ')}{' '}{letter}{poll.totals && ' · '+poll.totals[letter]+t(' phiếu')}
      </button>)}</div>
      {poll.choice && !poll.expired && <label className="block text-sm">{t('Góp ý thêm')}<select className="ml-2 rounded border p-1" disabled={busy} value={poll.reaction ?? ''} onChange={e=>vote(poll.choice!, e.target.value as keyof typeof reactions|'')}>
          <option value="">{t('Chọn phản hồi')}</option>
          {Object.entries(reactions).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
      </label>}
      {poll.totals && Object.entries(poll.reactions).length>0 && <ul className="flex flex-wrap gap-3 text-xs">{Object.entries(poll.reactions).map(([key,n])=><li key={key}>{reactions[key as keyof typeof reactions]} · {n}</li>)}</ul>}
      <p role="status">{poll.expired?t('Bình chọn đã kết thúc.'):poll.choice?t('Đã ghi nhận bộ ')+poll.choice+t('. Bạn có thể đổi lựa chọn.'):poll.totals?t('Chạm vào bộ bạn muốn chọn.'):t('Kết quả sẽ hiện sau khi bạn chọn.')}</p>
    </>}
  </main>
}

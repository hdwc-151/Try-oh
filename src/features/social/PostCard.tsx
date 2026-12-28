import { Trash2 } from 'lucide-react'
import type { KocPublicPost } from '../../../server/koc/types'
import type { SocialPost } from '../../../server/social/types'
import { Avatar } from '../../shared/components/Avatar'
import { isGeneratedUsername } from '../../shared/social/username'
import { KocDisclosure, KocPostDetails } from './KocPostDetails'
import { ModerationMenu } from './ModerationMenu'
import type { Act } from './SocialPage'
import { appLocale, t } from '../../i18n'

const privacyName = { private:t('Chỉ mình tôi'), friends:t('Bạn bè'), groups:t('Nhóm'), public:t('Công khai') }

/**
 * koc: phần KOC của bài (món, link mua, công bố tiếp thị liên kết) nếu bài đến từ KOC Studio.
 * act: có thì hiện menu "…" (chủ bài: xoá có xác nhận; người khác: báo cáo, chặn).
 */
export function PostCard({ post, me, onZoom, onDelete, onProfile, koc, act, onNotice, onHidden }: { post:SocialPost; me:string; onZoom:(src:string)=>void; onDelete?:(id:string)=>Promise<unknown>|void; onProfile?:(id:string)=>void; koc?:KocPublicPost; act?:Act; onNotice?:(text:string)=>void; onHidden?:(id:string)=>void }) {
  return <article className="mb-5 overflow-hidden rounded-[24px] border border-black/[0.07] bg-white shadow-sm">
    <header className="flex items-center gap-3 px-4 py-3 sm:px-5">
      <button type="button" disabled={!onProfile} onClick={()=>onProfile?.(post.owner.id)} className="shrink-0 rounded-full disabled:cursor-default" aria-label={t('Xem trang cá nhân {0}', post.owner.name)}><Avatar name={post.owner.name} src={post.owner.avatar} className="size-10"/></button>
      <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-bold">{onProfile?<button type="button" onClick={()=>onProfile(post.owner.id)} className="max-w-full truncate text-left hover:underline">{post.owner.name}</button>:post.owner.name}</h2><p className="text-xs text-ink/65">{privacyName[post.visibility]} · {new Date(post.createdAt).toLocaleString(appLocale())}</p>{koc&&<KocDisclosure koc={koc}/>}</div>
      {act
        ? <ModerationMenu ownerId={post.owner.id} ownerName={post.owner.name} me={me} subject={{ kind:'post', id:post.id }} act={act} onDelete={onDelete?()=>onDelete(post.id):undefined} onNotice={onNotice} onHidden={onHidden}/>
        : post.owner.id===me&&onDelete&&<button onClick={()=>onDelete(post.id)} className="grid size-9 place-items-center rounded-full text-ink/60 hover:bg-red-50 hover:text-red-600" aria-label={t('Xoá bài đăng')}><Trash2 size={17}/></button>}
    </header>
    <div className={`grid gap-0.5 bg-black/[0.04] ${post.imageUrls.length>1?'grid-cols-2':'grid-cols-1'}`}>{post.imageUrls.map((src,index)=><button key={src} onClick={()=>onZoom(src)} className="min-w-0 bg-sage-50"><img src={src} alt={t('Outfit {0} của {1}', index+1, post.owner.name)} loading="lazy" decoding="async" className={`w-full object-contain ${post.imageUrls.length===1?'max-h-[680px]':'h-72 sm:h-96'}`}/></button>)}</div>
    {post.caption&&<p className="px-4 py-4 text-sm leading-6 sm:px-5"><b>{isGeneratedUsername(post.owner.username) ? post.owner.name : post.owner.username}</b>{' '}<span className={koc?'whitespace-pre-line':undefined}>{post.caption}</span></p>}
    {koc&&<KocPostDetails koc={koc} imageCount={post.imageUrls.length}/>}
  </article>
}

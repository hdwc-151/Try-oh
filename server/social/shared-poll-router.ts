import { isSavedOutfitId } from '../user-data/saved-outfit.js'
import { renderMockImage } from '../providers/mock-images-router.js'
import { reactions } from './poll-reactions.js'
import { createHash, randomUUID } from 'node:crypto'
import { Router, type Request, type Response } from 'express'
import type { SharedPollStore } from './shared-poll-store.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { KOC_DENIED } from './koc-policy.js'
import { createTokenBucketRateLimit, rateLimitIdentity } from '../http/rate-limit.js'
import { NEW_VOTER_LIMIT_MESSAGE, POLL_FULL_MESSAGE } from './limits.js'
import { NewVoterLimit } from './new-voter-limit.js'

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const guestCookie = 'fitsy_poll_guest'
const PUBLIC_IMAGE_TTL_SECONDS = 600
function guest(req: Request, res: Response, secure: boolean) {
  const current = req.headers.cookie?.split(';').map(c=>c.trim()).find(c=>c.startsWith(guestCookie+'='))?.slice(guestCookie.length+1)
  const id = current && uuid.test(current) ? current : randomUUID()
  if (id !== current) res.cookie(guestCookie,id,{httpOnly:true, secure, sameSite:'lax', maxAge:7*86400000,path:'/api/public-polls'})
  return createHash('sha256').update(String(req.params.slug)+':'+id).digest('hex')
}
export function publicPollReader(store: SharedPollStore, images: ImageStorage, secure: boolean) {
  const router = Router()
  router.use((_req,res,next)=>{res.setHeader('Cache-Control','private, no-store');res.setHeader('Referrer-Policy','no-referrer');next()})
  // Viết hoa chữ trong uuid vẫn là cùng một link, nên quy về chữ thường để các giới hạn theo link đếm chung.
  router.param('slug',(req,res,next,slug)=>{if(!uuid.test(slug)){res.sendStatus(404);return}req.params.slug=String(slug).toLowerCase();next()})
  router.get('/:slug',async(req,res)=>{
    const poll=await store.get(String(req.params.slug),guest(req,res,secure))
    if(!poll) {res.sendStatus(404);return}
    res.json(poll)
  })
  // L13: phiếu khách gắn với cookie, xoá cookie là bầu lại được. Giới hạn số lần bầu của mỗi IP cho từng bình chọn
  // để không bơm phiếu hàng loạt (đổi lựa chọn của chính mình vẫn thoải mái).
  const voteLimit = createTokenBucketRateLimit({ requestsPerMinute: 3, burst: 6, key: req => `public-poll-vote:${String(req.params.slug)}:${rateLimitIdentity.ip(req)}`, message: 'Bạn bình chọn quá nhanh, thử lại sau ít phút.' })
  const newVoters = new NewVoterLimit()
  router.post('/:slug/vote',voteLimit,async(req,res)=>{
    const reaction=req.body?.reaction ?? ''
    if(typeof reaction!=='string' || (reaction!=='' && !Object.hasOwn(reactions,reaction))){res.sendStatus(400);return}
    const choice=req.body?.choice
    if(choice!=='A' && choice!=='B'){res.sendStatus(400);return}
    const slug=String(req.params.slug), voter=guest(req,res,secure)
    const returning=await store.hasVoted(slug,voter), network=`${slug}:${rateLimitIdentity.ip(req)}`
    if(!returning && !newVoters.take(network)){res.status(429).json({message:NEW_VOTER_LIMIT_MESSAGE});return}
    let voted=false
    try{voted=await store.vote(slug,voter,choice,reaction as keyof typeof reactions | '')}
    finally{if(!returning && !voted)newVoters.giveBack(network)}
    if(!voted){
      const open=await store.get(slug,voter)
      if(open && !open.expired)res.status(409).json({message:POLL_FULL_MESSAGE})
      else res.status(410).json({message:'Bình chọn đã hết hạn hoặc đã được thu hồi.'})
      return
    }
    res.json(await store.get(slug,voter))
  })
  router.get('/:slug/image/:choice',async(req,res)=>{
    const choice=req.params.choice
    if(choice!=='A' && choice!=='B'){res.sendStatus(404);return}
    const media = await store.image(String(req.params.slug), choice)
    if (!media) { res.sendStatus(404); return }
    if (media.kind === 'demo') {
      res.set('Content-Security-Policy', "default-src 'none'; sandbox").type('image/svg+xml').send(renderMockImage('front', media.seed))
      return
    }
    // Chuyển thẳng tới URL ký ngắn hạn của kho ảnh: không kéo cả ảnh qua server cho mỗi lượt xem,
    // và trình duyệt được giữ lại trong thời gian ngắn.
    if (images.createReadUrl && (images.isDirectReadReady?.() ?? true)) {
      try {
        const signed = await images.createReadUrl(media.key, PUBLIC_IMAGE_TTL_SECONDS)
        res.setHeader('Cache-Control', `private, max-age=${PUBLIC_IMAGE_TTL_SECONDS - 60}`)
        res.redirect(302, signed)
        return
      } catch {
        // Ký URL lỗi thì vẫn trả ảnh qua server.
      }
    }
    const image = await images.read(media.key)
    if(!['image/webp','image/jpeg','image/png'].includes(image.mimeType)){res.sendStatus(404);return}
    res.setHeader('Cache-Control', 'private, max-age=300')
    res.type(image.mimeType).send(image.buffer)
  })
  return router
}
export function publicPollOwner(store: SharedPollStore) {
  const router=Router()
  router.use((_req,res,next)=>{res.setHeader('Cache-Control','private, no-store');next()})
  router.get('/',async(req,res)=>{res.json({items:await store.list(req.authUser.id)})})
  router.post('/',async(req,res)=>{
    // KOC không xin ý kiến; vẫn xem và thu hồi được link đã tạo trước đây.
    if(req.authUser.role==='koc'){res.status(403).json({message:KOC_DENIED});return}
    const {a,b,hours=24,blind=true,shareImages}=req.body ?? {}
    if(!isSavedOutfitId(a)||!isSavedOutfitId(b)||a===b||shareImages!==true||typeof blind!=='boolean'||!Number.isInteger(hours)||hours<1||hours>24){
      res.status(400).json({message:'Chọn hai outfit khác nhau và xác nhận chia sẻ ảnh.'});return
    }
    const link=await store.create(req.authUser.id,a,b,hours,blind)
    if(!link){res.status(400).json({message:'Cần hai outfit đã lưu có ảnh mặt trước trong tài khoản.'});return}
    res.status(201).json(link)
  })
  router.delete('/:slug',async(req,res)=>{
    if(!uuid.test(String(req.params.slug))||!await store.revoke(req.authUser.id,String(req.params.slug))){res.sendStatus(404);return}
    res.sendStatus(204)
  })
  return router
}

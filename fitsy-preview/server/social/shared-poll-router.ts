import { isSavedOutfitId } from '../user-data/saved-outfit.js'
import { renderMockImage } from '../providers/mock-images-router.js'
import { reactions } from './poll-reactions.js'
import { createHash, randomUUID } from 'node:crypto'
import { Router, type Request, type Response } from 'express'
import type { SharedPollStore } from './shared-poll-store.js'
import type { ImageStorage } from '../storage/image-storage.js'

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const guestCookie = 'fitsy_poll_guest'
function guest(req: Request, res: Response, secure: boolean) {
  const current = req.headers.cookie?.split(';').map(c=>c.trim()).find(c=>c.startsWith(guestCookie+'='))?.slice(guestCookie.length+1)
  const id = current && uuid.test(current) ? current : randomUUID()
  if (id !== current) res.cookie(guestCookie,id,{httpOnly:true, secure, sameSite:'lax', maxAge:7*86400000,path:'/api/public-polls'})
  return createHash('sha256').update(String(req.params.slug)+':'+id).digest('hex')
}
export function publicPollReader(store: SharedPollStore, images: ImageStorage, secure: boolean) {
  const router = Router()
  router.use((_req,res,next)=>{res.setHeader('Cache-Control','private, no-store');res.setHeader('Referrer-Policy','no-referrer');next()})
  router.param('slug',(_req,res,next,slug)=>{if(uuid.test(slug)) next();else res.sendStatus(404)})
  router.get('/:slug',async(req,res)=>{
    const poll=await store.get(String(req.params.slug),guest(req,res,secure))
    if(!poll) {res.sendStatus(404);return}
    res.json(poll)
  })
  router.post('/:slug/vote',async(req,res)=>{
    const reaction=req.body?.reaction ?? ''
    if(typeof reaction!=='string' || (reaction!=='' && !Object.hasOwn(reactions,reaction))){res.sendStatus(400);return}
    const choice=req.body?.choice
    if(choice!=='A' && choice!=='B'){res.sendStatus(400);return}
    const slug=String(req.params.slug), voter=guest(req,res,secure)
    if(!await store.vote(slug,voter,choice,reaction as keyof typeof reactions | '')){res.status(410).json({message:'Bình chọn đã hết hạn hoặc đã được thu hồi.'});return}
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
    const image = await images.read(media.key)
    if(!['image/webp','image/jpeg','image/png'].includes(image.mimeType)){res.sendStatus(404);return}
    res.type(image.mimeType).send(image.buffer)
  })
  return router
}
export function publicPollOwner(store: SharedPollStore) {
  const router=Router()
  router.use((_req,res,next)=>{res.setHeader('Cache-Control','private, no-store');next()})
  router.get('/',async(req,res)=>{res.json({items:await store.list(req.authUser.id)})})
  router.post('/',async(req,res)=>{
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

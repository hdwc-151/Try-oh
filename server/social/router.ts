import { Router } from 'express'
import sharp from 'sharp'
import { createImageUpload, validateImageContent } from '../http/image-upload.js'
import { createTokenBucketRateLimit } from '../http/rate-limit.js'
import { requireUploadAccount } from '../http/upload-account.js'
import type { ImageStorage } from '../storage/image-storage.js'
import type { SocialService } from './social-service.js'
import type { SharedOutfit, SocialProfileView, SocialSnapshot } from './types.js'
import { discardImages, ImmediateStorageCleanup, type StorageCleanup } from '../storage/storage-cleanup.js'
import { KOC_DENIED } from './koc-policy.js'
import { readClientId } from './client-id.js'
import { SOCIAL_WRITE_BURST, SOCIAL_WRITES_PER_MINUTE, TOO_FAST_MESSAGE } from './limits.js'

const avatarUpload = createImageUpload(1).single('avatar')
const postUpload = createImageUpload(3).array('images', 3)
const imageKeyFromUrl = (value: string) => {
  if (!value.startsWith('/uploads/')) return null
  try { return decodeURIComponent(value.slice('/uploads/'.length)) } catch { return null }
}

export type SocialRouterHooks = {
  /**
   * Xoá bài KOC (koc_posts + dòng social_posts + ảnh) khi id là bài của KOC Studio.
   * Trả true nếu đã xử lý; false để router xoá bài mạng xã hội như thường.
   */
  deleteKocPost?: (userId: string, postId: string) => Promise<boolean>
  /** false: luồng KOC chưa ra mắt, ẩn bài, hồ sơ KOC và nguồn cảm hứng KOC khỏi phản hồi. Mặc định true. */
  kocEnabled?: boolean | (() => boolean | Promise<boolean>)
}

const REVIEW_KINDS = new Set(['koc-post-approved', 'koc-post-rejected', 'product-approved', 'product-rejected', 'koc-post-report-hidden'])
const dropInspiration = (outfit: SharedOutfit): SharedOutfit => {
  if (!outfit.inspiration) return outfit
  const { inspiration: _inspiration, ...rest } = outfit
  return rest
}
/** Bỏ mọi dấu vết KOC khỏi snapshot mạng xã hội khi luồng KOC đang tắt. */
export const withoutKocSnapshot = (snapshot: SocialSnapshot): SocialSnapshot => ({
  ...snapshot,
  posts: snapshot.posts.filter(post => !post.owner.koc),
  creatorFeed: snapshot.creatorFeed.filter(post => !post.owner.koc),
  creators: snapshot.creators.filter(creator => !creator.person.koc),
  following: snapshot.following.filter(person => !person.koc),
  followingIds: snapshot.followingIds.filter(id => !snapshot.following.some(person => person.id === id && person.koc)),
  notifications: snapshot.notifications.filter(item => !REVIEW_KINDS.has(item.kind)),
  polls: snapshot.polls.map(poll => ({ ...poll, outfits: poll.outfits.map(dropInspiration) })),
})
const withoutKocProfile = (view: SocialProfileView): SocialProfileView => ({
  ...view,
  posts: view.posts.filter(post => !post.owner.koc),
  outfits: view.outfits.map(dropInspiration),
  polls: view.polls.map(poll => ({ ...poll, outfits: poll.outfits.map(dropInspiration) })),
})

export function createSocialRouter(
  store: SocialService,
  images: ImageStorage,
  cleanup: StorageCleanup = new ImmediateStorageCleanup(images),
  hooks: SocialRouterHooks = {},
) {
  const router = Router()
  router.use((_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next() })
  router.use(createTokenBucketRateLimit({
    requestsPerMinute: SOCIAL_WRITES_PER_MINUTE,
    burst: SOCIAL_WRITE_BURST,
    key: req => `social-write:${req.authUser.id}`,
    message: TOO_FAST_MESSAGE,
    skip: req => req.method === 'GET' || req.method === 'HEAD',
  }))
  const kocOn = async () => (typeof hooks.kocEnabled === 'function' ? await hooks.kocEnabled() : hooks.kocEnabled ?? true)
  // serverTime: giờ máy chủ, để app tính hạn bình chọn đúng cả khi giờ trên máy người dùng bị lệch.
  const out = async (snapshot: SocialSnapshot): Promise<SocialSnapshot> => ({ ...((await kocOn()) ? snapshot : withoutKocSnapshot(snapshot)), serverTime: Date.now() })
  router.get('/', async (req,res,next) => { try { const snapshot = await store.snapshot(req.authUser.id); res.json(await out(snapshot)) } catch (error) { next(error) } })
  router.get('/notifications', async (req,res,next) => {
    try {
      const list = store.notifications ? await store.notifications(req.authUser.id) : (await store.snapshot(req.authUser.id)).notifications
      res.json({ notifications: (await kocOn()) ? list : list.filter(item => !REVIEW_KINDS.has(item.kind)) })
    } catch (error) { next(error) }
  })
  router.get('/search', async (req,res,next) => { try { const people = await store.search(req.authUser.id, String(req.query.q ?? '')); res.json((await kocOn()) ? people : people.filter(person => !person.koc)) } catch (error) { next(error) } })
  router.get('/invite', async (req,res,next) => { try { res.json(await store.resolveInvite(req.authUser.id, String(req.query.code ?? ''))) } catch (error) { next(error) } })
  router.get('/profile/:id', async (req,res,next) => {
    try {
      const view = await store.profile(req.authUser.id, String(req.params.id)) as SocialProfileView
      if (await kocOn()) { res.json(view); return }
      if (view.person.koc) { res.status(404).json({ message: 'Không tìm thấy người dùng.' }); return }
      res.json(withoutKocProfile(view))
    } catch (error) { next(error) }
  })
  // Ảnh đại diện của chính mình cho header: nhẹ hơn nhiều so với dựng cả snapshot.
  router.get('/avatar', async (req,res,next) => {
    try {
      const avatar = store.avatarOf ? await store.avatarOf(req.authUser.id) : (await store.snapshot(req.authUser.id)).me.avatar
      res.json({ avatar })
    } catch (error) { next(error) }
  })
  // Moderation lives under /api/admin/moderation (admin router), where every action is audited.
  router.post('/avatar', requireUploadAccount, avatarUpload, async (req,res,next) => {
    let savedKey: string | null = null
    try {
      if (!req.file) {
        res.status(400).json({ message: 'Hãy chọn một ảnh đại diện.' })
        return
      }
      await validateImageContent(req.file)
      const before = await store.snapshot(req.authUser.id)
      const avatar = await sharp(req.file.buffer)
        .rotate()
        .resize(512, 512, { fit: 'cover', position: 'attention' })
        .webp({ quality: 84 })
        .toBuffer()
      savedKey = await images.save(avatar, 'image/webp')
      const updated = await store.act(req.authUser.id, 'settings', {
        username: before.me.username,
        avatar: images.publicUrl(savedKey),
        invitePolicy: before.me.invitePolicy,
        defaultVisibility: before.me.defaultVisibility,
      })
      const oldKey = imageKeyFromUrl(before.me.avatar)
      if (oldKey && oldKey !== savedKey) await discardImages(cleanup, [oldKey], 'avatar_replaced')
      savedKey = null
      res.json(await out(updated))
    } catch (error) {
      await discardImages(cleanup, [savedKey], 'avatar_upload_failed')
      next(error)
    }
  })
  router.delete('/avatar', async (req,res,next) => {
    try {
      const before = await store.snapshot(req.authUser.id)
      if (!before.me.avatar) {
        res.json(await out(before))
        return
      }
      const updated = await store.act(req.authUser.id, 'settings', {
        username: before.me.username,
        avatar: '',
        invitePolicy: before.me.invitePolicy,
        defaultVisibility: before.me.defaultVisibility,
      })
      const oldKey = imageKeyFromUrl(before.me.avatar)
      await discardImages(cleanup, [oldKey], 'avatar_removed')
      res.json(await out(updated))
    } catch (error) {
      next(error)
    }
  })
  // KOC đăng bài qua KOC Studio (cả bài ảnh lẫn bình chọn ảnh đều bị chặn): từ chối ngay, trước khi nhận,
  // nén và lưu ảnh, thay vì để tầng store từ chối sau khi đã tải xong.
  router.post('/publish', (req,res,next) => {
    if (req.authUser.role === 'koc') { res.status(403).json({ message: KOC_DENIED }); return }
    next()
  }, requireUploadAccount, postUpload, async (req,res,next) => {
    const savedKeys: string[] = []
    const uploads: Promise<string>[] = []
    try {
      const files = Array.isArray(req.files) ? req.files : []
      const kind = req.body?.kind === 'poll' ? 'poll' : 'post'
      const clientId = readClientId(req.body?.clientId)
      const publishedUrls = async () => clientId && store.ownedImageUrls ? await store.ownedImageUrls(req.authUser.id, kind, clientId) : []
      // Gửi lại một bài đã đăng xong (mất mạng, tải lại trang lúc đang chờ): không xử lý ảnh lần nữa.
      if ((await publishedUrls()).length) {
        res.json(await out(await store.snapshot(req.authUser.id)))
        return
      }
      if (!files.length || files.length > 3 || (kind === 'poll' && files.length < 2)) {
        res.status(400).json({ message: kind === 'poll' ? 'Chọn 2–3 ảnh để tạo bình chọn.' : 'Chọn 1–3 ảnh để đăng.' })
        return
      }
      // Nén lần lượt để không tốn RAM, còn tải lên kho ảnh thì chạy song song.
      for (const file of files) {
        await validateImageContent(file)
        const optimized = await sharp(file.buffer).rotate().resize(1600, 1600, { fit:'inside', withoutEnlargement:true }).webp({ quality:86 }).toBuffer()
        const upload = Promise.resolve(images.save(optimized, 'image/webp')).then(key => { savedKeys.push(key); return key })
        upload.catch(() => undefined)
        uploads.push(upload)
      }
      const imageUrls = (await Promise.all(uploads)).map(key => images.publicUrl(key))
      const parseIds = (value: unknown) => {
        if (Array.isArray(value)) return value
        if (typeof value !== 'string' || !value) return []
        try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : [] } catch { return [] }
      }
      const rawHours: unknown = req.body?.hours
      const updated = await store.act(req.authUser.id, kind === 'poll' ? 'image-poll-create' : 'post-create', {
        ...(clientId ? { clientId } : {}),
        imageUrls,
        caption:req.body?.caption ?? '',
        title:req.body?.title ?? '',
        hours:rawHours === undefined ? 24 : typeof rawHours === 'string' ? Number(rawHours) : Number.NaN,
        visibility:req.body?.visibility ?? 'friends',
        groupIds:parseIds(req.body?.groupIds),
        recipientIds:parseIds(req.body?.recipientIds),
      })
      // Hai lượt gửi cùng mã chạy cùng lúc: lượt sau không tạo bài, ảnh vừa lưu của nó là ảnh thừa.
      const published = await publishedUrls().catch((): string[] => [])
      if (!published.length || published.includes(imageUrls[0]!)) savedKeys.length = 0
      else await discardImages(cleanup, savedKeys.splice(0), 'post_upload_duplicate')
      res.json(await out(updated))
    } catch (error) {
      await Promise.allSettled(uploads)
      await discardImages(cleanup, savedKeys, 'post_upload_failed')
      next(error)
    }
  })
  router.post('/post-delete', async (req,res,next) => {
    try {
      const postId = typeof req.body?.id === 'string' ? req.body.id : ''
      if (postId && hooks.deleteKocPost && await hooks.deleteKocPost(req.authUser.id, postId)) {
        res.json(await out(await store.snapshot(req.authUser.id)))
        return
      }
      // Lấy ảnh theo id bài của chính người xoá (kể cả bài cũ ngoài bảng tin hoặc đã bị ẩn).
      const imageUrls = postId && store.ownedImageUrls ? await store.ownedImageUrls(req.authUser.id, 'post', postId) : []
      const updated = await store.act(req.authUser.id, 'post-delete', req.body ?? {})
      await discardImages(cleanup, imageUrls.map(imageKeyFromUrl), 'post_deleted')
      res.json(await out(updated))
    } catch (error) { next(error) }
  })
  router.post('/poll-create', requireUploadAccount)
  router.post('/:action', async (req,res,next) => {
    try {
      const action = String(req.params.action)
      if (action === 'post-create' || action === 'image-poll-create') {
        res.status(404).json({ message:'Thao tác không khả dụng.' })
        return
      }
      const body: Record<string, unknown> = { ...(req.body ?? {}) }
      // Ảnh đại diện chỉ được đặt qua POST/DELETE /avatar (ảnh do server lưu). Nhận avatar ở đây cho
      // phép gán key ảnh của người khác, mở quyền xem cho mọi người và giữ ảnh không bao giờ bị xoá.
      if (action === 'settings') delete body.avatar
      // Chuông trên web không dùng snapshot trả về; app mobile vẫn cần nên chỉ bỏ khi client xin.
      if (req.query.view === 'notifications' && (action === 'notification-read' || action === 'notification-delete')) {
        if (body.id !== undefined && typeof body.id !== 'string') {
          res.status(404).json({ message: 'Thông báo không còn tồn tại.' })
          return
        }
        if (store.updateNotifications) await store.updateNotifications(req.authUser.id, action === 'notification-read' ? 'read' : 'delete', body.id)
        else await store.act(req.authUser.id, action, body)
        res.json({ ok: true })
        return
      }
      if (action === 'poll-delete') {
        const pollId = typeof body.id === 'string' ? body.id : ''
        const imageUrls = pollId && store.ownedImageUrls ? await store.ownedImageUrls(req.authUser.id, 'poll', pollId) : []
        const updated = await store.act(req.authUser.id, action, body)
        await discardImages(cleanup, imageUrls.map(imageKeyFromUrl), 'poll_deleted')
        res.json(await out(updated))
        return
      }
      res.json(await out(await store.act(req.authUser.id, action, body)))
    } catch (error) { next(error) }
  })
  return router
}

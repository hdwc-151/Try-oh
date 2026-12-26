import { featureEnabled } from '../../lib/features'
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Images,
  Loader2,
  Maximize2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { AppView } from '../../navigation'
import { socialApi } from '../../services/social-api'
import { tryOnApi } from '../../services/try-on-api'
import type { AuthUser } from '../../types/auth'
import type { SavedOutfit } from '../../types/fitting-room'
import { AvatarCropModal } from './AvatarCropModal'
import { ImageLightbox } from '../../shared/components/ImageLightbox'
import { Avatar } from '../../shared/components/Avatar'
import { thumbnailProps } from '../../services/image-url'
import type { OutfitPolicy, SocialPerson, SocialPoll, SocialPost } from '../../../server/social/types'
import type { KocFeedPost } from '../../../server/koc/types'
import { ProfileFeed } from '../social/ProfileFeed'
import { KocPostDetailDialog } from '../social/KocPostDetailDialog'
import { WishlistSection } from '../social/WishlistSection'
import { FollowListModal } from '../social/FollowListModal'
import { appLocale, t } from '../../i18n'

type ProfilePageProps = {
  user: AuthUser
  avatarUrl: string | null
  onAvatarChange: (avatarUrl: string | null) => void
  onNavigate: (view: AppView) => void
  /** "Phối lại" từ chi tiết bài KOC (bài của mình hoặc bài đã lưu món vào "Muốn mua"). */
  onRemix?: (post: KocFeedPost) => void
}



const formatOutfitDate = (value: string) =>
  new Intl.DateTimeFormat(appLocale(), {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value))

export function ProfilePage({
  user,
  avatarUrl,
  onAvatarChange,
  onNavigate,
  onRemix,
}: ProfilePageProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [friendsCount, setFriendsCount] = useState(0)
  const [followersCount, setFollowersCount] = useState(0)
  const [followingCount, setFollowingCount] = useState(0)
  const [isCreator, setIsCreator] = useState(false)
  const [savedOutfits, setSavedOutfits] = useState<SavedOutfit[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt: string } | null>(null)
  const [outfitLimit, setOutfitLimit] = useState(24)
  const [polls, setPolls] = useState<SocialPoll[]>([])
  const [posts, setPosts] = useState<SocialPost[]>([])
  const [following, setFollowing] = useState<SocialPerson[]>([])
  const [policies, setPolicies] = useState<OutfitPolicy[]>([])
  const [defaultVisibility, setDefaultVisibility] = useState<'private' | 'friends'>('private')
  const [tab, setTab] = useState<'posts' | 'outfits'>('posts')
  const [followList, setFollowList] = useState(false)
  const [kocPostId, setKocPostId] = useState<string | null>(null)
  const [wishlistKey, setWishlistKey] = useState(0)

  const [cropFile, setCropFile] = useState<File | null>(null)
  const [isCropModalOpen, setIsCropModalOpen] = useState(false)

  // Thao tác với bài của chính mình trên trang (kết thúc/xoá bình chọn, xoá bài): xong thì tải lại danh sách.
  const actOnPost = async (action: string, body: Record<string, unknown>) => {
    try {
      await socialApi.act(action, body)
      const profile = await socialApi.profile(user.id)
      setPolls(profile.polls ?? [])
      setPosts(profile.posts ?? [])
      return true
    } catch (cause) {
      setMessage({ type: 'error', text: cause instanceof Error ? cause.message : t('Thao tác thất bại.') })
      return false
    }
  }

  useEffect(() => {
    let current = true
    setLoading(true)
    Promise.allSettled([socialApi.snapshot(), tryOnApi.listOutfits(), socialApi.profile(user.id)])
      .then(([socialRes, outfitsRes, profileRes]) => {
        if (!current) return
        if (socialRes.status === 'fulfilled') {
          setFriendsCount(socialRes.value.friends.length)
          setFollowersCount(socialRes.value.followerCount ?? 0)
          setFollowingCount(socialRes.value.following?.length ?? 0)
          setIsCreator(Boolean(socialRes.value.me.creator))
          setFollowing(socialRes.value.following ?? [])
          setPolicies(socialRes.value.policies ?? [])
          setDefaultVisibility(socialRes.value.me.defaultVisibility)
        }
        if (profileRes.status === 'fulfilled') {
          setPolls(profileRes.value.polls ?? [])
          setPosts(profileRes.value.posts ?? [])
        }
        if (outfitsRes.status === 'fulfilled') {
          setSavedOutfits(outfitsRes.value)
        }
        if (outfitsRes.status === 'rejected') {
          setMessage({ type: 'error', text: t('Không thể tải danh sách outfit.') })
        }
      })
      .catch((cause: unknown) => {
        if (current) setMessage({ type: 'error', text: cause instanceof Error ? cause.message : t('Không thể tải hồ sơ.') })
      })
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => {
      current = false
    }
  }, [user.id])

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const handleSelectFile = (file: File | undefined) => {
    if (!file) return
    const allowed = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowed.includes(file.type)) {
      setMessage({ type: 'error', text: t('Chỉ chấp nhận ảnh JPG, PNG hoặc WebP.') })
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      setMessage({ type: 'error', text: t('Ảnh đại diện phải nhỏ hơn hoặc bằng 10MB.') })
      return
    }

    setCropFile(file)
    setIsCropModalOpen(true)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleApplyCroppedAvatar = async (croppedFile: File) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    const localPreview = URL.createObjectURL(croppedFile)
    setPreviewUrl(localPreview)
    setUploading(true)
    setMessage(null)
    try {
      const snapshot = await socialApi.uploadAvatar(croppedFile)
      onAvatarChange(snapshot.me.avatar.startsWith('/uploads/') ? snapshot.me.avatar : null)
      setFriendsCount(snapshot.friends.length)
      URL.revokeObjectURL(localPreview)
      setPreviewUrl(null)
    } catch (cause) {
      setMessage({ type: 'error', text: cause instanceof Error ? cause.message : t('Không thể cập nhật ảnh đại diện.') })
      URL.revokeObjectURL(localPreview)
      setPreviewUrl(null)
      throw cause
    } finally {
      setUploading(false)
    }
  }

  // Trang cá nhân chỉ hiện outfit đã chia sẻ (không phải "Chỉ mình tôi"), giống app.
  const sharedOutfits = savedOutfits.filter(outfit => (policies.find(policy => policy.outfitId === outfit.id)?.visibility ?? defaultVisibility) !== 'private')
  const renderedOutfits = sharedOutfits.slice(0, outfitLimit)

  // Chỉ KOL/KOC (và admin) mới có người theo dõi; moderator là tài khoản thường về mặt mạng xã hội.
  const isSpecialRole = user.role === 'admin' || user.role === 'koc' || isCreator
  // KOL/KOC không theo dõi ai.
  const isKoc = user.role === 'koc'

  // Bấm avatar để xem ảnh phóng to; chỉ mở khi đã có ảnh thật (không phải chữ cái đầu).
  const displayAvatar = previewUrl ?? avatarUrl
  const hasAvatarImage = Boolean(displayAvatar && (displayAvatar.startsWith('/uploads/') || displayAvatar.startsWith('blob:')))
  const openAvatarLightbox = () => {
    if (hasAvatarImage && displayAvatar) setLightboxImage({ src: displayAvatar, alt: t('Ảnh đại diện của {0}', user.displayName) })
  }

  const messageBanner = message ? (
    <div className={`mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold ${
      message.type === 'success'
        ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
        : 'border border-red-200 bg-red-50 text-red-700'
    }`}>
      {message.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
      <span>{message.text}</span>
    </div>
  ) : null

  return (
    <main className="mx-auto w-full max-w-[1180px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(event) => void handleSelectFile(event.target.files?.[0])}
      />

      <section className="rounded-[24px] border border-black/[0.07] bg-panel/95 px-4 py-4 shadow-sm sm:px-6">
        <div>
          <div>
            <div className="flex items-center gap-4 sm:gap-6">
              <div className="group relative size-24 shrink-0 rounded-full">
                <button
                  type="button"
                  onClick={openAvatarLightbox}
                  disabled={!hasAvatarImage}
                  aria-label={t('Xem ảnh đại diện lớn')}
                  className="block size-full overflow-hidden rounded-full bg-sand-100 enabled:cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
                >
                  <Avatar
                    name={user.displayName}
                    src={displayAvatar}
                    className="size-full text-2xl font-extrabold"
                    imageClassName="object-cover size-full"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="absolute -bottom-1 -right-1 grid min-h-[44px] min-w-[44px] sm:min-h-9 sm:min-w-9 sm:size-9 place-items-center rounded-full border-[3px] border-panel bg-ink text-white shadow-md transition hover:scale-105 hover:bg-black active:scale-95 disabled:opacity-60"
                  aria-label={t('Đổi ảnh đại diện')}
                  title={t('Đổi ảnh đại diện (JPG, PNG, WebP)')}
                >
                  {uploading ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
                </button>
              </div>

              <div className="min-w-0 flex-1 sm:flex sm:items-center sm:justify-between sm:gap-6">
                <div className="min-w-0">
                  <h1 className="truncate py-1 font-display text-2xl font-extrabold leading-normal tracking-tight text-ink sm:text-3xl">
                    {user.displayName}
                  </h1>
                </div>

                <div className="mt-2 flex w-full max-w-[320px] shrink-0 items-stretch divide-x divide-black/[0.08] sm:mt-0">
                  <div className="flex flex-1 flex-col items-center gap-0.5 px-2 text-ink sm:px-4">
                    <strong className="font-display text-lg font-extrabold text-ink sm:text-xl">{polls.length + posts.length}</strong>
                    <span className="whitespace-nowrap text-center text-xs font-medium text-ink/65">{t('bài đăng')}</span>
                  </div>
                  {isSpecialRole ? (featureEnabled('follow') && (
                    // Chỉ tổng số, không có danh sách người theo dõi.
                    <div className="flex flex-1 flex-col items-center gap-0.5 px-2 text-ink sm:px-4" title={t('Người theo dõi là người theo dõi bài của bạn, khác với bạn bè (hai bên cùng đồng ý kết bạn).')}>
                      <strong className="font-display text-lg font-extrabold text-ink sm:text-xl">{followersCount}</strong>
                      <span className="whitespace-nowrap text-center text-xs font-medium text-ink/65">{t('người theo dõi')}</span>
                    </div>
                  )) : (
                    <button type="button" onClick={() => onNavigate('friends')} className="group flex flex-1 flex-col items-center gap-0.5 px-2 text-ink sm:px-4 transition hover:opacity-80">
                      <strong className="font-display text-lg font-extrabold text-ink sm:text-xl">{friendsCount}</strong>
                      <span className="whitespace-nowrap text-center text-xs font-medium text-ink/65 group-hover:text-ink">{t('bạn bè')}</span>
                    </button>
                  )}
                  {/* KOL/KOC chỉ thấy khi còn theo dõi ai đó từ trước, để bỏ theo dõi. */}
                  {featureEnabled('follow') && (!isKoc || followingCount > 0) && (
                    <button type="button" onClick={() => setFollowList(true)} className="group flex flex-1 flex-col items-center gap-0.5 px-2 text-ink sm:px-4 transition hover:opacity-80">
                      <strong className="font-display text-lg font-extrabold text-ink sm:text-xl">{followingCount}</strong>
                      <span className="whitespace-nowrap text-center text-xs font-medium text-ink/65 group-hover:text-ink">{t('đang theo dõi')}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {messageBanner}
        </div>
      </section>
      {loading ? (
        <div className="grid min-h-72 place-items-center">
          <Loader2 className="animate-spin text-ink" size={28} />
          <span className="sr-only">{t('Đang tải dữ liệu hồ sơ')}</span>
        </div>
      ) : (
        <section className="mt-5">
          <div className="mb-4 flex items-center justify-between gap-3 border-b border-black/[0.08]">
            <nav className="flex" aria-label={t('Nội dung trang cá nhân')}>
              {([['posts', t('Bài đăng')], ['outfits', t('Các bộ phối đồ')]] as const).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}
                  className={`-mb-px border-b-2 px-4 sm:px-5 py-2.5 min-h-[44px] inline-flex items-center font-display text-sm font-bold transition sm:text-base ${tab === key ? 'border-ink text-ink' : 'border-transparent text-ink/65 hover:text-ink/70'}`}>
                  {label}
                </button>
              ))}
            </nav>
            {tab === 'outfits' && (
              <button
                type="button"
                onClick={() => onNavigate('outfits')}
                className="mb-1.5 inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-full border border-black/[0.08] bg-panel px-3.5 py-1.5 text-xs font-bold text-ink transition hover:border-black/20 hover:shadow-xs active:scale-95"
              >
                <span>{t('Tất cả outfit')}</span>
                <ArrowRight size={13} />
              </button>
            )}
          </div>

          {tab === 'posts' ? (
            <ProfileFeed polls={polls} posts={posts} onZoom={src => setLightboxImage({ src, alt: t('Bài đăng') })} onOpenKocPost={setKocPostId} actions={{ me: user.id, act: actOnPost }} empty={t('Chưa có bài đăng nào.')} />
          ) : sharedOutfits.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/10 bg-panel/60 p-8 text-center sm:p-12">
              <span className="grid size-12 place-items-center rounded-xl bg-stone-100 text-ink/60">
                <Images size={22} strokeWidth={1.8} />
              </span>
              <h3 className="mt-3 font-display text-sm font-bold text-ink">{t('Chưa chia sẻ outfit nào')}</h3>
              <p className="mt-1 max-w-sm text-xs text-ink/65">{t('Outfit riêng tư không hiển thị tại đây.')}</p>
              <button
                type="button"
                onClick={() => onNavigate('fitting')}
                className="mt-4 inline-flex min-h-[44px] sm:min-h-0 items-center gap-1.5 rounded-full bg-[#111114] dark:bg-white px-4 py-2 text-xs font-bold text-white dark:text-black transition hover:bg-black dark:hover:bg-neutral-200"
              >
                <span>{t('Tạo outfit')}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 sm:gap-3">
              {renderedOutfits.map((outfit, index) => (
                <article
                  key={outfit.id}
                  className="group relative aspect-[4/5] overflow-hidden rounded-2xl border border-black/[0.08] bg-white dark:bg-panel transition hover:border-black/25"
                >
                  <img
                    {...thumbnailProps(outfit.frontImageUrl)}
                    alt={t('Ảnh bộ đồ {0}', index + 1)}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-contain p-2.5 transition-transform duration-300 group-hover:scale-105"
                  />

                  {outfit.backImageUrl && (
                    <span className="absolute left-2.5 top-2.5 rounded-full border border-black/10 bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white backdrop-blur-md">{t('2 góc nhìn')}</span>
                  )}

                  <div className="absolute inset-0 flex flex-col justify-between bg-gradient-to-t from-black/80 via-black/20 to-transparent p-3 opacity-100 transition-opacity duration-200 sm:opacity-0 sm:group-hover:opacity-100">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxImage({
                            src: outfit.frontImageUrl,
                            alt: t('Ảnh bộ đồ {0}', index + 1),
                          })
                        }
                        className="grid min-h-[44px] min-w-[44px] sm:min-h-8 sm:min-w-8 sm:size-8 place-items-center rounded-xl bg-white/90 text-ink shadow-sm backdrop-blur-md transition hover:bg-white hover:scale-105"
                        title={t('Phóng to ảnh')}
                      >
                        <Maximize2 size={13} />
                      </button>
                    </div>

                    <div className="text-white">
                      <p className="text-xs text-white/70">{formatOutfitDate(outfit.createdAt)}</p>
                      <p className="text-xs font-bold">{t('Bộ đồ')}{' '}{index + 1}</p>
                    </div>
                  </div>
                </article>
              ))}
              {renderedOutfits.length < sharedOutfits.length && (
                <button type="button" onClick={() => setOutfitLimit((current) => current + 24)} className="col-span-full mx-auto min-h-[44px] sm:min-h-0 rounded-full border border-black/10 bg-white px-5 py-2.5 text-xs font-bold text-ink shadow-sm">{t('Hiện thêm')}{' '}{Math.min(24, sharedOutfits.length - renderedOutfits.length)}{' '}{t('bộ')}</button>
              )}
            </div>
          )}
        </section>
      )}

      {!loading && featureEnabled('koc') && <WishlistSection reloadKey={wishlistKey} onOpenPost={setKocPostId} />}

      {followList && <FollowListModal following={following} onClose={() => setFollowList(false)} />}

      {kocPostId && (
        <KocPostDetailDialog
          key={kocPostId}
          postId={kocPostId}
          onClose={() => setKocPostId(null)}
          onRemix={onRemix ? post => { setKocPostId(null); onRemix(post) } : undefined}
          onWishlistChange={() => setWishlistKey(key => key + 1)}
        />
      )}

      <ImageLightbox
        open={Boolean(lightboxImage)}
        src={lightboxImage?.src ?? ''}
        alt={lightboxImage?.alt ?? ''}
        onClose={() => setLightboxImage(null)}
      />

      <AvatarCropModal
        open={isCropModalOpen}
        file={cropFile}
        onClose={() => {
          setIsCropModalOpen(false)
          setCropFile(null)
        }}
        onApply={handleApplyCroppedAvatar}
      />
    </main>
  )
}

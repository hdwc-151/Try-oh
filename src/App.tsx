import { featureEnabled } from './lib/features'
import { applyDarkMode, initialDarkMode, saveDarkMode } from './lib/theme'
import { Camera, LoaderCircle } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Header } from './shared/layout/Header'
import { BrandMark } from './shared/components/BrandMark'
import { SideNavigation, type SideNavigationSubItem } from './shared/layout/SideNavigation'
import { ServerWakeNotice } from './shared/components/ServerWakeNotice'
import { MobileNavigation, QuickActionSheet } from './shared/layout/MobileNavigation'
import type { FittingDockHandle } from './features/fitting-room/FittingDock'
import { useTryOnGeneration } from './features/fitting-room/useTryOnGeneration'
import { useSelectionPersistence } from './features/fitting-room/useSelectionPersistence'
import { usePlanStatus } from './features/plans/usePlanStatus'
import { appViewPaths, appViewTitle, defaultAppView, resolveAppView, viewAvailable, type AppView } from './navigation'
import { authApi } from './services/auth-api'
import { setCurrentAccount } from './services/current-account'
import { syncMailLanguage } from './services/mail-language'
import { readStoredValue, storageKeys, writeStoredValue } from './services/local-storage-keys'
import { CurtainPlaceholder } from './features/landing/CurtainPlaceholder'
import { clearPendingLook, readPendingLook } from './features/landing/pending-look'
import { garmentApi } from './services/garment-api'
import { fetchOnboardingStatus } from './services/onboarding-api'
import { personApi } from './services/person-api'
import { socialApi } from './services/social-api'
import { tryOnApi } from './services/try-on-api'
import { livePreviewApi } from './services/live-preview-api'
import { selectedItemCount, useFittingRoomStore } from './store/useFittingRoomStore'
import type { KocFeedPost } from '../server/koc/types'
import type { AuthUser } from './types/auth'
import { FREE_ENTITLEMENTS, LEGACY_EXTRACT_ITEMS_PER_PHOTO } from './types/plans'
import { t } from './i18n'
import { PublishStatus } from './features/social/PublishStatus'
import { clearPublishing } from './features/social/publish-queue'
import { clearDrafts, purgeExpiredDrafts } from './features/wardrobe/upload-garment/photo-drafts'
import { useGuideStore } from './features/guide/guide-store'
import { useAutoOpenGuide } from './features/guide/use-auto-open-guide'
import { visibleTasks, type GuideTaskId } from './features/guide/guide-tasks'
import { readAuthLinkNotice, VERIFY_EMAIL_PATH, type AuthLinkNotice } from './features/auth/auth-link'
import { LegalPage, NotFoundPage } from './features/legal/LegalPage'
import { resolveLegalPage, type LegalPageKind } from './lib/legal-paths'

const AuthPage = lazy(() => import('./features/auth/AuthPage').then((module) => ({ default: module.AuthPage })))
const VerifyEmailPage = lazy(() => import('./features/auth/VerifyEmailPage').then((module) => ({ default: module.VerifyEmailPage })))
const LandingPage = lazy(() => import('./features/landing/LandingPage').then((module) => ({ default: module.LandingPage })))
const AdminPage = lazy(() => import('./features/admin/AdminPage').then((module) => ({ default: module.AdminPage })))
const KocStudioPage = lazy(() => import('./features/koc/KocStudioPage').then((module) => ({ default: module.KocStudioPage })))
const ShopPage = lazy(() => import('./features/shop/ShopPage').then((module) => ({ default: module.ShopPage })))
const PendingLookCard = lazy(() => import('./features/landing/PendingLookCard').then((module) => ({ default: module.PendingLookCard })))
const OnboardingFlow = lazy(() => import('./features/onboarding/OnboardingFlow').then((module) => ({ default: module.OnboardingFlow })))
const GuideLayer = lazy(() => import('./features/guide/GuideLayer').then((module) => ({ default: module.GuideLayer })))
const OutfitHistory = lazy(() => import('./features/outfits/OutfitHistory').then((module) => ({ default: module.OutfitHistory })))
const FittingDock = lazy(() => import('./features/fitting-room/FittingDock').then((module) => ({ default: module.FittingDock })))
const ProfilePage = lazy(() => import('./features/profile/ProfilePage').then((module) => ({ default: module.ProfilePage })))
const PlansPage = lazy(() => import('./features/plans/PlansPage').then((module) => ({ default: module.PlansPage })))
const LivePreviewModal = lazy(() => import('./features/live-preview/LivePreviewModal').then((module) => ({ default: module.LivePreviewModal })))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage').then((module) => ({ default: module.SettingsPage })))
const SocialPage = lazy(() => import('./features/social/SocialPage').then((module) => ({ default: module.SocialPage })))
const UserProfilePage = lazy(() => import('./features/social/UserProfilePage').then((module) => ({ default: module.UserProfilePage })))
const ResultStage = lazy(() => import('./features/fitting-room/ResultStage').then((module) => ({ default: module.ResultStage })))
const KocRemixTray = lazy(() => import('./features/fitting-room/KocRemixTray').then((module) => ({ default: module.KocRemixTray })))
const WardrobePanel = lazy(() => import('./features/wardrobe/WardrobePanel').then((module) => ({ default: module.WardrobePanel })))
const OutfitRecommendationModal = lazy(() =>
  import('./features/outfits/recommendation/OutfitRecommendationModal').then((module) => ({
    default: module.OutfitRecommendationModal,
  }))
)

const enabledGuideTasks = () => visibleTasks({ tryOn: featureEnabled('try_on'), social: featureEnabled('social') })


type FittingRoomAppProps = {
  user: AuthUser
  onLoggedOut: () => void
  onUserUpdate: (user: AuthUser) => void
  onGoToLanding?: () => void
}

function PageFallback() {
  return (
    <div className="grid min-h-[45dvh] place-items-center" role="status" aria-live="polite">
      <div className="text-center text-ink/65">
        <LoaderCircle size={22} className="mx-auto animate-spin" />
        <p className="mt-3 text-xs font-semibold">{t('Đang tải…')}</p>
      </div>
    </div>
  )
}

function FittingRoomApp({ user, onLoggedOut, onUserUpdate, onGoToLanding }: FittingRoomAppProps) {
  const fittingDockRef = useRef<FittingDockHandle>(null)
  // Khung "Thêm món" ở trang Tủ đồ.
  const [addPanelOpen, setAddPanelOpen] = useState(false)
  const [isQuickActionOpen, setIsQuickActionOpen] = useState(false)
  const [composeSignal, setComposeSignal] = useState(0)
  // Hộp thoại của trang khác được mở từ thanh bên: trang đích mở khi đã có dữ liệu rồi báo xong.
  // Không hiện hộp thiết lập ngay: nếu máy này chưa có cờ cục bộ thì hỏi máy chủ (xem useEffect bên dưới).
  const [showOnboarding, setShowOnboarding] = useState(false)
  // Tài khoản mới đang thiết lập lần đầu (không phải mở lại từ Cài đặt): xong thì bật bảng việc.
  const [isFirstRun, setIsFirstRun] = useState(false)
  const [guidePending, setGuidePending] = useState(false)
  // Tăng khi bắt đầu một việc: dựng lại Tủ đồ / Bảng tin để bỏ tab, ô tìm kiếm đang che mất nút cần chỉ.
  const [guideRun, setGuideRun] = useState(0)
  // Đã biết có cần hiện hộp thiết lập hay không (cờ cục bộ, hoặc máy chủ đã trả lời / lỗi); thẻ "bộ đồ đã chọn" chờ tới lúc này.
  const [onboardingResolved, setOnboardingResolved] = useState(() => readStoredValue(storageKeys.onboarding(user.id)) === 'complete')
  // Bộ khách chọn ở landing: đọc một lần khi vào app.
  const [pendingLook, setPendingLook] = useState<number | null>(readPendingLook)
  const [darkMode, setDarkMode] = useState(initialDarkMode)
  const changeDarkMode = (next: boolean) => { saveDarkMode(next); setDarkMode(next) }
  const [activeView, setActiveView] = useState<AppView>(() => resolveAppView(window.location.pathname) ?? defaultAppView())
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [profileUserId, setProfileUserId] = useState<string | null>(() => new URLSearchParams(window.location.search).get('id'))
  const workspaceLoadedRef = useRef(false)
  const [workspaceReady, setWorkspaceReady] = useState(false)
  const mountedRef = useRef(true)
  const garments = useFittingRoomStore((state) => state.garments)
  const outfit = useFittingRoomStore((state) => state.outfit)
  const kocSelected = useFittingRoomStore((state) => state.kocSelected)
  const hasKocTray = useFittingRoomStore((state) => state.kocTray !== null)
  const personImage = useFittingRoomStore((state) => state.personImage)
  const privacyConsent = useFittingRoomStore((state) => state.privacyConsent)
  const setGarments = useFittingRoomStore((state) => state.setGarments)
  const addGarment = useFittingRoomStore((state) => state.addGarment)
  const setLoading = useFittingRoomStore((state) => state.setLoadingGarments)
  const setError = useFittingRoomStore((state) => state.setWardrobeError)
  const setPersonImage = useFittingRoomStore((state) => state.setPersonImage)
  const resetWorkspace = useFittingRoomStore((state) => state.resetWorkspace)
  const plan = usePlanStatus()
  const [isLivePreviewOpen, setIsLivePreviewOpen] = useState(false)
  const [isRecommendationOpen, setIsRecommendationOpen] = useState(false)
  // Hidden until the server confirms the feature is configured (DECART_API_KEY).
  const [livePreviewEnabled, setLivePreviewEnabled] = useState(false)
  const entitlements = plan.snapshot?.current.entitlements ?? FREE_ENTITLEMENTS
  // KOC chưa có bảng việc riêng.
  const guidedFirstRun = isFirstRun && user.role !== 'koc' && garments.length === 0
  const guideStatus = useGuideStore((state) => (state.userId === user.id ? state.status : 'none'))
  const [guideTasks] = useState(enabledGuideTasks)
  const guideVisible = user.role !== 'koc' && (guideStatus === 'open' || guideStatus === 'minimized')
  // Bảng việc chỉ cần tải danh sách bộ đã lưu một lần. Bật mãi thì vào Phòng thử sẽ không hỏi lại số lượt vừa bị trừ ở Tủ đồ.
  const [historyReady, setHistoryReady] = useState(false)
  const generation = useTryOnGeneration(activeView === 'fitting' || activeView === 'outfits' || ((guideVisible || isFirstRun || guidePending) && !historyReady), entitlements.savedOutfits, user.id)
  useEffect(() => { if (!generation.isHistoryLoading) setHistoryReady(true) }, [generation.isHistoryLoading])
  useAutoOpenGuide(guidePending, workspaceReady && historyReady, garments.length + generation.history.length, () => setGuidePending(false))
  useSelectionPersistence(user.id)
  // Đồ trong tủ cộng món tạm từ bài KOC (khay "Từ bài KOC").
  const sampleLook = useFittingRoomStore((state) => state.sampleLook)
  const selectedCount = selectedItemCount({ outfit, kocSelected, sampleLook })

  useEffect(() => {
    useFittingRoomStore.getState().setSelectionLimit(entitlements.selectedGarments)
  }, [entitlements.selectedGarments])

  useEffect(() => { useGuideStore.getState().load(user.id) }, [user.id])

  // Thiết lập ban đầu: cờ cục bộ đã 'complete' thì thôi; chưa có thì hỏi máy chủ (đã hoàn tất/bỏ qua trên
  // thiết bị khác thì không hiện lại). Lỗi mạng thì không hiện, để không chặn ứng dụng.
  useEffect(() => {
    if (readStoredValue(storageKeys.onboarding(user.id)) === 'complete') {
      setOnboardingResolved(true)
      return
    }
    let cancelled = false
    fetchOnboardingStatus()
      .then((status) => {
        if (cancelled) return
        if (status) writeStoredValue(storageKeys.onboarding(user.id), 'complete')
        else {
          setIsFirstRun(true)
          setShowOnboarding(true)
          // Người mới: mở Tủ đồ thay vì Bảng tin trống (chưa có món, chưa có bạn bè thì bảng tin chưa có gì để xem).
          if (window.location.pathname === '/' || window.location.pathname === appViewPaths.feed) {
            window.history.replaceState(null, '', appViewPaths.wardrobe)
            setActiveView('wardrobe')
          }
        }
        setOnboardingResolved(true)
      })
      .catch(() => { if (!cancelled) setOnboardingResolved(true) })
    return () => { cancelled = true }
  }, [user.id])

  // Mở Tủ đồ / Phòng thử thì tải lại gói: gói có thể vừa đổi ở trang khác (admin, nâng cấp) trong cùng tab.
  const reloadPlan = plan.reload
  // Lúc mở trang usePlanStatus đã tải gói; chỉ tải lại khi chuyển sang Tủ đồ / Phòng thử sau đó.
  const planMounted = useRef(false)
  useEffect(() => {
    const firstRun = !planMounted.current
    planMounted.current = true
    if (firstRun) return
    if (activeView === 'wardrobe' || activeView === 'fitting') void reloadPlan()
  }, [activeView, reloadPlan])

  useEffect(() => {
    document.title = appViewTitle(activeView)
  }, [activeView])

  useEffect(() => {
    applyDarkMode(darkMode)
  }, [darkMode])

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  useEffect(() => {
    let current = true
    socialApi.myAvatar()
      .then((avatar) => {
        if (current) setAvatarUrl(avatar.startsWith('/uploads/') ? avatar : null)
      })
      .catch(() => { if (current) setAvatarUrl(null) })
    return () => { current = false }
  }, [user.id])

  useEffect(() => {
    if (!featureEnabled('live_preview')) return
    let current = true
    livePreviewApi.status()
      .then((status) => { if (current) setLivePreviewEnabled(status.enabled) })
      .catch(() => { if (current) setLivePreviewEnabled(false) })
    return () => { current = false }
  }, [user.id])

  const navigate = useCallback((requested: AppView) => {
    // Tính năng đang tắt (trang admin → Tính năng): mở trang mặc định thay vì trang trống.
    const view = viewAvailable(requested) ? requested : defaultAppView()
    const nextPath = appViewPaths[view]
    if (window.location.pathname !== nextPath) window.history.pushState(null, '', nextPath)
    setActiveView(view)
    if (window.scrollY > 120) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [])

  // "Phối lại" từ bài KOC: mở khay món tạm trong phòng thử (không ghi vào tủ đồ).
  const startRemix = useCallback((post: KocFeedPost) => {
    useFittingRoomStore.getState().startRemix(post)
    navigate('fitting')
  }, [navigate])

  const openUserProfile = useCallback((id: string) => {
    setProfileUserId(id)
    const nextPath = `${appViewPaths['user-profile']}?id=${encodeURIComponent(id)}`
    if (window.location.pathname + window.location.search !== nextPath) {
      // Đánh dấu mở từ trong app: nút "Quay lại" chỉ lùi lịch sử khi có trang trước thuộc app.
      window.history.pushState({ fitsyProfile: true }, '', nextPath)
    }
    setActiveView('user-profile')
    if (window.scrollY > 120) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [])

  const goHome = () => {
    if (onGoToLanding && featureEnabled('landing')) onGoToLanding()
    else navigate(defaultAppView())
  }

  const openGarmentUpload = () => {
    if (garments.length >= entitlements.wardrobeItems) {
      setError(t('Gói hiện tại lưu tối đa {0} món trong tủ đồ.', entitlements.wardrobeItems))
      navigate('wardrobe')
      return
    }
    setError(null)
    openTab('wardrobe')
    setAddPanelOpen(true)
  }

  useEffect(() => {
    const initialView = resolveAppView(window.location.pathname)
    if (!initialView && window.location.pathname !== '/') window.history.replaceState(null, '', appViewPaths[defaultAppView()])
    const handlePopState = () => {
      const currentView = resolveAppView(window.location.pathname) ?? defaultAppView()
      setActiveView(currentView)
      if (currentView === 'user-profile') {
        setProfileUserId(new URLSearchParams(window.location.search).get('id'))
      }
      if (window.scrollY > 120) {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const logout = async (everywhere = false) => {
    setIsLoggingOut(true)
    try {
      await authApi.logout(everywhere)
      garmentApi.clearCache()
      socialApi.clearCache()
      tryOnApi.clearCache()
      void clearPublishing(user.id)
      void clearDrafts(user.id)
      resetWorkspace()
      onLoggedOut()
    } catch (error) {
      setError(error instanceof Error ? error.message : t('Không thể đăng xuất.'))
    } finally {
      setIsLoggingOut(false)
    }
  }

  const finishFirstRun = () => {
    setIsFirstRun(false)
    if (guidedFirstRun) setGuidePending(true)
  }

  const startGuideTask = (id: GuideTaskId, anotherOutfit = false) => {
    setGuideRun((run) => run + 1)
    setIsRecommendationOpen(false)
    // Nhóm đang mở có thể trống trong khi món nằm ở nhóm khác.
    if (id === 'try') useFittingRoomStore.getState().revealAddedGarments(garments)
    if (anotherOutfit) useFittingRoomStore.getState().loadOutfitGarments([])
    if (id === 'post' && window.location.pathname === appViewPaths.feed) window.history.replaceState(null, '', appViewPaths.feed)
    // Tab "Tủ đồ mẫu" không có nút thêm món và đồ của mình: về "Tủ của tôi".
    if (window.location.pathname === appViewPaths.wardrobe) window.history.replaceState(null, '', appViewPaths.wardrobe)
    navigate(id === 'add' ? 'wardrobe' : id === 'try' ? (selectedCount > 0 && !anotherOutfit ? 'fitting' : 'wardrobe') : id === 'post' ? 'feed' : 'outfits')
  }

  const generateAndShowResult = () => {
    // Màn hẹp: khung kết quả nằm dưới nút Tạo ảnh, không cuộn tới thì không biết ảnh đang tạo hay đã xong.
    const result = document.getElementById('fitting-result')
    if (result && result.getBoundingClientRect().top > window.innerHeight / 2) result.scrollIntoView({ behavior: 'smooth', block: 'start' })
    return generation.generateAll()
  }

  const openPollComposer = () => {
    // KOC không đăng trực tiếp lên bảng tin: bài đi qua KOC Studio để được duyệt.
    if (user.role === 'koc') { navigate('koc'); return }
    navigate('feed')
    setComposeSignal(value => value + 1)
  }

  /** Mở thẳng một tab của trang (?tab=…). Trang đang mở sẵn thì tự đổi tab khi nhận popstate, như nút Back. */
  const openTab = (view: AppView, tab?: string) => {
    const nextPath = appViewPaths[view] + (tab ? `?tab=${tab}` : '')
    if (window.location.pathname + window.location.search !== nextPath) window.history.pushState(null, '', nextPath)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }

  const openTabParam = new URLSearchParams(window.location.search).get('tab')
  const tabItem = (view: AppView, id: string, label: string, tab?: string, others: string[] = []): SideNavigationSubItem => ({
    id,
    label,
    current: activeView === view && (tab ? openTabParam === tab : !others.includes(openTabParam ?? '')),
    onSelect: () => openTab(view, tab),
  })
  const sideSubItems: Partial<Record<AppView, SideNavigationSubItem[]>> = {
    // Đăng bài đã có nút + trong Bảng tin; chỉ mở khung con khi có thêm mục Cảm hứng để chuyển qua lại.
    feed: featureEnabled('koc') ? [
      tabItem('feed', 'posts', t('Bài của bạn bè'), undefined, ['cam-hung']),
      tabItem('feed', 'inspiration', t('Cảm hứng'), 'cam-hung'),
    ] : [],
    wardrobe: [
      tabItem('wardrobe', 'mine', t('Tủ của tôi'), undefined, ['samples']),
      tabItem('wardrobe', 'samples', t('Tủ đồ mẫu'), 'samples'),
    ],
    // Thử bằng ảnh và Gợi ý là hai tab ngay trong trang; camera thì trên màn rộng chỉ mở được từ đây.
    fitting: livePreviewEnabled && featureEnabled('live_preview')
      ? [{ id: 'live', label: t('Thử trực tiếp bằng camera'), onSelect: () => { navigate('fitting'); setIsLivePreviewOpen(true) } }]
      : [],
    friends: [
      tabItem('friends', 'list', t('Danh sách bạn bè'), undefined, ['requests', 'groups']),
      tabItem('friends', 'requests', t('Lời mời'), 'requests'),
      tabItem('friends', 'groups', t('Nhóm'), 'groups'),
    ],
    profile: ([['profile', t('Trang của tôi')], ['plans', t('Gói đăng ký')], ['settings', t('Cài đặt')]] as const)
      .map(([view, label]) => ({ id: view, label, current: activeView === view, onSelect: () => navigate(view) })),
  }

  useEffect(() => {
    const shouldLoadWorkspace = showOnboarding || guideVisible || activeView === 'wardrobe' || activeView === 'fitting' || activeView === 'outfits'
    if (!shouldLoadWorkspace || workspaceLoadedRef.current) return
    workspaceLoadedRef.current = true
    const loadWardrobe = async () => {
      setLoading(true)
      setError(null)
      try {
        const [savedGarments, personImage] = await Promise.all([
          garmentApi.list(),
          personApi.get(),
        ])
        if (mountedRef.current) {
          setGarments(savedGarments)
          setPersonImage(personImage)
          setWorkspaceReady(true)
        }
      } catch (error) {
        workspaceLoadedRef.current = false
        if (mountedRef.current) setError(error instanceof Error ? error.message : t('Không thể tải tủ đồ.'))
      } finally {
        if (mountedRef.current) setLoading(false)
      }
    }
    void loadWardrobe()
  }, [activeView, guideVisible, setError, setGarments, setLoading, setPersonImage, showOnboarding])

  return (
    <div className="min-h-[100dvh] bg-canvas pb-[calc(6.5rem+env(safe-area-inset-bottom))] text-ink bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(215,223,212,0.32),transparent_70%),radial-gradient(circle_at_bottom_right,rgba(235,230,220,0.35),transparent_50%)] lg:pb-0">
      <ServerWakeNotice />
      <Header
        activeView={activeView}
        onViewChange={navigate}
        user={user}
        isLoggingOut={isLoggingOut}
        onLogout={() => void logout()}
        avatarUrl={avatarUrl}
        onHome={goHome}
      />
      <SideNavigation
        activeView={activeView}
        historyCount={generation.history.length}
        selectedCount={selectedCount}
        onViewChange={navigate}
        subItems={sideSubItems}
      />

      <Suspense fallback={<PageFallback />}>
      <div key={activeView} className="app-page-transition lg:pl-[76px]">
        {(activeView === 'feed' || activeView === 'friends') && <SocialPage key={guideRun} mode={activeView} composeSignal={composeSignal} onCreateOutfit={() => navigate('fitting')} onOpenUserProfile={openUserProfile} onOpenKocStudio={() => navigate('koc')} onRemix={startRemix} koc={user.role === 'koc'} />}
        {activeView === 'wardrobe' && (
          <main className="mx-auto w-full max-w-[1680px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
            <WardrobePanel
              key={guideRun}
              mode="page"
              onAddGarment={openGarmentUpload}
              addPanelOpen={addPanelOpen}
              onAddPanelChange={setAddPanelOpen}
              extractLimit={entitlements.extractItemsPerPhoto ?? LEGACY_EXTRACT_ITEMS_PER_PHOTO}
              userId={user.id}
              onGoToFitting={() => navigate('fitting')}
              maxGarments={entitlements.wardrobeItems}
            />
          </main>
        )}

        {activeView === 'fitting' && (
          <main className="mx-auto w-full max-w-[1500px] px-3 py-4 sm:px-6 lg:px-8 lg:py-5">
            <h2 className="sr-only">{t('Tạo ảnh thử đồ')}</h2>
            {/* Từ lg trở lên mở từ thanh bên (SideNavigation). */}
            {livePreviewEnabled && featureEnabled('live_preview') && (
              <button
                type="button"
                onClick={() => setIsLivePreviewOpen(true)}
                className="mb-3 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#16171b] px-4 text-xs font-semibold text-white transition hover:bg-black lg:hidden"
              >
                <Camera size={15} aria-hidden="true" />{t('Thử trực tiếp')}
              </button>
            )}
            {isLivePreviewOpen && (
              <LivePreviewModal
                open={isLivePreviewOpen}
                onClose={() => setIsLivePreviewOpen(false)}
                onOpenPlans={() => navigate('plans')}
              />
            )}

            {hasKocTray && <KocRemixTray />}

            {/* Màn rộng: khung điều khiển bên trái, hai ảnh Trước/Sau bên phải, gói trong một màn. */}
            <div className="flex flex-col gap-4 lg:grid lg:h-[calc(100dvh-109px)] lg:min-h-[520px] lg:grid-cols-[minmax(400px,9fr)_minmax(0,10fr)]">
              <div id="fitting-result" className="order-2 scroll-mt-20 lg:grid lg:min-h-0">
                <ResultStage
                  states={generation.states}
                  onRegenerate={generation.regenerate}
                  onSelectImage={() => fittingDockRef.current?.chooseImage()}
                  onOpenOutfits={() => navigate('outfits')}
                  blockedReason={
                    !personImage ? t('Cần tải ảnh toàn thân trước.')
                      : !privacyConsent ? t('Cần tích chọn xác nhận quyền riêng tư.')
                      : selectedCount === 0 ? t('Cần chọn ít nhất 1 món đồ trong tủ đồ.')
                      : generation.creditStatus && !generation.creditStatus.unlimited && (generation.creditStatus.remaining ?? 0) <= 0 ? t('Cần đăng ký thêm để tiếp tục tạo ảnh.')
                      : null
                  }
                />
              </div>
              <div className="order-1 lg:min-h-0">
                <FittingDock
                  ref={fittingDockRef}
                  onGenerate={generateAndShowResult}
                  onClearResults={generation.clearResults}
                  onReloadResults={generation.reloadResults}
                  isGenerating={generation.isGenerating}
                  creditStatus={generation.creditStatus}
                  onOpenPlans={() => navigate('plans')}
                  onChooseGarments={() => navigate('wardrobe')}
                  showRecommendation={isRecommendationOpen}
                  onShowRecommendation={setIsRecommendationOpen}
                  recommendation={featureEnabled('recommendations') ? (
                    <Suspense fallback={null}>
                      <OutfitRecommendationModal
                        open
                        inline
                        garments={garments}
                        userId={user.id}
                        onClose={() => setIsRecommendationOpen(false)}
                        onApplyOutfit={(garmentIds) => {
                          useFittingRoomStore.getState().loadOutfitGarments(garmentIds)
                        }}
                        onAddGarment={openGarmentUpload}
                      />
                    </Suspense>
                  ) : undefined}
                />
              </div>
            </div>
          </main>
        )}

        {activeView === 'outfits' && (
          <OutfitHistory
            outfits={generation.history}
            garments={garments}
            isLoading={generation.isHistoryLoading}
            error={generation.historyError}
            onDelete={generation.deleteOutfit}
            onUploadPhoto={generation.uploadOutfitPhoto}
            onUpdateOutfit={generation.updateOutfit}
            onBack={() => navigate('fitting')}
            onEditInFitting={(outfit, remixPost) => {
              const store = useFittingRoomStore.getState()
              store.clearKocTray()
              store.loadOutfitGarments(outfit.garmentIds)
              if (remixPost) {
                store.startRemix(remixPost, (outfit.kocItems ?? []).map((item) => item.position))
                store.setInspirationCredit(outfit.inspiration?.credit ?? true)
              }
              navigate('fitting')
            }}
            maxSavedOutfits={entitlements.savedOutfits}
            allowSharedPolls={user.role !== 'koc'}
          />
        )}

        {activeView === 'koc' && <KocStudioPage user={user} onNavigate={navigate} onOpenUserProfile={openUserProfile} />}
        {activeView === 'shop' && <ShopPage user={user} />}
        {activeView === 'admin' && <AdminPage user={user} onNavigate={navigate} />}
        {activeView === 'plans' && <PlansPage snapshot={plan.snapshot} loading={plan.loading} error={plan.error} onReload={() => void plan.reload()} onNavigate={navigate} />}

        {activeView === 'profile' && (
          <ProfilePage
            user={user}
            onNavigate={navigate}
            avatarUrl={avatarUrl}
            onAvatarChange={setAvatarUrl}
            onRemix={startRemix}
          />
        )}
        {activeView === 'user-profile' && (
          <UserProfilePage
            id={profileUserId || (new URLSearchParams(window.location.search).get('id') ?? '')}
            koc={user.role === 'koc'}
            onRemix={startRemix}
            onBack={() => {
              if ((window.history.state as { fitsyProfile?: boolean } | null)?.fitsyProfile) {
                window.history.back()
                return
              }
              // Mở thẳng từ link chia sẻ: không có trang trước trong app, về trang mặc định thay vì rời site.
              const fallback = defaultAppView()
              window.history.replaceState(null, '', appViewPaths[fallback])
              setActiveView(fallback)
            }}
          />
        )}
        {activeView === 'settings' && (
          <SettingsPage
            user={user}
            isLoggingOut={isLoggingOut}
            onNavigate={navigate}
            onLogout={(everywhere) => void logout(everywhere)}
            darkMode={darkMode}
            onDarkModeChange={changeDarkMode}
            onReplayOnboarding={() => setShowOnboarding(true)}
            onOpenGuide={user.role === 'koc' ? undefined : () => { useGuideStore.getState().open(); navigate('wardrobe') }}
            onUserUpdate={onUserUpdate}
          />
        )}
      </div>
      </Suspense>

      <PublishStatus userId={user.id} onView={activeView === 'feed' ? undefined : () => navigate('feed')} />
      {guideVisible && onboardingResolved && !showOnboarding && pendingLook === null && (
        <Suspense fallback={null}>
          <GuideLayer
            tasks={guideTasks}
            counts={{
              garments: workspaceReady ? garments.length : null,
              outfits: historyReady && !generation.historyError ? generation.history.length : null,
            }}
            isGenerating={generation.isGenerating}
            hasTryOn={generation.states.front.status === 'success' || generation.history.some((outfit) => outfit.garmentIds.length > 0)}
            onStart={startGuideTask}
          />
        </Suspense>
      )}
      <MobileNavigation activeView={activeView} selectedCount={selectedCount} onNavigate={navigate} onQuickAction={() => setIsQuickActionOpen(true)} />
      <QuickActionSheet
        open={isQuickActionOpen}
        onClose={() => setIsQuickActionOpen(false)}
        onUpload={openGarmentUpload}
        onOutfit={() => navigate('fitting')}
        onPoll={openPollComposer}
        kocStudio={user.role === 'koc'}
        onKoc={() => navigate('koc')}
        onShop={() => navigate('shop')}
        onGoToLanding={featureEnabled('landing') ? onGoToLanding : undefined}
      />
      {pendingLook !== null && onboardingResolved && !showOnboarding && (activeView === 'fitting' || activeView === 'wardrobe') && (
        <Suspense fallback={null}>
          <PendingLookCard
            lookIndex={pendingLook}
            userId={user.id}
            onGarmentAdded={addGarment}
            onDone={() => { clearPendingLook(); setPendingLook(null); navigate('fitting') }}
            onDismiss={() => { clearPendingLook(); setPendingLook(null) }}
          />
        </Suspense>
      )}
      {showOnboarding && (
        <Suspense fallback={null}>
          <OnboardingFlow
            user={user}
            hasGarments={garments.length > 0}
            firstRun={guidedFirstRun}
            onDismiss={() => { setShowOnboarding(false); finishFirstRun() }}
            onComplete={(destination) => {
              setShowOnboarding(false)
              finishFirstRun()
              if (destination === 'guide') navigate('wardrobe')
              else if (destination === 'upload') openGarmentUpload()
              else navigate('fitting')
            }}
          />
        </Suspense>
      )}
    </div>
  )
}

type GuestRoute = {
  view: 'landing' | 'auth' | 'verify-email' | 'legal' | 'not-found'
  mode?: 'login' | 'register' | 'forgot'
  /** Đặt lại mật khẩu từ link email: vẫn mở form dù trình duyệt đang đăng nhập. */
  evenSignedIn?: boolean
  legal?: LegalPageKind
}

const resolveGuestRoute = (): GuestRoute => {
  const path = window.location.pathname
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const searchParams = new URLSearchParams(window.location.search)

  if (path === VERIFY_EMAIL_PATH) return { view: 'verify-email' }

  const isRecovery =
    path === '/reset-password' ||
    hashParams.get('type') === 'recovery' ||
    hashParams.has('access_token') ||
    searchParams.get('type') === 'recovery'

  if (isRecovery) {
    return { view: 'auth', evenSignedIn: true }
  }

  if (path === '/register') {
    return { view: 'auth', mode: 'register' }
  }

  if (path === '/forgot-password') {
    return { view: 'auth', mode: 'forgot', evenSignedIn: true }
  }

  if (path === '/login' || searchParams.has('auth_error')) {
    return { view: 'auth', mode: 'login' }
  }

  const legal = resolveLegalPage(path)
  if (legal) return { view: 'legal', legal }

  // Đường dẫn lạ có trang 404 riêng thay vì hiện trang chủ (T9). Đường dẫn của app (sau đăng nhập)
  // vẫn về trang chủ khi chưa đăng nhập, như trước.
  if (path !== '/' && !resolveAppView(path) && !path.startsWith('/ho-so')) return { view: 'not-found' }

  return { view: 'landing' }
}

function AccountApp() {
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined)
  const [startupError, setStartupError] = useState<string | null>(null)
  const [linkNotice, setLinkNotice] = useState<AuthLinkNotice | null>(readAuthLinkNotice)
  const [guestRoute, setGuestRoute] = useState<GuestRoute>(() => linkNotice ? { view: 'auth', mode: 'login' } : resolveGuestRoute())
  const [isLandingView, setIsLandingView] = useState(() => window.location.pathname === '/')

  useEffect(() => {
    void purgeExpiredDrafts()
    authApi.me()
      .then((account) => {
        // Hết phiên hoặc vừa xoá tài khoản: không để ảnh của người trước nằm lại. Lỗi mạng rơi vào catch nên vẫn giữ.
        if (!account) {
          void clearPublishing()
          void clearDrafts()
        }
        // Đã đăng nhập mà mở trang chủ thì vào thẳng phòng thử, trừ khi đang xem landing từ nút "Trang chủ" rồi tải lại.
        if (account && window.location.pathname === '/' && resolveGuestRoute().view === 'landing' && !(featureEnabled('landing') && window.history.state?.fitsyLanding)) {
          window.history.replaceState(null, '', appViewPaths.fitting)
          setIsLandingView(false)
        }
        setUser(account)
      })
      .catch((error: unknown) => {
        setStartupError(error instanceof Error ? error.message : t('Không thể kiểm tra phiên đăng nhập.'))
        setUser(null)
      })
  }, [])

  useEffect(() => {
    const handlePopState = () => {
      setGuestRoute(resolveGuestRoute())
      setIsLandingView(window.location.pathname === '/')
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  useEffect(() => {
    // Token của link email không được nằm lại trên thanh địa chỉ và lịch sử trình duyệt.
    if (linkNotice && window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }, [linkNotice])

  const userId = user?.id
  useEffect(() => { setCurrentAccount(userId ?? null) }, [userId])
  useEffect(() => {
    if (userId) void syncMailLanguage(userId)
  }, [userId])

  const handleOpenAuth = (mode?: 'login' | 'register') => {
    const nextMode = mode ?? 'register'
    const targetPath = nextMode === 'register' ? '/register' : '/login'
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath)
    }
    setIsLandingView(false)
    setGuestRoute({ view: 'auth', mode: nextMode })
  }

  const handleBackToLanding = () => {
    if (user && !featureEnabled('landing')) {
      setGuestRoute({ view: 'landing' })
      handleGoToApp(defaultAppView())
      return
    }
    if (window.location.pathname !== '/') {
      window.history.pushState({ fitsyLanding: true }, '', '/')
    }
    setLinkNotice(null)
    setGuestRoute({ view: 'landing' })
    setIsLandingView(true)
  }

  const handleGoToApp = (view: AppView = 'fitting') => {
    const targetPath = appViewPaths[view] || appViewPaths[defaultAppView()]
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath)
    }
    setIsLandingView(false)
  }

  const landingEnabled = featureEnabled('landing')
  const showsLanding = landingEnabled && isLandingView && guestRoute.view === 'landing'
  if (user === undefined && showsLanding) return <CurtainPlaceholder />
  if (user === undefined) {
    return <div className="grid min-h-[100dvh] place-items-center bg-canvas"><div className="text-center text-ink/65"><BrandMark className="mx-auto mb-3 size-12" label="Fitsy" /><LoaderCircle size={20} className="mx-auto animate-spin" /><p className="mt-3 text-xs font-semibold">{t('Đang mở phòng thử…')}</p></div></div>
  }

  // Chính sách/điều khoản mở được cả khi đã đăng nhập; trang 404 cho đường dẫn lạ (T9, T10, L19).
  if (guestRoute.view === 'legal' && guestRoute.legal) {
    return <LegalPage kind={guestRoute.legal} onBack={handleBackToLanding} />
  }
  if (guestRoute.view === 'not-found') {
    return user
      ? <NotFoundPage onHome={() => { setGuestRoute({ view: 'landing' }); handleGoToApp(defaultAppView()) }} homeLabel={t('Về trang của bạn')} />
      : <NotFoundPage onHome={handleBackToLanding} />
  }

  if (guestRoute.view === 'verify-email') {
    return (
      <Suspense fallback={<PageFallback />}>
        <VerifyEmailPage
          currentEmail={user?.email}
          onVerified={(verifiedUser, notice) => {
            setUser(verifiedUser)
            setLinkNotice({ tone: 'success', text: notice })
            setGuestRoute({ view: 'landing' })
            handleGoToApp('fitting')
          }}
          onBack={() => {
            if (user) {
              setGuestRoute({ view: 'landing' })
              handleGoToApp(defaultAppView())
            } else handleOpenAuth('login')
          }}
        />
      </Suspense>
    )
  }

  if (showsLanding) {
    return (
      <Suspense fallback={<CurtainPlaceholder />}>
        <LandingPage
          currentUser={user}
          onOpenAuth={handleOpenAuth}
          onGoToApp={handleGoToApp}
        />
      </Suspense>
    )
  }

  if (!user || guestRoute.evenSignedIn) {
    return (
      <>
        <Suspense fallback={<PageFallback />}>
          {landingEnabled && guestRoute.view === 'landing' ? (
            <LandingPage onOpenAuth={handleOpenAuth} currentUser={null} onGoToApp={handleGoToApp} />
          ) : (
            <AuthPage
              initialMode={guestRoute.mode}
              linkNotice={linkNotice}
              onBackToLanding={landingEnabled ? handleBackToLanding : undefined}
              onAuthenticated={(authenticatedUser, portal) => {
                setStartupError(null)
                setLinkNotice(null)
                setUser(authenticatedUser)
                setGuestRoute((route) => ({ ...route, evenSignedIn: false }))
                if (portal === 'creator') {
                  window.history.replaceState(null, '', '/koc')
                } else if (!resolveAppView(window.location.pathname)) {
                  // Gồm cả '/', nơi link email mở form đăng nhập: để nguyên thì tải lại trang sẽ ra landing.
                  window.history.replaceState(null, '', appViewPaths.fitting)
                }
                setIsLandingView(false)
              }}
            />
          )}
        </Suspense>
        {startupError && (
          <div className="fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[120] rounded-xl bg-red-600 px-4 py-2 text-center text-xs text-white shadow-lg sm:left-1/2 sm:right-auto sm:-translate-x-1/2">
            {startupError}
          </div>
        )}
      </>
    )
  }

  return (
    <>
    {linkNotice && <AuthLinkToast notice={linkNotice} onClose={() => setLinkNotice(null)} />}
    <FittingRoomApp
      key={user.id}
      user={user}
      onLoggedOut={() => {
        setUser(null)
        if (window.location.pathname !== '/' && resolveGuestRoute().view === 'landing') {
          window.history.replaceState(null, '', '/')
        }
        setGuestRoute(resolveGuestRoute())
        setIsLandingView(true)
      }}
      onUserUpdate={(updated) => setUser(updated)}
      onGoToLanding={handleBackToLanding}
    />
    </>
  )
}

function AuthLinkToast({ notice, onClose }: { notice: AuthLinkNotice; onClose: () => void }) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const timer = window.setTimeout(() => closeRef.current(), 8_000)
    return () => window.clearTimeout(timer)
  }, [notice])
  return (
    <button
      type="button"
      onClick={onClose}
      role={notice.tone === 'error' ? 'alert' : 'status'}
      className={'fixed inset-x-3 top-[max(1rem,env(safe-area-inset-top))] z-[120] rounded-xl px-4 py-3 text-center text-sm font-semibold text-white shadow-lg sm:left-1/2 sm:right-auto sm:max-w-md sm:-translate-x-1/2 ' + (notice.tone === 'error' ? 'bg-red-600' : 'bg-[#16171b]')}
    >
      {notice.text}
    </button>
  )
}

const GuestPoll = lazy(() => import('./features/social/GuestPoll').then((m) => ({ default: m.GuestPoll })))

export default function App() {
  const match = /^\/p\/([a-f0-9-]{36})\/?$/i.exec(window.location.pathname)
  return match ? <Suspense fallback={<PageFallback />}><GuestPoll slug={match[1]} /></Suspense> : <AccountApp />
}

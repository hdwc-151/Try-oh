import { featureEnabled } from '../../lib/features'
import { BadgeDollarSign, Camera, Home, Images, MessageSquare, Plus, Shirt, ShoppingBag, UserRound, Users, WandSparkles, X } from 'lucide-react'
import type { AppView } from '../../navigation'
import { t } from '../../i18n'

export function MobileNavigation({ activeView, selectedCount = 0, onNavigate, onQuickAction }: { activeView: AppView; selectedCount?: number; onNavigate: (view: AppView) => void; onQuickAction: () => void }) {
  // Mạng xã hội tắt thì thay Bảng tin / Bạn bè bằng Bộ sưu tập / Hồ sơ để thanh dưới vẫn đủ 4 mục.
  const items: Array<{ view: AppView; label: string; icon: typeof Home }> = featureEnabled('social')
    ? [
        { view: 'feed', label: t('Bảng tin'), icon: Home },
        { view: 'wardrobe', label: t('Tủ đồ'), icon: Shirt },
        { view: 'fitting', label: t('Phòng thử'), icon: WandSparkles },
        { view: 'friends', label: t('Bạn bè'), icon: Users },
      ]
    : [
        { view: 'wardrobe', label: t('Tủ đồ'), icon: Shirt },
        { view: 'outfits', label: t('Bộ sưu tập'), icon: Images },
        { view: 'fitting', label: t('Phòng thử'), icon: WandSparkles },
        { view: 'profile', label: t('Hồ sơ'), icon: UserRound },
      ]
  return (
    <nav className="fixed inset-x-0 bottom-0 z-[70] border-t border-black/10 bg-panel/95 px-2 pb-[max(0.55rem,env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-12px_35px_rgba(23,33,29,0.1)] backdrop-blur-xl lg:hidden" aria-label={t('Điều hướng di động')}>
      <div className="mx-auto grid max-w-md grid-cols-5 items-end">
        {items.slice(0, 2).map(item => <NavItem key={item.view} {...item} active={activeView === item.view} onClick={() => onNavigate(item.view)} />)}
        <button onClick={onQuickAction} className="-mt-7 mx-auto grid size-16 touch-manipulation place-items-center rounded-full border-4 border-canvas bg-ink text-white shadow-lg transition active:scale-95" aria-label={t('Tạo mới')}><Plus size={25} /></button>
        {items.slice(2).map(item => <NavItem key={item.view} {...item} guideId={item.view === 'fitting' && activeView === 'wardrobe' && selectedCount > 0 ? 'try-go' : undefined} active={activeView === item.view} onClick={() => onNavigate(item.view)} />)}
      </div>
    </nav>
  )
}

function NavItem({ label, icon: Icon, active, onClick, guideId }: { guideId?: string; label: string; icon: typeof Home; active: boolean; onClick: () => void }) {
  return <button onClick={onClick} data-guide={guideId} className={`flex min-h-12 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1 text-[11px] font-semibold leading-tight transition active:scale-95 ${active ? 'text-sage-700' : 'text-ink/65'}`} aria-current={active ? 'page' : undefined}><Icon size={20} strokeWidth={active ? 2.5 : 1.8} /><span>{label}</span></button>
}

/** kocStudio: tài khoản KOC, nút đăng bài mở KOC Studio (bài có duyệt) thay cho khung đăng bài. */
export function QuickActionSheet({ open, onClose, onUpload, onOutfit, onPoll, onKoc, onShop, onGoToLanding, kocStudio = false }: { open: boolean; onClose: () => void; onUpload: () => void; onOutfit: () => void; onPoll: () => void; onKoc: () => void; onShop?: () => void; onGoToLanding?: () => void; kocStudio?: boolean }) {
  if (!open) return null
  const actions = [
    { title: t('Thêm món đồ'), description: t('Chụp hoặc chọn ảnh trang phục'), icon: Camera, action: onUpload },
    { title: t('Tạo outfit'), description: t('Phối đồ trong phòng thử'), icon: WandSparkles, action: onOutfit },
    ...(kocStudio
      ? [{ title: t('Tạo bài KOC'), description: t('Soạn bài trong KOC Studio, Fitsy duyệt rồi đăng'), icon: MessageSquare, action: onPoll }]
      : featureEnabled('social') ? [{ title: t('Đăng bộ đồ'), description: t('Đăng ảnh hoặc tạo bình chọn'), icon: MessageSquare, action: onPoll }] : []),
    ...(featureEnabled('koc') ? [{ title: 'KOL/KOC', description: t('Xem người sáng tạo bạn theo dõi'), icon: BadgeDollarSign, action: onKoc }] : []),
    ...(onShop && featureEnabled('shop') ? [{ title: t('Cửa hàng'), description: t('Món đồ tuyển chọn trên Shopee'), icon: ShoppingBag, action: onShop }] : []),
    ...(onGoToLanding ? [{ title: t('Về trang chủ'), description: t('Quay lại trang giới thiệu & tính năng'), icon: Home, action: onGoToLanding }] : []),
  ]
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/35 p-0 backdrop-blur-sm sm:p-3 lg:items-center lg:justify-center" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-label={t('Tạo mới')} className="max-h-[calc(100dvh-1rem)] w-full overflow-y-auto rounded-t-[28px] bg-panel px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-5 shadow-2xl sm:max-w-md sm:rounded-[28px] sm:p-5" onClick={event => event.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-sage-700">{t('Tạo mới')}</p><h2 className="mt-1 font-display text-xl font-bold text-ink">{t('Bạn muốn làm gì?')}</h2></div><button onClick={onClose} className="grid size-9 place-items-center rounded-full bg-black/[0.05] text-ink/60"><X size={17} /></button></div>
        <div className="space-y-2">{actions.map(({ title, description, icon: Icon, action }) => <button key={title} onClick={() => { onClose(); action() }} className="flex w-full items-center gap-4 rounded-2xl border border-black/[0.06] bg-white/70 p-4 text-left transition hover:border-sage-300 hover:bg-sage-50"><span className="grid size-11 place-items-center rounded-2xl bg-sage-100 text-sage-700"><Icon size={19} /></span><span><span className="block text-sm font-bold text-ink">{title}</span><span className="mt-0.5 block text-xs text-ink/65">{description}</span></span></button>)}</div>
      </section>
    </div>
  )
}

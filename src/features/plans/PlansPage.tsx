import { ArrowLeft, Check, LoaderCircle, QrCode, WalletCards } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AppView } from '../../navigation'
import type { PlanSnapshot, SubscriptionPlan } from '../../types/plans'
import type { PaymentProvider } from '../../types/billing'
import { billingApi } from '../../services/billing-api'
import { tryOnApi } from '../../services/try-on-api'
import type { CreditStatus } from '../../types/fitting-room'
import { appLocale, t } from '../../i18n'

type PlansPageProps = {
  snapshot: PlanSnapshot | null
  loading: boolean
  error: string | null
  onNavigate: (view: AppView) => void
  onReload: () => void
}

const money = new Intl.NumberFormat(appLocale())

export function PlansPage({ snapshot, loading, error, onNavigate, onReload }: PlansPageProps) {
  const [checkoutKey, setCheckoutKey] = useState<string | null>(null)
  const [paymentMessage, setPaymentMessage] = useState<string | null>(null)
  const [paymentError, setPaymentError] = useState<string | null>(null)
  // Lượt tạo ảnh còn lại (dùng chung cho thử đồ và tách đồ): hiện thành thanh để người dùng biết vì sao cần nâng gói.
  const [credits, setCredits] = useState<CreditStatus | null>(null)
  useEffect(() => {
    let current = true
    tryOnApi.getCredits().then((status) => { if (current) setCredits(status) }).catch(() => undefined)
    return () => { current = false }
  }, [snapshot])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const orderId = params.get('order')
    const payment = params.get('payment')
    if (payment === 'cancelled') {
      setPaymentMessage(t('Bạn đã hủy thanh toán. Gói hiện tại không thay đổi.'))
      return
    }
    if (payment !== 'pending' || !orderId) return
    let active = true
    let attempts = 0
    setPaymentMessage(t('Đang xác nhận thanh toán…'))
    const check = async () => {
      try {
        const order = await billingApi.getOrder(orderId)
        if (!active) return
        if (order.status === 'paid') {
          setPaymentMessage(t('Thanh toán thành công. Gói của bạn đã được kích hoạt.'))
          window.history.replaceState(null, '', window.location.pathname)
          onReload()
          return
        }
        if (order.status === 'failed' || order.status === 'cancelled') {
          setPaymentMessage(null)
          setPaymentError(t('Thanh toán chưa thành công. Bạn có thể thử lại bằng VietQR hoặc MoMo.'))
          return
        }
        attempts += 1
        if (attempts < 15) window.setTimeout(check, 2000)
        else setPaymentMessage(t('Giao dịch đang được xử lý. Vui lòng tải lại trang sau ít phút.'))
      } catch (cause) {
        if (active) setPaymentError(cause instanceof Error ? cause.message : t('Không thể kiểm tra giao dịch.'))
      }
    }
    void check()
    return () => { active = false }
  }, [onReload])

  const checkout = async (planId: SubscriptionPlan['id'], provider: PaymentProvider) => {
    setPaymentError(null)
    setPaymentMessage(null)
    const key = planId + ':' + provider
    setCheckoutKey(key)
    try {
      const session = await billingApi.createCheckout(planId, provider)
      window.location.assign(session.checkoutUrl)
    } catch (cause) {
      setPaymentError(cause instanceof Error ? cause.message : t('Không thể bắt đầu thanh toán.'))
      setCheckoutKey(null)
    }
  }

  return (
    <main className="mx-auto w-full max-w-[1500px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
      <header className="flex items-center gap-3">
        <button type="button" onClick={() => onNavigate('settings')} aria-label={t('Cài đặt')} className="grid size-11 shrink-0 place-items-center rounded-full border border-black/[0.08] bg-white text-ink/60 transition hover:bg-black/5 lg:hidden"><ArrowLeft size={17}/></button>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">{t('Gói đăng ký')}</h1>
      </header>

      {loading && !snapshot ? <div className="grid min-h-72 place-items-center text-ink/50"><LoaderCircle className="animate-spin"/></div> : error && !snapshot ? (
        <div className="mt-6 rounded-3xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700"><p>{error}</p><button onClick={onReload} className="mt-4 rounded-full bg-red-600 px-4 py-2 text-xs font-bold text-white">{t('Thử lại')}</button></div>
      ) : snapshot && (
        <>
          {(paymentMessage || paymentError) && <div role="status" className={'mt-6 rounded-2xl border px-4 py-3 text-sm ' + (paymentError ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800')}>{paymentError ?? paymentMessage}</div>}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.06] bg-panel px-4 py-3 shadow-sm">
            <p className="text-sm text-ink/70">{t('Gói hiện tại:')}{' '}<strong className="text-ink">{snapshot.current.planName}</strong>{snapshot.current.unlimited && t(' · Không giới hạn')}</p>
            {credits && !credits.unlimited && (
              <div className="min-w-[220px] flex-1 sm:max-w-xs" data-testid="plan-credit-meter">
                <p className="flex justify-between text-xs font-semibold text-ink/70">
                  <span>{t('Lượt tạo ảnh còn lại')}</span>
                  <span className="text-ink">{t('{0} lượt', credits.remaining ?? 0)}</span>
                </p>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/[0.07]" role="progressbar" aria-label={t('Lượt tạo ảnh còn lại')} aria-valuemin={0} aria-valuemax={Math.max(credits.limit, credits.remaining ?? 0)} aria-valuenow={credits.remaining ?? 0}>
                  <div className={'h-full rounded-full ' + ((credits.remaining ?? 0) === 0 ? 'bg-red-500' : 'bg-ink')} style={{ width: `${credits.limit > 0 ? Math.min(100, Math.round(((credits.remaining ?? 0) / credits.limit) * 100)) : 0}%` }} />
                </div>
              </div>
            )}
          </div>
          <section className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4" aria-label={t('Các gói đăng ký')}>
            {snapshot.plans.map((plan) => <PlanCard key={plan.id} plan={plan} current={snapshot.current.planId === plan.id && !snapshot.current.unlimited} checkoutKey={checkoutKey} onCheckout={checkout}/>) }
          </section>
        </>
      )}
    </main>
  )
}

function PlanCard({ plan, current, checkoutKey, onCheckout }: { plan: SubscriptionPlan; current: boolean; checkoutKey: string | null; onCheckout: (planId: SubscriptionPlan['id'], provider: PaymentProvider) => void }) {
  return <article className={`relative flex min-h-[420px] flex-col rounded-[28px] border p-5 transition sm:p-6 ${plan.recommended ? 'border-sage-600 bg-[#17211d] text-white shadow-xl' : 'border-black/[0.07] bg-panel text-ink shadow-sm'}`}>
    {plan.recommended && <span className="absolute right-4 top-4 rounded-full bg-amber-300 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#17211d]">{t('Đề xuất')}</span>}
    <p className={`text-[11px] font-bold uppercase tracking-[0.18em] ${plan.recommended ? 'text-emerald-200' : 'text-sage-700'}`}>Fitsy {plan.name}</p>
    <p className="mt-5 font-display text-3xl font-bold">{plan.monthlyPriceVnd === 0 ? t('Miễn phí') : t('{0}đ', money.format(plan.monthlyPriceVnd))}</p>
    {plan.monthlyPriceVnd > 0 && <p className={`mt-1 text-xs ${plan.recommended ? 'text-white/65' : 'text-ink/65'}`}>{t('mỗi tháng · giá đề xuất')}</p>}
    <p className={`mt-4 min-h-12 text-sm leading-6 ${plan.recommended ? 'text-white/60' : 'text-ink/65'}`}>{t(plan.description)}</p>
    <ul className={`mt-6 space-y-3 border-t pt-5 text-sm ${plan.recommended ? 'border-white/10' : 'border-black/[0.07]'}`}>
      {plan.highlights.map(item => <li key={item} className="flex gap-2.5"><span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${plan.recommended ? 'bg-emerald-300 text-[#17211d]' : 'bg-sage-100 text-sage-800'}`}><Check size={12} strokeWidth={3}/></span><span>{t(item)}</span></li>)}
      <li className="flex gap-2.5"><span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${plan.recommended ? 'bg-emerald-300 text-[#17211d]' : 'bg-sage-100 text-sage-800'}`}><Check size={12} strokeWidth={3}/></span><span>{t('Tối đa {0} ảnh mỗi lần thử đồ: ảnh toàn thân + {1} món', plan.entitlements.selectedGarments + 1, plan.entitlements.selectedGarments)}</span></li>
    </ul>
    {plan.id === 'free' ? (
      <button type="button" disabled className={'mt-auto w-full rounded-2xl px-4 py-3 text-xs font-bold ' + (current ? 'bg-sage-100 text-sage-800' : 'bg-black/[0.06] text-ink/65')}>{current ? t('Gói hiện tại') : t('Luôn có sẵn')}</button>
    ) : (
      <div className="mt-auto space-y-2 pt-5">
        {current && <p className={'text-center text-[11px] font-bold uppercase tracking-wider ' + (plan.recommended ? 'text-emerald-200' : 'text-sage-700')}>{t('Gói hiện tại · có thể gia hạn')}</p>}
        <button type="button" disabled={checkoutKey !== null} onClick={() => onCheckout(plan.id, 'payos')} className={'flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold transition disabled:opacity-50 ' + (plan.recommended ? 'bg-white text-[#17211d] hover:bg-emerald-50' : 'bg-[#17211d] text-white hover:bg-[#24342c]')}>
          {checkoutKey === plan.id + ':payos' ? <LoaderCircle size={15} className="animate-spin"/> : <QrCode size={15}/>} VietQR
        </button>
        <button type="button" disabled={checkoutKey !== null} onClick={() => onCheckout(plan.id, 'momo')} className={'flex w-full items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-xs font-bold transition disabled:opacity-50 ' + (plan.recommended ? 'border-white/20 bg-[#a50064] text-white hover:bg-[#b3006d]' : 'border-[#a50064]/20 bg-[#a50064] text-white hover:bg-[#b3006d]')}>
          {checkoutKey === plan.id + ':momo' ? <LoaderCircle size={15} className="animate-spin"/> : <WalletCards size={15}/>} MoMo
        </button>
      </div>
    )}
  </article>
}

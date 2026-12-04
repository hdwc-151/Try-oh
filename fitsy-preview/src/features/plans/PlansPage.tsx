import { useEffect, useRef, useState } from 'react'
import type { AppView } from '../../navigation'
import type { PlanSnapshot, SubscriptionPlan } from '../../types/plans'
import type { BankTransferOrder, PaymentProvider } from '../../types/billing'
import { billingApi } from '../../services/billing-api'
import { paymentCopy } from '../../shared/account/payment-copy'
import { useWebLanguage } from '../../shared/wardrobe/use-web-language'

type PlansPageProps = {
  snapshot: PlanSnapshot | null
  loading: boolean
  error: string | null
  onNavigate: (view: AppView) => void
  onReload: () => void
}

function updateBankOrderUrl(id: string | null) {
  const url = new URL(window.location.href)
  if (id) url.searchParams.set('bankOrder', id)
  else url.searchParams.delete('bankOrder')
  window.history.replaceState(window.history.state, '', url)
}

export function PlansPage({ snapshot, loading, error, onNavigate, onReload }: PlansPageProps) {
  const { language } = useWebLanguage()
  const copy = paymentCopy[language]
  const money = (amount: number) => new Intl.NumberFormat(language, { style: 'currency', currency: 'VND' }).format(amount)
  const [selected, setSelected] = useState<SubscriptionPlan['id'] | null>(null)
  const [available, setAvailable] = useState<PaymentProvider[] | null>(null)
  const [bankOrder, setBankOrder] = useState<BankTransferOrder | null>(null)
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(false)
  const [message, setMessage] = useState('')
  const [notice, setNotice] = useState('')
  const action = useRef(false)
  const reload = useRef(onReload)
  reload.current = onReload
  const selectedPlan = snapshot?.plans.find(plan => plan.id === selected)

  useEffect(() => {
    let active = true
    void billingApi.providers().then(data => {
      if (active) setAvailable(data.providers.filter(provider => provider.available).map(provider => provider.id))
    }).catch(() => { if (active) setAvailable([]) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const bankOrderId = params.get('bankOrder')
    const legacyOrder = params.get('order')
    let active = true
    let timer: number | undefined
    let attempts = 0
    if (bankOrderId) void billingApi.getOrder(bankOrderId).then(data => {
      if (!active || data.provider !== 'bank_transfer' || !data.providerOrderId) return
      setSelected(data.planId)
      setBankOrder({ ...data, reference: data.providerOrderId, bankTransfer: data.bankTransfer ?? null, createdAt: '' })
      if (data.status === 'paid') reload.current()
    }).catch(() => { if (active) setNotice(copy.checkError) })
    else if (params.get('payment') === 'cancelled') setMessage(copy.ended)
    else if (legacyOrder && params.get('payment') === 'pending') {
      const check = async () => {
        try {
          const order = await billingApi.getOrder(legacyOrder)
          if (!active) return
          if (order.status === 'paid') {
            setMessage(copy.paid)
            reload.current()
          } else if (order.status !== 'pending') setMessage(copy.ended)
          else if (++attempts < 15) timer = window.setTimeout(check, 2000)
        } catch { if (active) setNotice(copy.checkError) }
      }
      setMessage(copy.awaiting)
      void check()
    }
    return () => { active = false; if (timer !== undefined) window.clearTimeout(timer) }
  }, [copy.awaiting, copy.checkError, copy.ended, copy.paid])

  async function checkout(plan: SubscriptionPlan, provider: PaymentProvider) {
    if (action.current || plan.id === 'free') return
    action.current = true
    setBusy(true)
    setNotice('')
    try {
      if (provider === 'bank_transfer') {
        const order = await billingApi.createBankTransfer(plan.id)
        setBankOrder(order)
        updateBankOrderUrl(order.id)
      } else {
        const result = await billingApi.createCheckout(plan.id, provider)
        window.location.assign(result.checkoutUrl)
      }
    } catch (cause) {
      setNotice(language === 'vi' && cause instanceof Error ? cause.message : copy.createError)
    } finally { action.current = false; setBusy(false) }
  }

  async function refreshTransfer() {
    if (!bankOrder || checking) return
    setChecking(true)
    setNotice('')
    try {
      const result = await billingApi.getOrder(bankOrder.id)
      setBankOrder(current => current?.id === result.id ? { ...current, status: result.status } : current)
      if (result.status === 'paid') reload.current()
    } catch { setNotice(copy.checkError) }
    finally { setChecking(false) }
  }

  const methodNames: Record<PaymentProvider, string> = { bank_transfer: copy.direct, payos: 'VietQR', momo: 'MoMo' }
  const bank = bankOrder?.bankTransfer
  return <main lang={language} className="mx-auto w-full max-w-6xl space-y-5 px-4 py-6 sm:px-7">
    <button type="button" onClick={() => onNavigate('settings')} className="min-h-11 text-sm font-semibold text-ink underline">{copy.back}</button>
    <h1 className="font-display text-3xl font-bold text-ink">{copy.title}</h1>
    {loading && !snapshot && <p role="status" className="animate-pulse text-ink/75">{copy.title}…</p>}
    {error && !snapshot && <p role="alert">{error}</p>}
    {snapshot && <>
      <p className="text-sm text-ink/75">{copy.current} · <strong>{snapshot.current.planName}</strong></p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[...snapshot.plans].sort((a, b) => a.monthlyPriceVnd - b.monthlyPriceVnd).map(plan => (
          <article key={plan.id} className={`flex min-w-0 flex-col gap-3 rounded-2xl border bg-panel p-4 text-ink ${selected === plan.id ? 'border-sage-700 ring-1 ring-sage-700' : 'border-ink/15'}`}>
            <h2 className="text-lg font-bold">{plan.name}</h2>
            <p className="text-xl font-semibold tabular-nums">{plan.monthlyPriceVnd ? money(plan.monthlyPriceVnd) : copy.free}</p>
            {plan.monthlyPriceVnd > 0 && <p className="text-xs text-ink/75">{copy.duration}</p>}
            <ul className="space-y-1 text-xs text-ink/80">
              <li>{copy.pictures} · {plan.entitlements.imageCredits}</li>
              <li>{copy.wardrobe} · {plan.entitlements.wardrobeItems}</li>
              <li>{copy.outfits} · {plan.entitlements.savedOutfits}</li>
            </ul>
            <button type="button" aria-pressed={selected === plan.id} aria-label={copy.select + ' ' + plan.name}
              disabled={busy} onClick={() => { setSelected(plan.id); setNotice('') }}
              className="mt-auto min-h-11 rounded-xl border border-ink/20 px-3 text-sm font-semibold disabled:opacity-50">
              {copy.select}
            </button>
          </article>
        ))}
      </div>
      {selectedPlan?.id === 'free' && <p className="text-sm text-ink/80">{copy.freeHint}</p>}
      {selectedPlan && selectedPlan.id !== 'free' && <section className="space-y-3 rounded-2xl border border-ink/15 bg-panel p-4 text-ink">
        <h2 className="font-semibold">{copy.methods} · {selectedPlan.name}</h2>
        <div className="flex flex-wrap gap-2">
          {available?.map(provider => <button key={provider} type="button" disabled={busy}
            onClick={() => void checkout(selectedPlan, provider)}
            className="min-h-11 rounded-xl border border-ink/20 px-4 text-sm font-semibold disabled:opacity-50">{methodNames[provider]}</button>)}
        </div>
        {available?.length === 0 && <p className="text-sm">{copy.noMethods}</p>}
      </section>}
    </>}
    {bankOrder && <section aria-label={copy.direct} className="space-y-4 rounded-2xl border border-ink/15 bg-panel p-4 text-ink">
      <h2 className="font-bold">{copy.direct} · {bankOrder.planId.toUpperCase()}</h2>
      <p role="status" className="text-sm font-semibold">{bankOrder.status === 'paid' ? copy.paid : bankOrder.status === 'pending' ? copy.awaiting : copy.ended}</p>
      {bank && bankOrder.status === 'pending' && <>
        <p className="text-sm text-ink/80">{copy.instructions}</p>
        <dl className="space-y-1 text-sm">
          {([
            [copy.bank, bank.bankName, false], [copy.holder, bank.accountName, false], [copy.number, bank.accountNumber, true],
            [copy.amount, money(bankOrder.amountVnd), true, String(bankOrder.amountVnd)], [copy.reference, bankOrder.reference, true],
          ] as const).map(([label, value, canCopy, raw]) => <div key={label} className="flex flex-wrap items-center gap-x-2 border-b border-ink/10 py-1">
            <dt className="font-semibold">{label}</dt><dd className="break-all select-all tabular-nums">{value}</dd>
            {canCopy && <button className="ml-auto min-h-11 px-2 text-xs font-semibold underline" type="button"
              aria-label={copy.copy + ' ' + label} onClick={async () => {
                try { await navigator.clipboard.writeText(raw ?? value); setNotice(copy.copied) }
                catch { setNotice(copy.copyFailed) }
              }}>{copy.copy}</button>}
          </div>)}
        </dl>
      </>}
      <div className="flex flex-wrap gap-3 text-sm font-semibold">
        {bankOrder.status === 'pending' && <button type="button" className="min-h-11 rounded-xl bg-sage-800 px-4 text-white" disabled={checking}
          onClick={() => void refreshTransfer()}>{copy.refresh}{checking ? '…' : ''}</button>}
        <button type="button" className="min-h-11 underline" onClick={() => { setBankOrder(null); updateBankOrderUrl(null) }}>{copy.dismiss}</button>
      </div>
    </section>}
    {(notice || message) && <p role="status" className="text-sm text-ink">{notice || message}</p>}
    <button type="button" onClick={() => onNavigate('settings')} className="min-h-11 text-sm font-semibold text-ink underline">{copy.support}</button>
  </main>
}

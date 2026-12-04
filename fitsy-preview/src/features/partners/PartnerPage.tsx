import { useId, useState } from 'react'
import { policyCopy, policyPath } from '../../shared/account/policy-catalog'
import { useWebLanguage } from '../../shared/wardrobe/use-web-language'
import { LanguageFooter } from '../settings/LanguageFooter'
import { calculateCampaign, campaignFields, emptyCampaign, type CampaignField, type CampaignInput } from './campaign-economics'
import { campaignSignals, partnerCopy } from './partner-copy'

const fields = Object.keys(campaignFields) as CampaignField[]
const actionClass = 'min-h-11 rounded-xl border border-ink/20 px-3 text-sm font-medium aria-pressed:border-sage-700 aria-pressed:bg-sage-500/15'
type Scenario = 'current' | 'alternative'

export function PartnerPage() {
  const { language } = useWebLanguage()
  const copy = partnerCopy[language]
  const links = policyCopy[language]
  const hintId = useId()
  const [learning, setLearning] = useState<'start' | 'adapt'>('start')
  const [signal, setSignal] = useState<typeof campaignSignals[number]>('reach')
  const [active, setActive] = useState<Scenario>('current')
  const [drafts, setDrafts] = useState<Record<Scenario, CampaignInput>>({ current: emptyCampaign, alternative: emptyCampaign })
  const money = new Intl.NumberFormat(language, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 })
  const count = new Intl.NumberFormat(language)
  return (
    <main lang={language} className="mx-auto max-w-4xl space-y-6 px-4 py-6 text-ink sm:px-8 sm:py-10">
      <nav className="flex flex-wrap gap-4 text-sm font-semibold underline underline-offset-4">
        <a className="inline-flex min-h-11 items-center" href="/">{links.home}</a>
        <a className="inline-flex min-h-11 items-center" href={policyPath + '?muc=partners'}>{links.readMore}</a>
      </nav>
      <header className="space-y-2">
        <h1 className="font-display text-3xl font-bold">{copy.heading}</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink/75">{copy.lead}</p>
      </header>
      <section className="space-y-3 rounded-2xl border border-ink/15 bg-panel p-4 sm:p-5">
        <h2 className="text-lg font-bold">{copy.steps}</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={learning === 'start'} onClick={() => setLearning('start')} className={actionClass}>{copy.start}</button>
          <button type="button" aria-pressed={learning === 'adapt'} onClick={() => setLearning('adapt')} className={actionClass}>{copy.adapt}</button>
        </div>
        <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-ink/80">
          {(learning === 'start' ? copy.startSteps : copy.adaptSteps).map(step => <li key={step}>{step}</li>)}
        </ol>
        {learning === 'adapt' && <div className="space-y-2 border-t border-ink/15 pt-3">
          <h3 className="text-sm font-semibold">{copy.diagnosis}</h3>
          <div role="group" aria-label={copy.diagnosis} className="flex flex-wrap gap-2">
            {campaignSignals.map(item => <button key={item} type="button" aria-pressed={signal === item}
              onClick={() => setSignal(item)} className={actionClass}>{copy.signals[item].label}</button>)}
          </div>
          <p aria-live="polite" className="text-sm leading-relaxed text-ink/80">{copy.signals[signal].action}</p>
        </div>}
      </section>

      <section className="space-y-4 rounded-2xl border border-ink/15 bg-panel p-4 sm:p-5">
        <h2 className="text-lg font-bold">{copy.calculator}</h2>
        <p className="text-sm text-ink/75">{copy.inputHint}</p>
        <div className="flex flex-wrap items-center gap-2">
          {(['current', 'alternative'] as const).map(scenario => <button key={scenario} type="button"
            className={actionClass} aria-pressed={active === scenario} onClick={() => setActive(scenario)}>{copy[scenario]}</button>)}
          {active === 'alternative' && <button type="button" className={actionClass}
            onClick={() => setDrafts(previous => ({ ...previous, alternative: { ...previous.current } }))}>{copy.copyCurrent}</button>}
        </div>
        <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <legend className="sr-only">{copy[active]}</legend>
          {fields.map(field => <label key={field} className="grid gap-1 text-sm font-medium">
            {copy.fields[field]}
            <input type="number" min={0} max={campaignFields[field].max} step={campaignFields[field].step}
              inputMode={campaignFields[field].step === 1 ? 'numeric' : 'decimal'}
              aria-describedby={field === 'returnLoss' ? hintId + '-return' : field === 'fixedCost' ? hintId + '-fixed' : undefined}
              value={drafts[active][field]}
              onChange={event => {
                const value = event.currentTarget.value
                setDrafts(previous => ({ ...previous, [active]: { ...previous[active], [field]: value } }))
              }}
              className="min-h-11 min-w-0 rounded-xl border border-ink/20 bg-canvas px-3 text-ink" />
          </label>)}
        </fieldset>
        <p id={hintId + '-return'} className="text-xs leading-relaxed text-ink/75">{copy.returnHint}</p>
        <p id={hintId + '-fixed'} className="text-xs leading-relaxed text-ink/75">{copy.fixedHint}</p>

        <div className="grid gap-3 sm:grid-cols-2" aria-live="polite">
          {(['current', 'alternative'] as const).map(scenario => {
            const result = calculateCampaign(drafts[scenario])
            return <article key={scenario} className="space-y-2 rounded-xl border border-ink/15 bg-canvas p-3 text-sm">
              <h3 className="font-semibold">{copy[scenario]}</h3>
              {result ? <>
                <dl className="space-y-2">
                  <div><dt className="text-ink/70">{copy.perOrder}</dt><dd className="font-semibold tabular-nums">{money.format(result.perOrder)}</dd></div>
                  <div><dt className="text-ink/70">{copy.period}</dt><dd className="font-semibold tabular-nums">{money.format(result.period)}</dd></div>
                  <div><dt className="text-ink/70">{copy.breakEven}</dt><dd className="font-semibold tabular-nums">{result.breakEven === null ? copy.none : count.format(result.breakEven)}</dd></div>
                </dl>
                {result.lossAtCurrentVolume && <p className="font-semibold text-red-700 dark:text-red-300">{copy.loss}</p>}
              </> : <p className="text-ink/75">{copy.complete}</p>}
            </article>
          })}
        </div>
        <p className="text-xs leading-relaxed text-ink/75">{copy.estimation}</p>
      </section>
      <p className="max-w-2xl border-t border-ink/15 pt-4 text-sm leading-relaxed text-ink/80">{copy.story}</p>
      <LanguageFooter />
    </main>
  )
}

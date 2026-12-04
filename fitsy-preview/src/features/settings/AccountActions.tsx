import { useId, useRef, useState } from 'react'
import { accountCopy, deletePhraseMatches, supportContacts, supportTopics, type SupportTopic } from '../../shared/account/account-copy'
import { useWebLanguage } from '../../shared/wardrobe/use-web-language'

const summaryClass = 'cursor-pointer px-4 py-3 text-sm font-semibold marker:text-ink/65'
const buttonClass = 'inline-flex min-h-11 items-center rounded-xl border border-ink/20 px-3 text-sm font-semibold disabled:opacity-50'

export function SupportPanel() {
  const { language } = useWebLanguage()
  const copy = accountCopy[language]
  const id = useId()
  const [topic, setTopic] = useState<SupportTopic>('account')
  const [details, setDetails] = useState('')
  const [notice, setNotice] = useState('')
  return <details className="rounded-xl border border-ink/15 bg-panel" lang={language}>
    <summary className={summaryClass}>{copy.support}</summary>
    <div className="space-y-3 border-t border-ink/10 p-4 text-sm">
      <dl className="grid grid-cols-2 gap-2">
        <div><dt className="font-semibold">{copy.email}</dt><dd>{supportContacts.email}</dd></div>
        <div><dt className="font-semibold">{copy.phone}</dt><dd>{supportContacts.phone}</dd></div>
      </dl>
      <label className="block font-semibold" htmlFor={id}>{copy.topic}</label>
      <select id={id} value={topic} onChange={event => { setTopic(event.target.value as SupportTopic); setNotice('') }}
        className="min-h-11 w-full rounded-lg border border-ink/20 bg-panel px-3 text-ink sm:max-w-xs">
        {supportTopics.map(value => <option key={value} value={value}>{copy.topics[value]}</option>)}
      </select>
      <p className="text-ink/80">{copy.advice[topic]}</p>
      <label className="block font-semibold" htmlFor={id + '-details'}>{copy.draft}</label>
      <textarea id={id + '-details'} value={details} onChange={event => { setDetails(event.target.value); setNotice('') }} maxLength={500}
        className="min-h-24 w-full rounded-lg border border-ink/20 bg-panel p-3 text-ink" />
      <button type="button" className={buttonClass} disabled={!details.trim()} onClick={async () => {
        try {
          await navigator.clipboard.writeText(copy.topics[topic] + '\n' + details.trim())
          setNotice(copy.copied)
        } catch { setNotice(copy.copyFailed) }
      }}>{copy.copy}</button>
      {notice && <p role="status">{notice}</p>}
    </div>
  </details>
}

export function DeleteAccountPanel({ onDelete }: { onDelete: () => Promise<void> }) {
  const { language } = useWebLanguage()
  const copy = accountCopy[language]
  const id = useId()
  const running = useRef(false)
  const [step, setStep] = useState(1)
  const [phrase, setPhrase] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const reset = () => { setPhrase(''); setStep(1); setError(false) }
  const requestDeletion = async () => {
    if (running.current || step !== 2 || !deletePhraseMatches(phrase, copy.phrase)) return
    running.current = true
    setPending(true)
    setError(false)
    try { await onDelete() }
    catch { setError(true) }
    finally { running.current = false; setPending(false) }
  }
  return <details className="rounded-xl border border-ink/15 bg-panel" lang={language}
    onToggle={event => { if (!event.currentTarget.open && !running.current) reset() }}>
    <summary className={summaryClass + ' text-red-700 dark:text-red-300'}>{copy.delete}</summary>
    <div className="space-y-3 border-t border-ink/10 p-4 text-sm">
      <p id={id + '-warning'} className="rounded-lg bg-red-50 p-3 text-red-900 dark:bg-red-950 dark:text-red-100">{copy.warning}</p>
      {step === 1
        ? <button type="button" className={buttonClass} aria-describedby={id + '-warning'}
            onClick={() => setStep(2)}>{copy.proceed}</button>
        : <div className="flex flex-wrap items-end gap-2">
            <label className="block text-sm font-semibold">
              {copy.enter}
              <input aria-describedby={id + '-warning'} autoComplete="off" value={phrase} disabled={pending}
                onChange={event => setPhrase(event.target.value)}
                className="mt-1 block min-h-11 w-full rounded-lg border border-ink/25 bg-panel px-3" />
            </label>
            <button type="button" className="min-h-11 rounded-xl bg-red-700 px-3 text-sm font-semibold text-white disabled:opacity-50"
              disabled={pending || !deletePhraseMatches(phrase, copy.phrase)} onClick={() => void requestDeletion()}>
              {pending ? copy.pending : copy.confirm}
            </button>
            <button type="button" className={buttonClass} disabled={pending} onClick={reset}>{copy.cancel}</button>
          </div>}
      {error && <p role="alert" className="text-red-700 dark:text-red-300">{copy.failed}</p>}
    </div>
  </details>
}

import { isPolicyTopic, partnerPath, policyCopy, policyTopics } from '../../shared/account/policy-catalog'
import { useWebLanguage } from '../../shared/wardrobe/use-web-language'
import { LanguageFooter } from './LanguageFooter'

export function PublicPoliciesPage() {
  const { language } = useWebLanguage()
  const copy = policyCopy[language]
  const section = new URLSearchParams(window.location.search).get('muc')
  return (
    <main lang={language} className="mx-auto max-w-3xl space-y-6 px-4 py-6 text-ink sm:px-8 sm:py-10">
      <a href="/" className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">{copy.home}</a>
      <header className="space-y-2">
        <h1 className="font-display text-3xl font-bold">{copy.title}</h1>
        <p className="text-sm leading-relaxed text-ink/75">{copy.intro}</p>
      </header>
      <div className="space-y-3">
        {policyTopics.map(topic => (
          <details key={topic} open={isPolicyTopic(section) && section === topic ? true : undefined} className="rounded-xl border border-ink/15 bg-panel">
            <summary className="cursor-pointer px-4 py-3 font-semibold">{copy.topics[topic].title}</summary>
            <div className="space-y-3 border-t border-ink/10 p-4 text-sm leading-relaxed text-ink/80">
              {copy.topics[topic].points.map(point => <p key={point}>{point}</p>)}
              {topic === 'partners' && <a className="inline-flex min-h-11 items-center font-semibold underline" href={partnerPath}>{copy.partners}</a>}
            </div>
          </details>
        ))}
      </div>
      <LanguageFooter />
    </main>
  )
}

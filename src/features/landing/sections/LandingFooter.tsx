import type { ReactNode } from 'react'
import { BlindsToggle } from '../../../shared/components/BlindsToggle'
import { privacyUrl, supportEmail, termsUrl } from '../../../lib/support-links'
import { landingLanguages, type LandingCopy, type LandingLanguage } from '../landing-copy'
import { Wordmark } from './parts'

type LandingFooterProps = {
  copy: LandingCopy['footer']
  language: LandingLanguage
  night: boolean
  onLanguage: (language: LandingLanguage) => void
  onNight: (night: boolean) => void
  onContact: () => void
  /** Không có khi khách đã đăng nhập. */
  onLogin?: () => void
}

export function LandingFooter({ copy, language, night, onLanguage, onNight, onContact, onLogin }: LandingFooterProps) {
  return (
    <footer id="page-footer" className="fx-footer">
      <div>
        <Wordmark />
        <div className="fx-footer-links">
          {onLogin && <button type="button" className="fx-link" onClick={onLogin}>{copy.login}</button>}
          {privacyUrl && <ExternalLink href={privacyUrl}>{copy.privacy}</ExternalLink>}
          {termsUrl && <ExternalLink href={termsUrl}>{copy.terms}</ExternalLink>}
          <button type="button" className="fx-link" onClick={onContact}>{copy.contact}</button>
          {supportEmail && <a className="fx-link" href={`mailto:${supportEmail}`}>{supportEmail}</a>}
        </div>
        <div className="fx-footer-settings">
          <select aria-label={copy.language} value={language} onChange={event => onLanguage(event.target.value as LandingLanguage)}>
            {Object.entries(landingLanguages).map(([value, label]) => <option key={value} value={value} lang={value}>{label}</option>)}
          </select>
          <BlindsToggle label={copy.theme} lightLabel={copy.lightMode} darkLabel={copy.darkMode} night={night} onToggle={() => onNight(!night)} />
        </div>
        <p>© {new Date().getFullYear()} Try-oh</p>
      </div>
    </footer>
  )
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return <a className="fx-link" href={href} target="_blank" rel="noopener noreferrer">{children}</a>
}

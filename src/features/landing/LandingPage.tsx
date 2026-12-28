import { Fragment, useCallback, useRef, useState } from 'react'
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import './landing.css'
import type { AuthUser } from '../../types/auth'
import type { AppView } from '../../navigation'
import { appLanguage, setAppLanguage } from '../../i18n'
import { initialDarkMode, saveDarkMode } from '../../lib/theme'
import { SupportDialog } from '../support/SupportDialog'
import { landingCopy } from './landing-copy'
import { useLandingMode } from './motion'
import { savePendingLook } from './pending-look'
import { FriendsSection } from './sections/FriendsSection'
import { HeroSection } from './sections/HeroSection'
import { LandingFooter } from './sections/LandingFooter'
import { TryOnSection } from './sections/TryOnSection'
import { WardrobeSection } from './sections/WardrobeSection'
import { WeatherSection } from './sections/WeatherSection'

type LandingPageProps = {
  onOpenAuth: (mode?: 'login' | 'register') => void
  currentUser?: AuthUser | null
  onGoToApp?: (view?: AppView) => void
}

export function LandingPage({ onOpenAuth, currentUser, onGoToApp }: LandingPageProps) {
  const language = appLanguage()
  const copy = landingCopy[language]
  const { mode, fail } = useLandingMode()
  const [night, setNight] = useState(initialDarkMode)
  const [supportOpen, setSupportOpen] = useState(false)
  const pickedLook = useRef<number | null>(null)
  const closeSupport = useCallback(() => setSupportOpen(false), [])

  const enter = () => {
    // Khách đã tự chọn một bộ thì nhớ lại, vào app sẽ đề nghị thêm các món của bộ đó vào tủ đồ.
    if (pickedLook.current !== null) savePendingLook(pickedLook.current)
    if (currentUser) onGoToApp?.('fitting')
    else onOpenAuth('register')
  }
  const section = { copy, mode, night, onFail: fail }

  return (
    <div lang={language} data-night={night} data-mode={mode} className="fitsy-landing">
      {/* Đổi chế độ thì dựng lại từ đầu: các phần ghi thẳng style theo khung hình, không để sót lại từ chế độ cũ. */}
      <Fragment key={mode}>
        <HeroSection {...section} onEnter={enter} />
        <main>
          <WardrobeSection {...section} />
          <WeatherSection copy={copy} mode={mode} />
          <TryOnSection {...section} onPick={look => { pickedLook.current = look }} />
          <FriendsSection {...section} onEnter={enter} />
        </main>
      </Fragment>
      <LandingFooter copy={copy.footer} language={language} night={night} onLanguage={setAppLanguage}
        onNight={next => { saveDarkMode(next); setNight(next) }}
        onContact={() => setSupportOpen(true)} onLogin={currentUser ? undefined : () => onOpenAuth('login')} />
      <SupportDialog open={supportOpen} night={night} onClose={closeSupport} />
    </div>
  )
}

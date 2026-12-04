import { useEffect, useState } from 'react'
import { readWebWardrobeLanguage, webWardrobeLanguageKey } from '../../shared/wardrobe/ui-language'
import { landingCopy } from './landing-copy'

export function useLandingLanguage() {
  const [language, setLanguage] = useState(readWebWardrobeLanguage)

  useEffect(() => {
    const root = document.documentElement
    const previous = root.lang
    root.lang = language
    try { window.localStorage.setItem(webWardrobeLanguageKey, language) } catch {}
    return () => { root.lang = previous }
  }, [language])

  return { language, copy: landingCopy[language], setLanguage }
}

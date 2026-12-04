import { useEffect } from 'react'
import { useWebLanguage } from '../../shared/wardrobe/use-web-language'
import { landingCopy } from './landing-copy'

export function useLandingLanguage() {
  const { language, setLanguage } = useWebLanguage()

  useEffect(() => {
    const root = document.documentElement
    const previous = root.lang
    root.lang = language
    return () => { root.lang = previous }
  }, [language])

  return { language, copy: landingCopy[language], setLanguage }
}

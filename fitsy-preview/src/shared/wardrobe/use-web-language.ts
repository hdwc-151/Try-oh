import { useSyncExternalStore } from 'react'
import { readWebWardrobeLanguage, webWardrobeLanguageKey, type WardrobeLanguage } from './ui-language'

const listeners = new Set<() => void>()
let sessionLanguage: WardrobeLanguage | undefined

const read = () => sessionLanguage ?? readWebWardrobeLanguage()

function subscribe(listener: () => void) {
  listeners.add(listener)
  const storage = (event: StorageEvent) => {
    if (event.key === webWardrobeLanguageKey || event.key === null) {
      sessionLanguage = undefined
      listener()
    }
  }
  window.addEventListener('storage', storage)
  return () => { listeners.delete(listener); window.removeEventListener('storage', storage) }
}

function setLanguage(language: WardrobeLanguage) {
  try {
    window.localStorage.setItem(webWardrobeLanguageKey, language)
    sessionLanguage = undefined
  } catch { sessionLanguage = language }
  listeners.forEach(listener => listener())
}

export function useWebLanguage() {
  return { language: useSyncExternalStore(subscribe, read, readWebWardrobeLanguage), setLanguage }
}

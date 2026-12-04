import { isWardrobeLanguage, languageUi, wardrobeLanguages } from '../../shared/wardrobe/ui-language'
import { useWebLanguage } from '../../shared/wardrobe/use-web-language'

export function LanguageFooter() {
  const { language, setLanguage } = useWebLanguage()
  return (
    <footer lang={language} className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-ink/15 px-1 py-4">
      <label htmlFor="settings-language" className="text-sm font-semibold">{languageUi[language].language}</label>
      <select id="settings-language" value={language} className="min-h-11 max-w-full rounded-lg border border-ink/20 bg-panel px-3 text-sm text-ink"
        onChange={event => {
          if (isWardrobeLanguage(event.target.value)) setLanguage(event.target.value)
        }}>
        {Object.entries(wardrobeLanguages).map(([value, label]) => <option key={value} value={value} lang={value}>{label}</option>)}
      </select>
    </footer>
  )
}

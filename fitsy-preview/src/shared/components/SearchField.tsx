import { Search, X } from 'lucide-react'
import { useRef } from 'react'
import { MAX_CLOSET_QUERY_LENGTH } from '../../../server/closet-search/match'

export function SearchField({ label, placeholder, value, onChange, clearLabel = 'Xóa từ khóa' }: {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  clearLabel?: string
}) {
  const input = useRef<HTMLInputElement>(null)

  function clear() {
    onChange('')
    input.current?.focus()
  }

  return (
    <div role="search" aria-label={label} className="relative min-w-0">
      <Search aria-hidden="true" size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/55" />
      <input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        maxLength={MAX_CLOSET_QUERY_LENGTH}
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Escape' && value) { event.stopPropagation(); clear() }
        }}
        className="min-h-11 w-full min-w-0 rounded-2xl border border-black/15 bg-white py-2 pl-10 pr-12 text-base text-ink placeholder:text-ink/55 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sage-700 sm:text-sm [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" aria-label={clearLabel} onClick={clear}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-2xl text-ink/65 hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-sage-700">
          <X aria-hidden="true" size={18} />
        </button>
      )}
    </div>
  )
}

import { useSyncExternalStore } from 'react'

const queries = ['(min-width: 640px)', '(pointer: fine)', '(prefers-reduced-motion: reduce)'] as const
const matches = (query: string) => typeof window !== 'undefined' && window.matchMedia?.(query).matches

function readLayout() {
  return queries.reduce((flags, query, index) => matches(query) ? flags | (1 << index) : flags, 0)
}

function subscribe(notify: () => void) {
  const lists = typeof window.matchMedia === 'function' ? queries.map(query => window.matchMedia(query)) : []
  lists.forEach(list => list.addEventListener('change', notify))
  return () => lists.forEach(list => list.removeEventListener('change', notify))
}

export function useAdaptiveLayout() {
  const flags = useSyncExternalStore(subscribe, readLayout, () => 0)
  return { compact: !(flags & 1), finePointer: Boolean(flags & 2), reducedMotion: Boolean(flags & 4) }
}

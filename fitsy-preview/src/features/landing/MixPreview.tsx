import { useState } from 'react'
import { Lock, Shuffle, Unlock } from 'lucide-react'
import { STARTER_CLOSET_ITEMS } from '../../../server/starter/catalog'
import { evaluateOutfit } from '../../../server/starter/engine'
import { nextStarterOutfit } from '../../../server/starter/nextStarterOutfit'
import { mixKey, mixModes, scoreCreativeMix, type MixMode } from '../../../server/starter/creative-score'
import type { WardrobeItem } from '../../../server/starter/types'
import { useAdaptiveLayout } from '../../shared/hooks/useAdaptiveLayout'
import { defaultMixMode, starterPieceName, wardrobeMixCopy, wardrobeScoreFormat } from '../../shared/wardrobe/mix-copy'
import type { LandingCopy, LandingLanguage } from './landing-copy'

const slots = ['top', 'bottom', 'shoes'] as const
type Slot = typeof slots[number]
const catalog = STARTER_CLOSET_ITEMS.filter(item => slots.some(slot => slot === item.category))
const initial = slots.map(slot => catalog.find(item => item.category === slot)!)
const dragType = 'application/x-fitsy-piece'

const pieceImages: Record<string, string> = {
  'starter-white-tee': '/showcase/white-tee.webp',
  'starter-beige-polo': '/showcase/runway/items/03-polo.webp',
  'starter-blue-jeans': '/showcase/runway/items/10-jeans.webp',
  'starter-white-sneakers': '/showcase/sneakers.webp',
}

function PieceVisual({ piece, small = false }: { piece: WardrobeItem; small?: boolean }) {
  const image = pieceImages[piece.id]
  const size = small ? 'size-10' : 'h-20 w-full'
  if (image) return <img src={image} alt="" draggable={false} loading="lazy" className={`${size} shrink-0 rounded-lg bg-[#f6f4ef] object-contain p-1`} />
  return <span aria-hidden="true" className={`${size} shrink-0 rounded-lg border border-black/15`} style={{ backgroundColor: piece.dominantHex }} />
}

export function MixPreview({ copy, language }: { copy: LandingCopy; language: LandingLanguage }) {
  const { finePointer } = useAdaptiveLayout()
  const [outfit, setOutfit] = useState<readonly WardrobeItem[]>(initial)
  const [previous, setPrevious] = useState<readonly WardrobeItem[] | null>(null)
  const [locked, setLocked] = useState<ReadonlySet<Slot>>(() => new Set())
  const [recent, setRecent] = useState<string[]>([])
  const [mode, setMode] = useState<MixMode>(defaultMixMode)
  const [dragging, setDragging] = useState<Slot | null>(null)
  const [notice, setNotice] = useState('')
  const evaluation = evaluateOutfit([...outfit])
  const score = scoreCreativeMix(evaluation.score, outfit, previous ?? outfit, mode, recent)
  const overall = evaluation.vetoed ? 0 : (previous ? score.score : score.harmony)
  const format = wardrobeScoreFormat(language)
  const scoringCopy = wardrobeMixCopy[language]
  const name = (piece: WardrobeItem) => starterPieceName(piece, language)

  function choose(next: readonly WardrobeItem[]) {
    setPrevious(outfit)
    setRecent(current => [...current, mixKey(outfit)].slice(-8))
    setOutfit(next)
    setNotice('')
  }

  function choosePiece(piece: WardrobeItem) {
    if (locked.has(piece.category as Slot)) { setNotice(copy.locked); return }
    if (outfit.some(item => item.id === piece.id)) return
    choose(outfit.map(item => item.category === piece.category ? piece : item))
  }

  function suggest() {
    const next = nextStarterOutfit(catalog, outfit, locked, undefined, undefined, { mode, recent })
    if (next) choose(next)
    else setNotice(copy.noAlternative)
  }

  function toggleLock(slot: Slot) {
    setLocked(current => {
      const next = new Set(current)
      if (next.has(slot)) next.delete(slot)
      else next.add(slot)
      return next
    })
    setNotice('')
  }

  return (
    <section id="mix-preview" aria-labelledby="mix-title" className="relative z-10 px-4 py-10 sm:px-6 sm:py-16">
      <div className="mx-auto max-w-6xl space-y-5">
        <header>
          <h2 id="mix-title" className="text-balance font-display text-2xl font-bold tracking-tight sm:text-3xl">{copy.mixTitle}</h2>
          <p className="mt-2 max-w-prose text-base leading-relaxed [color:var(--fitsy-muted)]">{finePointer ? copy.mixHint : copy.mixHintTouch}</p>
        </header>

        <div className="grid items-start gap-4 lg:grid-cols-[1fr_1.1fr]">
          <div className="min-w-0 rounded-2xl border p-4 [border-color:var(--fitsy-line)] [background:var(--fitsy-surface)]">
            <h3 className="mb-3 text-base font-semibold">{copy.closet}</h3>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {catalog.map(piece => {
                const isSelected = outfit.some(item => item.id === piece.id)
                const isLocked = locked.has(piece.category as Slot)
                return (
                  <li key={piece.id} className="min-w-0">
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      aria-disabled={isLocked}
                      draggable={finePointer && !isLocked}
                      onDragStart={event => {
                        event.dataTransfer.setData(dragType, piece.id)
                        event.dataTransfer.effectAllowed = 'copy'
                        setDragging(piece.category as Slot)
                      }}
                      onDragEnd={() => setDragging(null)}
                      onClick={() => choosePiece(piece)}
                      className={`flex min-h-[52px] w-full items-center gap-2 rounded-xl border p-1.5 text-left text-sm [overflow-wrap:anywhere] ${isSelected ? '[border-color:var(--fitsy-accent)] [background:var(--fitsy-accent-bg)]' : '[border-color:var(--fitsy-line)] [background:var(--fitsy-raised)]'} ${isLocked ? 'opacity-70' : finePointer ? 'cursor-grab active:cursor-grabbing' : ''}`}
                    >
                      <PieceVisual piece={piece} small />
                      <span>{name(piece)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>

          <div className="min-w-0 rounded-2xl border p-4 [border-color:var(--fitsy-line)] [background:var(--fitsy-surface)]">
            <h3 className="mb-3 text-base font-semibold">{copy.board}</h3>
            <div className="grid grid-cols-3 gap-2">
              {slots.map(slot => {
                const piece = outfit.find(item => item.category === slot)!
                const held = locked.has(slot)
                return (
                  <div
                    key={slot}
                    data-mix-slot={slot}
                    onDragOver={event => {
                      if (event.dataTransfer.types.includes(dragType)) event.preventDefault()
                    }}
                    onDrop={event => {
                      if (!event.dataTransfer.types.includes(dragType)) return
                      event.preventDefault()
                      setDragging(null)
                      const item = catalog.find(piece => piece.id === event.dataTransfer.getData(dragType))
                      if (!item || item.category !== slot) { setNotice(copy.wrongSlot); return }
                      choosePiece(item)
                    }}
                    className={`flex min-w-0 flex-col gap-1.5 rounded-xl border p-2 [overflow-wrap:anywhere] ${dragging === slot && !held ? 'border-dashed [border-color:var(--fitsy-accent)] [background:var(--fitsy-accent-bg)]' : '[border-color:var(--fitsy-line)] [background:var(--fitsy-raised)]'}`}
                  >
                    <span className="text-xs font-semibold [color:var(--fitsy-muted)]">{scoringCopy.slots[slot]}</span>
                    <PieceVisual piece={piece} />
                    <span className="fitsy-piece-pill font-medium">{name(piece)}</span>
                    <button
                      type="button"
                      aria-pressed={held}
                      aria-label={`${held ? copy.release : copy.keep} ${name(piece)}`}
                      onClick={() => toggleLock(slot)}
                      className="mt-auto flex min-h-11 flex-wrap items-center justify-center gap-1 rounded-lg text-xs font-semibold [color:var(--fitsy-accent)]"
                    >
                      {held ? <Lock size={14} aria-hidden="true" /> : <Unlock size={14} aria-hidden="true" />}
                      {held ? copy.release : copy.keep}
                    </button>
                  </div>
                )
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-end gap-2">
              <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium">
                {scoringCopy.modeLabel}
                <select value={mode} onChange={event => setMode(event.target.value as MixMode)} className="min-h-11 rounded-lg border px-2 text-sm [border-color:var(--fitsy-line)] [background:var(--fitsy-raised)]">
                  {mixModes.map(value => <option key={value} value={value}>{scoringCopy.modes[value]}</option>)}
                </select>
              </label>
              <button type="button" onClick={suggest} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold [background:var(--fitsy-accent-bg)]">
                <Shuffle size={15} aria-hidden="true" />{copy.shuffle}
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-sm tabular-nums">
              <dt>{previous ? scoringCopy.harmony : scoringCopy.score}</dt><dd>{format(score.harmony)} / 100</dd>
              {previous && <>
                <dt>{scoringCopy.novelty}</dt><dd>{format(score.novelty)} / 100</dd>
                {score.repetitionPenalty > 0 && <><dt>{scoringCopy.repetition}</dt><dd>{format(score.repetitionPenalty)}</dd></>}
                <dt className="font-semibold">{scoringCopy.score}</dt><dd className="font-semibold">{format(overall)} / 100</dd>
              </>}
            </dl>
            {previous && <button type="button" onClick={() => {
              setOutfit(outfit.map(item => locked.has(item.category as Slot) ? item : previous.find(piece => piece.category === item.category) ?? item))
              setPrevious(null)
              setNotice('')
            }} className="mt-2 min-h-11 rounded text-sm font-semibold underline underline-offset-4">{copy.undo}</button>}
            {!!notice && <p role="status" className="mt-2 text-sm">{notice}</p>}
          </div>
        </div>
      </div>
    </section>
  )
}

import { useEffect, useRef, useState } from 'react'
import { readStoredValue, storageKeys, writeStoredValue } from '../../services/local-storage-keys'
import { tryOnApi } from '../../services/try-on-api'
import { useFittingRoomStore } from '../../store/useFittingRoomStore'
import { isSampleLookId } from '../../shared/sample-closet/catalog'
import type { OutfitSelection } from '../../types/fitting-room'

/** Món đang chọn ở phòng thử, lưu trên trình duyệt theo tài khoản để tải lại trang không mất. */
type StoredSelection = {
  garmentIds: string[]
  koc: { postId: string; positions: number[]; credit: boolean } | null
  /** Bộ phối sẵn của Tủ đồ mẫu (mặc riêng, không kèm món khác). */
  look?: string | null
}

const garmentIdsOf = (outfit: OutfitSelection) =>
  [outfit.tops, outfit.outerwear, outfit.bottoms, outfit.onepiece, outfit.shoes, ...outfit.accessories]
    .filter((id): id is string => Boolean(id))

export const readStoredSelection = (userId: string): StoredSelection | null => {
  try {
    const raw = readStoredValue(storageKeys.fittingSelection(userId))
    const value = raw ? JSON.parse(raw) as Partial<StoredSelection> : null
    if (!value || !Array.isArray(value.garmentIds)) return null
    const garmentIds = value.garmentIds.filter((id): id is string => typeof id === 'string')
    const koc = value.koc && typeof value.koc.postId === 'string' && Array.isArray(value.koc.positions)
      ? { postId: value.koc.postId, positions: value.koc.positions.filter((p): p is number => Number.isInteger(p)), credit: value.koc.credit !== false }
      : null
    const look = isSampleLookId(value.look) ? value.look : null
    return garmentIds.length || koc?.positions.length || look ? { garmentIds, koc, look } : null
  } catch {
    return null
  }
}

const writeSelection = (userId: string) => {
  const state = useFittingRoomStore.getState()
  const value: StoredSelection = {
    garmentIds: garmentIdsOf(state.outfit),
    koc: state.kocTray && state.kocSelected.length
      ? { postId: state.kocTray.postId, positions: state.kocSelected, credit: state.inspirationCredit }
      : null,
    look: state.sampleLook,
  }
  writeStoredValue(storageKeys.fittingSelection(userId), JSON.stringify(value))
}

/**
 * Chọn lại các món đã lưu khi tủ đồ tải xong lần đầu (món đã xoá khỏi tủ thì bỏ qua, bài KOC đã ẩn thì
 * bỏ khay), sau đó ghi lại mỗi khi lựa chọn đổi.
 */
export function useSelectionPersistence(userId: string) {
  const isLoadingGarments = useFittingRoomStore((state) => state.isLoadingGarments)
  const restoredFor = useRef<string | null>(null)
  const [savingFor, setSavingFor] = useState<string | null>(null)

  useEffect(() => {
    if (isLoadingGarments || restoredFor.current === userId) return
    restoredFor.current = userId
    const stored = readStoredSelection(userId)
    if (!stored) { setSavingFor(userId); return }
    const store = useFittingRoomStore.getState()
    store.clearKocTray()
    if (stored.look) { store.setSampleLook(stored.look); setSavingFor(userId); return }
    store.loadOutfitGarments(stored.garmentIds)
    if (!stored.koc?.positions.length) { setSavingFor(userId); return }
    const koc = stored.koc
    void tryOnApi.getKocPost(koc.postId)
      .then((post) => {
        if (restoredFor.current !== userId) return
        useFittingRoomStore.getState().startRemix(post, koc.positions)
        useFittingRoomStore.getState().setInspirationCredit(koc.credit)
      })
      .catch(() => undefined)
      .finally(() => { if (restoredFor.current === userId) setSavingFor(userId) })
  }, [isLoadingGarments, userId])

  useEffect(() => {
    if (savingFor !== userId) return
    writeSelection(userId)
    return useFittingRoomStore.subscribe((state, previous) => {
      if (state.outfit !== previous.outfit || state.kocTray !== previous.kocTray
        || state.kocSelected !== previous.kocSelected || state.inspirationCredit !== previous.inspirationCredit
        || state.sampleLook !== previous.sampleLook) {
        writeSelection(userId)
      }
    })
  }, [savingFor, userId])
}

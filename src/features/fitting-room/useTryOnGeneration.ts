import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { applyOutfitCustomizations, removeOutfitCustomization } from '../../services/outfit-customizations'
import { SelectionLimitError, tryOnApi, type GenerationRemix } from '../../services/try-on-api'
import { PLAN_CHANGED_EVENT } from '../plans/usePlanStatus'
import { selectedItemCount, useFittingRoomStore } from '../../store/useFittingRoomStore'
import { MAX_SAVED_OUTFITS, type AngleGenerationState, type CreditStatus, type GeneratedTryOnResult, type SavedOutfit, type TryOnAngle, type TryOnResult } from '../../types/fitting-room'
import { t } from '../../i18n'
import { readStoredValue, removeStoredValue, storageKeys, writeStoredValue } from '../../services/local-storage-keys'
import { parsePendingGeneration, type PendingGeneration } from '../../shared/pending-generation'

const angles: TryOnAngle[] = ['front', 'back']
const FULL_RELOAD_AFTER_MS = 60_000
const createInitialState = (): Record<TryOnAngle, AngleGenerationState> => ({
  front: { status: 'idle', result: null, error: null },
  back: { status: 'idle', result: null, error: null },
})

const readPending = (userId?: string) =>
  userId ? parsePendingGeneration(readStoredValue(storageKeys.pendingGeneration(userId))) : null

/** Chỉ xoá đúng lượt vừa xong: tab khác có thể đã ghi lượt mới hơn. */
const clearPending = (userId: string | undefined, key: string | null) => {
  if (userId && key && readPending(userId)?.key === key) removeStoredValue(storageKeys.pendingGeneration(userId))
}

/** Gộp kết quả đã lưu trên máy chủ, không đè lên góc đang tạo hoặc kết quả vừa tạo xong mới hơn. */
const mergeResults = (current: Record<TryOnAngle, AngleGenerationState>, results: TryOnResult[]) => {
  const isAhead = (angle: TryOnAngle) => {
    if (current[angle].status === 'loading') return true
    const shown = current[angle].result
    const saved = results.find((result) => result.angle === angle)
    return Boolean(shown && saved && Date.parse(shown.createdAt) > Date.parse(saved.createdAt))
  }
  // Góc trước mới hơn thì góc sau đã lưu là của bộ cũ.
  if (isAhead('front')) return current
  const next = { ...current }
  for (const result of results) {
    if (!isAhead(result.angle)) next[result.angle] = { status: 'success', result, error: null }
  }
  return next
}

/** Chờ tủ đồ tải xong (tối đa 30 giây); tủ đồ đã có sẵn thì xong ngay. */
const waitForGarments = () => new Promise<void>((resolve) => {
  if (!useFittingRoomStore.getState().isLoadingGarments) { resolve(); return }
  const done = () => { clearTimeout(timer); unsubscribe(); resolve() }
  const timer = setTimeout(done, 30_000)
  const unsubscribe = useFittingRoomStore.subscribe((state) => { if (!state.isLoadingGarments) done() })
})

export function useTryOnGeneration(enabled = true, maxSavedOutfits = MAX_SAVED_OUTFITS, userId?: string) {
  // Lượt còn dở từ trước khi tải lại trang: hiện vòng số ngay từ lần vẽ đầu.
  const [resumable] = useState<PendingGeneration | null>(() => readPending(userId))
  const [states, setStates] = useState(() => {
    const initial = createInitialState()
    if (resumable) initial[resumable.angle] = { status: 'loading', result: null, error: null, startedAt: resumable.startedAt }
    return initial
  })
  const [history, setHistory] = useState<SavedOutfit[]>([])
  const [isHistoryLoading, setIsHistoryLoading] = useState(true)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [creditStatus, setCreditStatus] = useState<CreditStatus | null>(null)
  const outfit = useFittingRoomStore((state) => state.outfit)
  const preservePoseFront = useFittingRoomStore((state) => state.preservePoseFront)
  const preservePoseBack = useFittingRoomStore((state) => state.preservePoseBack)
  const privacyConsent = useFittingRoomStore((state) => state.privacyConsent)
  const kocTray = useFittingRoomStore((state) => state.kocTray)
  const kocSelected = useFittingRoomStore((state) => state.kocSelected)
  const inspirationCredit = useFittingRoomStore((state) => state.inspirationCredit)
  const sampleLook = useFittingRoomStore((state) => state.sampleLook)
  /**
   * Món tạm gửi kèm: món từ bài KOC (sắp theo position để khoá chống trùng ổn định) hoặc bộ phối sẵn
   * của Tủ đồ mẫu; null khi không có.
   */
  const remix = useMemo<GenerationRemix | null>(() => {
    if (sampleLook) return { kocItems: [], creditInspiration: false, sampleLookId: sampleLook }
    if (!kocTray || !kocSelected.length) return null
    const positions = [...new Set(kocSelected)].sort((a, b) => a - b)
    return { kocItems: positions.map((position) => ({ postId: kocTray.postId, position })), creditInspiration: inspirationCredit }
  }, [kocTray, kocSelected, inspirationCredit, sampleLook])
  const garmentIds = useMemo(
    () =>
      [outfit.tops, outfit.outerwear, outfit.bottoms, outfit.onepiece, outfit.shoes, ...outfit.accessories].filter(
        (id): id is string => Boolean(id),
      ),
    [outfit],
  )

  /**
   * Chọn lại các món của một bộ đồ đã lưu (đồ trong tủ và món từ bài KOC nếu bài còn hiển thị).
   * `onlyIfEmpty`: chỉ chọn khi người dùng chưa chọn món nào (mở lại trang sau khi tải lại).
   */
  const restoreSelection = useCallback(async (saved: SavedOutfit, onlyIfEmpty = false) => {
    // Cần danh sách tủ đồ để biết loại của từng món: tải lại trang thì chờ tủ đồ tải xong.
    await waitForGarments()
    const store = useFittingRoomStore.getState()
    if (onlyIfEmpty && selectedItemCount(store) > 0) return
    store.clearKocTray()
    store.loadOutfitGarments(saved.garmentIds)
    const postId = saved.kocItems?.[0]?.postId
    if (!postId) return
    try {
      const post = await tryOnApi.getKocPost(postId)
      if (onlyIfEmpty && useFittingRoomStore.getState().kocTray) return
      store.startRemix(post, (saved.kocItems ?? []).map((item) => item.position))
      store.setInspirationCredit(saved.inspiration?.credit ?? true)
    } catch {
      // Bài KOC đã ẩn: giữ các món trong tủ đồ đã chọn lại.
    }
  }, [])

  const lastFullLoad = useRef(0)
  const refreshHistory = useCallback(async () => {
    setHistoryError(null)
    try {
      const raw = await tryOnApi.listOutfits()
      setHistory(applyOutfitCustomizations(raw))
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : t('Không thể tải Bộ đồ của tôi.'))
    } finally {
      setIsHistoryLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!enabled) return
    let active = true
    const syncHistory = () => {
      if (document.visibilityState === 'hidden') return
      void tryOnApi.listOutfits({ force: true }).then(outfits => {
        if (active) setHistory(outfits)
      }).catch(() => {})
    }
    window.addEventListener('focus', syncHistory)
    document.addEventListener('visibilitychange', syncHistory)
    // Chuyển qua lại các trang không cần tải lại kết quả và bộ đồ vừa tải (dưới 1 phút): tạo ảnh chỉ đi
    // qua hook này. Credit thì vẫn hỏi lại vì tách đồ ở Tủ đồ cũng dùng credit.
    if (Date.now() - lastFullLoad.current < FULL_RELOAD_AFTER_MS) {
      setIsHistoryLoading(false)
      void tryOnApi.getCredits().then((credits) => { if (active) setCreditStatus(credits) }).catch(() => undefined)
      return () => {
        active = false
        window.removeEventListener('focus', syncHistory)
        document.removeEventListener('visibilitychange', syncHistory)
      }
    }
    Promise.all([tryOnApi.listResults(), tryOnApi.listOutfits(), tryOnApi.getCredits()])
      .then(([results, outfits, credits]) => {
        if (!active) return
        setStates((current) => mergeResults(current, results))
        setHistory(applyOutfitCustomizations(outfits))
        setHistoryError(null)
        setCreditStatus(credits)
        lastFullLoad.current = Date.now()
        // Tải lại trang: góc trước hiện lại thì chọn lại luôn các món của bộ đó để tạo góc sau ngay.
        const front = results.find((result) => result.angle === 'front')
        const saved = front ? outfits.find((outfit) => outfit.frontImageUrl === front.imageUrl) : undefined
        if (saved && readPending(userId)?.angle !== 'front') void restoreSelection(saved, true)
      })
      .catch((error: unknown) => {
        if (active) setHistoryError(error instanceof Error ? error.message : t('Không thể tải dữ liệu kết quả.'))
      })
      .finally(() => { if (active) setIsHistoryLoading(false) })
    return () => {
      active = false
      window.removeEventListener('focus', syncHistory)
      document.removeEventListener('visibilitychange', syncHistory)
    }
  }, [enabled, restoreSelection, userId])

  const showGenerated = useCallback((generated: GeneratedTryOnResult) => {
    const result: TryOnResult = {
      angle: generated.angle,
      imageUrl: generated.imageUrl,
      createdAt: generated.createdAt,
    }
    setCreditStatus(generated.credits)
    setStates((current) => ({ ...current, [generated.angle]: { status: 'success', result, error: null } }))
    return result
  }, [])

  const showFailed = useCallback((angle: TryOnAngle, error: unknown) => {
    const message = error instanceof Error ? error.message : t('Không thể tạo ảnh.')
    setStates((current) => ({
      ...current,
      [angle]: { ...current[angle], status: 'error', error: message, limitReached: false },
    }))
  }, [])

  useEffect(() => {
    if (!resumable) return
    let active = true
    tryOnApi.resumeGeneration(resumable)
      .then((generated) => {
        clearPending(userId, resumable.key)
        if (!active) return
        showGenerated(generated)
        void refreshHistory()
      })
      .catch((error: unknown) => {
        clearPending(userId, resumable.key)
        if (active) showFailed(resumable.angle, error)
      })
    return () => { active = false }
  }, [refreshHistory, resumable, showFailed, showGenerated, userId])

  const runAngle = useCallback(async (angle: TryOnAngle, ids: string[], remixItems: GenerationRemix | null) => {
    const startedAt = Date.now()
    let requestKey: string | null = null
    const remember = (key: string) => {
      requestKey = key
      if (userId) writeStoredValue(storageKeys.pendingGeneration(userId), JSON.stringify({ key, angle, startedAt } satisfies PendingGeneration))
    }
    setStates((current) => ({
      ...current,
      [angle]: { ...current[angle], status: 'loading', error: null, limitReached: false, startedAt },
    }))
    try {
      const preservePose = angle === 'front' ? preservePoseFront : preservePoseBack
      return showGenerated(await tryOnApi.generateAngle(angle, ids, preservePose, privacyConsent, remixItems ?? undefined, remember))
    } catch (error) {
      if (error instanceof SelectionLimitError) {
        // Gói đã đổi: cập nhật giới hạn ngay và báo App tải lại thông tin gói.
        useFittingRoomStore.getState().setSelectionLimit(error.limit)
        window.dispatchEvent(new Event(PLAN_CHANGED_EVENT))
      }
      showFailed(angle, error)
      throw error
    } finally {
      clearPending(userId, requestKey)
    }
  }, [preservePoseFront, preservePoseBack, privacyConsent, showFailed, showGenerated, userId])

  const hasItems = garmentIds.length > 0 || remix !== null

  const generateAll = useCallback(async () => {
    if (!hasItems) return
    if (history.length >= maxSavedOutfits) {
      setStates((current) => ({
        ...current,
        front: {
          ...current.front,
          status: 'error',
          error: t('Gói hiện tại lưu tối đa {0} outfit. Xoá bớt bộ cũ hoặc nâng gói để lưu thêm.', maxSavedOutfits),
          limitReached: true,
        },
      }))
      return
    }
    setStates(createInitialState())
    try {
      await runAngle('front', garmentIds, remix)
      await refreshHistory()
    } catch {
      // Lỗi chỉ hiện ở góc trước; góc sau vẫn chờ (chỉ tạo được sau khi góc trước xong).
    }
  }, [garmentIds, hasItems, history.length, maxSavedOutfits, refreshHistory, remix, runAngle])

  const regenerate = useCallback(async (angle: TryOnAngle) => {
    if (!hasItems) return
    // Góc sau chỉ tạo sau khi góc trước đã xong.
    if (angle === 'back' && states.front.status !== 'success') return
    if (angle === 'front' && history.length >= maxSavedOutfits) {
      setStates((current) => ({
        ...current,
        front: {
          ...current.front,
          status: 'error',
          error: t('Gói hiện tại lưu tối đa {0} outfit. Xoá bớt bộ cũ hoặc nâng gói để lưu thêm.', maxSavedOutfits),
          limitReached: true,
        },
      }))
      return
    }
    if (angle === 'front') {
      setStates((current) => ({
        ...current,
        back: { status: 'idle', result: null, error: null },
      }))
    }
    try {
      await runAngle(angle, garmentIds, remix)
      await refreshHistory()
    } catch {
      // ResultStage hiển thị lỗi và cho phép thử lại.
    }
  }, [garmentIds, hasItems, history.length, maxSavedOutfits, refreshHistory, remix, runAngle, states.front.status])

  const uploadOutfitPhoto = useCallback(async (file: File) => {
    await tryOnApi.uploadOutfitPhoto(file)
    await refreshHistory()
  }, [refreshHistory])

  const deleteOutfit = useCallback(async (id: string) => {
    await tryOnApi.deleteOutfit(id)
    removeOutfitCustomization(id)
    setHistory((current) => current.filter((outfit) => outfit.id !== id))
  }, [])

  const updateOutfit = useCallback((id: string, updates: Partial<SavedOutfit>) => {
    setHistory((current) =>
      current.map((outfit) => (outfit.id === id ? { ...outfit, ...updates } : outfit)),
    )
  }, [])

  return {
    states,
    generateAll,
    regenerate,
    history,
    isHistoryLoading,
    historyError,
    creditStatus,
    deleteOutfit,
    uploadOutfitPhoto,
    updateOutfit,
    clearResults: () => setStates(createInitialState()),
    /**
     * Sau khi chọn lại ảnh toàn thân cũ: server đã đưa kết quả của ảnh đó về, tải lại ô kết quả và
     * chọn lại đúng các món của bộ đồ góc trước, để tạo góc sau ngay mà không phải chọn lại đồ.
     */
    reloadResults: async () => {
      const [results, outfits] = await Promise.all([
        tryOnApi.listResults(),
        tryOnApi.listOutfits({ force: true }).catch(() => null),
      ])
      const next = createInitialState()
      results.forEach((result) => { next[result.angle] = { status: 'success', result, error: null } })
      setStates(next)
      if (!outfits) return
      setHistory(outfits)
      const front = results.find((result) => result.angle === 'front')
      const saved = front ? outfits.find((outfit) => outfit.frontImageUrl === front.imageUrl) : undefined
      if (saved) await restoreSelection(saved)
    },
    clearAllResults: () => {
      setStates(createInitialState())
      setHistory([])
      setHistoryError(null)
    },
    isGenerating: angles.some((angle) => states[angle].status === 'loading'),
  }
}

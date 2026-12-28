import { create } from 'zustand'
import type { KocFeedPost } from '../../server/koc/types'
import { MAX_SELECTED_GARMENTS, type Garment, type GarmentCategory, type KocTray, type KocTrayItem, type OutfitSelection, type PersonImage } from '../types/fitting-room'

const emptyOutfit: OutfitSelection = {
  tops: null,
  outerwear: null,
  bottoms: null,
  onepiece: null,
  shoes: null,
  accessories: [],
}

const selectedGarmentCount = (outfit: OutfitSelection) =>
  [outfit.tops, outfit.outerwear, outfit.bottoms, outfit.onepiece, outfit.shoes].filter(Boolean).length + outfit.accessories.length

/** Bỏ một món khỏi mọi ô của bộ đang chọn. */
const withoutGarment = (outfit: OutfitSelection, garmentId: string): OutfitSelection => ({
  tops: outfit.tops === garmentId ? null : outfit.tops,
  outerwear: outfit.outerwear === garmentId ? null : outfit.outerwear,
  bottoms: outfit.bottoms === garmentId ? null : outfit.bottoms,
  onepiece: outfit.onepiece === garmentId ? null : outfit.onepiece,
  shoes: outfit.shoes === garmentId ? null : outfit.shoes,
  accessories: outfit.accessories.filter((id) => id !== garmentId),
})

/** Đồ một mảnh chiếm cả ô áo trong lẫn ô quần: chọn bên này thì bỏ bên kia. */
const clearConflicts = (outfit: OutfitSelection, category: GarmentCategory): OutfitSelection => {
  if (category === 'onepiece') return { ...outfit, tops: null, bottoms: null }
  if (category === 'tops' || category === 'bottoms') return { ...outfit, onepiece: null }
  return outfit
}

/** Các nhóm không thể đi cùng một món thuộc `category` (kể cả chính nhóm đó, trừ phụ kiện). */
const conflictingCategories = (category: GarmentCategory): GarmentCategory[] => {
  if (category === 'accessories') return []
  if (category === 'onepiece') return ['onepiece', 'tops', 'bottoms']
  if (category === 'tops' || category === 'bottoms') return [category, 'onepiece']
  return [category]
}

/** Bỏ các món từ bài KOC đang chọn mà đụng nhóm với một món loại `category`. Món không rõ loại thì không đụng ai. */
const withoutKocConflicts = (tray: KocTray | null, selected: number[], category: GarmentCategory | null): number[] => {
  if (!tray || !category) return selected
  const blocked = conflictingCategories(category)
  return selected.filter((position) => {
    const itemCategory = tray.items.find((item) => item.position === position)?.category
    return !itemCategory || !blocked.includes(itemCategory)
  })
}

/** Bỏ các món trong tủ đang chọn mà đụng nhóm với một món KOC loại `category`. */
const withoutWardrobeConflicts = (outfit: OutfitSelection, category: GarmentCategory | null): OutfitSelection => {
  if (!category || category === 'accessories') return outfit
  const next = { ...outfit }
  for (const blocked of conflictingCategories(category)) {
    if (blocked !== 'accessories') next[blocked] = null
  }
  return next
}

/** Món bài KOC dùng được để thử: còn bán và có ảnh sản phẩm. */
const toTrayItems = (post: KocFeedPost): KocTrayItem[] =>
  post.items.filter((item): item is KocTrayItem => Boolean(item.product?.imageUrl))

const sortPositions = (positions: number[]) => [...positions].sort((a, b) => a - b)

/** Tổng số món sẽ gửi đi: đồ trong tủ cộng món từ bài KOC (bộ phối sẵn tính một món). */
export const selectedItemCount = (state: Pick<FittingRoomState, 'outfit' | 'kocSelected'> & { sampleLook?: string | null }) =>
  selectedGarmentCount(state.outfit) + state.kocSelected.length + (state.sampleLook ? 1 : 0)

type FittingRoomState = {
  activeCategory: GarmentCategory
  garments: Garment[]
  outfit: OutfitSelection
  isLoadingGarments: boolean
  wardrobeError: string | null
  personImage: PersonImage | null
  privacyConsent: boolean
  preservePoseFront: boolean
  preservePoseBack: boolean
  /** Món từ bài KOC đang mở để "Phối lại" (tạm thời, không vào tủ đồ). */
  kocTray: KocTray | null
  /** Vị trí (position) các món trong khay đang được chọn, tăng dần. */
  kocSelected: number[]
  /** "Ghi nguồn cảm hứng": cho bạn bè thấy bộ đồ lấy cảm hứng từ KOC nào. Mặc định bật. */
  inspirationCredit: boolean
  /** Số món tối đa mỗi lần tạo theo gói hiện tại (không vượt MAX_SELECTED_GARMENTS). */
  selectionLimit: number
  /**
   * "Bộ phối sẵn" của Tủ đồ mẫu đang chọn (ảnh cả bộ). Mặc riêng: chọn bộ thì bỏ các món đang chọn,
   * chọn món trong tủ hoặc từ bài KOC thì bỏ bộ.
   */
  sampleLook: string | null
  setSampleLook: (lookId: string | null) => void
  setActiveCategory: (category: GarmentCategory) => void
  setGarments: (garments: Garment[]) => void
  addGarment: (garment: Garment) => void
  /** Chuyển Tủ đồ sang nhóm của món vừa thêm khi nhóm đang mở không chứa món nào trong số đó. */
  revealAddedGarments: (garments: Garment[]) => void
  updateGarment: (garment: Garment) => void
  removeGarment: (garmentId: string) => void
  selectGarment: (category: GarmentCategory, garmentId: string) => void
  clearSelection: (category: GarmentCategory) => void
  loadOutfitGarments: (garmentIds: string[]) => void
  setLoadingGarments: (isLoading: boolean) => void
  setWardrobeError: (error: string | null) => void
  setPersonImage: (personImage: PersonImage | null) => void
  setPrivacyConsent: (consent: boolean) => void
  setPreservePoseFront: (preserve: boolean) => void
  setPreservePoseBack: (preserve: boolean) => void
  setSelectionLimit: (limit: number) => void
  /**
   * Mở khay "Từ bài KOC" từ một bài đã đăng. `positions`: chọn sẵn đúng các món này (mở lại bộ đồ cũ);
   * bỏ trống thì chọn sẵn các món theo thứ tự cho tới khi chạm giới hạn của gói.
   */
  startRemix: (post: KocFeedPost, positions?: number[]) => void
  /** Bật/tắt một món trong khay. Trả về false nếu đã chạm giới hạn số món. */
  toggleKocItem: (position: number) => boolean
  clearKocTray: () => void
  setInspirationCredit: (credit: boolean) => void
  clearUserData: () => void
  resetWorkspace: () => void
}

export const useFittingRoomStore = create<FittingRoomState>((set) => ({
  activeCategory: 'tops',
  garments: [],
  outfit: emptyOutfit,
  isLoadingGarments: true,
  wardrobeError: null,
  personImage: null,
  privacyConsent: false,
  preservePoseFront: true,
  preservePoseBack: true,
  kocTray: null,
  kocSelected: [],
  inspirationCredit: true,
  selectionLimit: MAX_SELECTED_GARMENTS,
  sampleLook: null,
  setSampleLook: (sampleLook) => set(sampleLook
    ? { sampleLook, outfit: emptyOutfit, kocTray: null, kocSelected: [], inspirationCredit: true }
    : { sampleLook: null }),
  setActiveCategory: (activeCategory) => set({ activeCategory }),
  setGarments: (garments) => set({ garments }),
  addGarment: (garment) =>
    set((state) => ({ garments: [garment, ...state.garments] })),
  revealAddedGarments: (added) =>
    set((state) => (added.length === 0 || added.some((garment) => garment.category === state.activeCategory)
      ? {}
      : { activeCategory: added[0].category })),
  updateGarment: (updated) =>
    set((state) => {
      const old = state.garments.find((g) => g.id === updated.id)
      let nextOutfit = state.outfit
      if (old && old.category !== updated.category) {
        nextOutfit = withoutGarment(state.outfit, updated.id)
      }
      return {
        garments: state.garments.map((g) => (g.id === updated.id ? updated : g)),
        outfit: nextOutfit,
      }
    }),
  removeGarment: (garmentId) =>
    set((state) => ({
      garments: state.garments.filter((garment) => garment.id !== garmentId),
      outfit: withoutGarment(state.outfit, garmentId),
    })),
  selectGarment: (category, garmentId) =>
    set((state) => {
      if (category === 'accessories') {
        const isSelected = state.outfit.accessories.includes(garmentId)
        if (!isSelected && selectedItemCount({ ...state, sampleLook: null }) >= state.selectionLimit) return state
        return {
          sampleLook: isSelected ? state.sampleLook : null,
          outfit: {
            ...state.outfit,
            accessories: isSelected
              ? state.outfit.accessories.filter((id) => id !== garmentId)
              : [...state.outfit.accessories, garmentId],
          },
        }
      }
      const current = state.outfit[category]
      if (current === garmentId) return { outfit: { ...state.outfit, [category]: null } }
      const cleared = clearConflicts(state.outfit, category)
      const kocSelected = withoutKocConflicts(state.kocTray, state.kocSelected, category)
      if (!cleared[category] && selectedGarmentCount(cleared) + kocSelected.length >= state.selectionLimit) return state
      return { outfit: { ...cleared, [category]: garmentId }, kocSelected, sampleLook: null }
    }),
  clearSelection: (category) =>
    set((state) => ({
      outfit: {
        ...state.outfit,
        ...(category === 'accessories'
          ? { accessories: [] }
          : { [category]: null }),
      },
    })),
  loadOutfitGarments: (garmentIds) =>
    set((state) => {
      let nextOutfit: OutfitSelection = { ...emptyOutfit, accessories: [] }
      const garmentMap = new Map(state.garments.map((g) => [g.id, g]))
      for (const id of garmentIds) {
        const garment = garmentMap.get(id)
        if (!garment) continue
        if (garment.category === 'accessories') {
          if (!nextOutfit.accessories.includes(id)) {
            nextOutfit.accessories.push(id)
          }
        } else {
          nextOutfit = { ...clearConflicts(nextOutfit, garment.category), [garment.category]: id }
        }
      }
      // Khay KOC (nếu có) vẫn giữ; chỉ bỏ các món đụng nhóm với đồ vừa nạp và phần vượt giới hạn.
      let kocSelected = state.kocSelected
      for (const garment of garmentMap.values()) {
        const isLoaded = garment.category === 'accessories'
          ? nextOutfit.accessories.includes(garment.id)
          : nextOutfit[garment.category] === garment.id
        if (isLoaded) kocSelected = withoutKocConflicts(state.kocTray, kocSelected, garment.category)
      }
      const room = Math.max(0, state.selectionLimit - selectedGarmentCount(nextOutfit))
      return { outfit: nextOutfit, kocSelected: kocSelected.slice(0, room), sampleLook: null }
    }),
  setLoadingGarments: (isLoadingGarments) => set({ isLoadingGarments }),
  setWardrobeError: (wardrobeError) => set({ wardrobeError }),
  setPersonImage: (personImage) => set({ personImage, privacyConsent: false }),
  setPrivacyConsent: (privacyConsent) => set({ privacyConsent }),
  setPreservePoseFront: (preservePoseFront) => set({ preservePoseFront }),
  setPreservePoseBack: (preservePoseBack) => set({ preservePoseBack }),
  setSelectionLimit: (limit) => set({
    selectionLimit: Math.max(1, Math.min(MAX_SELECTED_GARMENTS, Math.floor(limit) || MAX_SELECTED_GARMENTS)),
  }),
  startRemix: (post, positions) =>
    set((state) => {
      const items = toTrayItems(post)
      const tray: KocTray = {
        postId: post.id,
        kocName: post.owner.name,
        items,
        unavailableCount: post.items.length - items.length,
      }
      let outfit = state.outfit
      let kocSelected: number[] = []
      const wanted = positions ? new Set(positions) : null
      for (const item of items) {
        if (wanted && !wanted.has(item.position)) continue
        // Chọn sẵn tối đa theo giới hạn gói; hai món KOC cùng ô thì giữ món đầu.
        if (withoutKocConflicts(tray, kocSelected, item.category).length !== kocSelected.length) continue
        const nextOutfit = withoutWardrobeConflicts(outfit, item.category)
        if (selectedGarmentCount(nextOutfit) + kocSelected.length >= state.selectionLimit) continue
        outfit = nextOutfit
        kocSelected = [...kocSelected, item.position]
      }
      return { kocTray: tray, kocSelected: sortPositions(kocSelected), outfit, inspirationCredit: true, sampleLook: null }
    }),
  toggleKocItem: (position) => {
    let accepted = true
    set((state) => {
      const item = state.kocTray?.items.find((entry) => entry.position === position)
      if (!item) { accepted = false; return state }
      if (state.kocSelected.includes(position)) {
        return { kocSelected: state.kocSelected.filter((entry) => entry !== position) }
      }
      const kocSelected = withoutKocConflicts(state.kocTray, state.kocSelected, item.category)
      const outfit = withoutWardrobeConflicts(state.outfit, item.category)
      if (selectedGarmentCount(outfit) + kocSelected.length >= state.selectionLimit) {
        accepted = false
        return state
      }
      return { outfit, kocSelected: sortPositions([...kocSelected, position]), sampleLook: null }
    })
    return accepted
  },
  clearKocTray: () => set({ kocTray: null, kocSelected: [], inspirationCredit: true }),
  setInspirationCredit: (inspirationCredit) => set({ inspirationCredit }),
  clearUserData: () => set({ personImage: null, privacyConsent: false }),
  resetWorkspace: () => set({
    activeCategory: 'tops',
    garments: [],
    outfit: emptyOutfit,
    isLoadingGarments: true,
    wardrobeError: null,
    personImage: null,
    privacyConsent: false,
    preservePoseFront: true,
    preservePoseBack: true,
    kocTray: null,
    kocSelected: [],
    inspirationCredit: true,
    sampleLook: null,
  }),
}))

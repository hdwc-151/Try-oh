import { create } from 'zustand'
import { MAX_SELECTED_GARMENTS, type Garment, type GarmentCategory, type OutfitSelection, type PersonImage } from '../types/fitting-room'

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
  keepBackground: boolean
  setActiveCategory: (category: GarmentCategory) => void
  setGarments: (garments: Garment[]) => void
  addGarment: (garment: Garment) => void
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
  setKeepBackground: (keep: boolean) => void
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
  keepBackground: false,
  setActiveCategory: (activeCategory) => set({ activeCategory }),
  setGarments: (garments) => set({ garments }),
  addGarment: (garment) =>
    set((state) => state.garments.some(item => item.id === garment.id) ? state : { garments: [garment, ...state.garments] }),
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
        if (!isSelected && selectedGarmentCount(state.outfit) >= MAX_SELECTED_GARMENTS) return state
        return {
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
      if (!cleared[category] && selectedGarmentCount(cleared) >= MAX_SELECTED_GARMENTS) return state
      return { outfit: { ...cleared, [category]: garmentId } }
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
      return { outfit: nextOutfit }
    }),
  setLoadingGarments: (isLoadingGarments) => set({ isLoadingGarments }),
  setWardrobeError: (wardrobeError) => set({ wardrobeError }),
  setPersonImage: (personImage) => set({ personImage, privacyConsent: false }),
  setPrivacyConsent: (privacyConsent) => set({ privacyConsent }),
  setPreservePoseFront: (preservePoseFront) => set({ preservePoseFront }),
  setPreservePoseBack: (preservePoseBack) => set({ preservePoseBack }),
  setKeepBackground: (keepBackground) => set({ keepBackground }),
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
    keepBackground: false,
  }),
}))

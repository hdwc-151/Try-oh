export type SavedOutfitRecord = {
  title?: string
  id: string
  frontImageUrl: string
  frontImageKey: string | null
  backImageUrl: string | null
  backImageKey: string | null
  garmentIds: string[]
  createdAt: string
}

// Local databases that predate outfit history use imported-<timestamp> for their first saved outfit.
export function isSavedOutfitId(id: unknown): id is string {
  return typeof id === 'string' && /^(?:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|imported-[0-9]{1,16})$/i.test(id)
}

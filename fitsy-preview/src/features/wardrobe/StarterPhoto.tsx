import { starterPhotos } from '../../shared/wardrobe/starter-photos'

export function StarterPhoto({ item, className }: { item: { id: string; dominantHex: string }; className: string }) {
  const src = starterPhotos[item.id]
  return src
    ? <img src={src} alt="" aria-hidden="true" draggable={false} width={144} height={160} decoding="async" className={className} />
    : <span aria-hidden="true" className={className} style={{ backgroundColor: item.dominantHex }} />
}

// Đóng gói Tủ đồ mẫu vào app từ bộ ảnh flatlay đã xếp loại (thư mục có manifest.json):
// ảnh webp thu nhỏ vào public/sample-closet và danh mục src/shared/sample-closet/catalog.generated.ts.
// Dùng: node scripts/build-sample-closet.mjs <thư mục flatlay-sorted>
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const source = process.argv[2]
if (!source || !fs.existsSync(path.join(source, 'manifest.json'))) {
  console.error('Cần đường dẫn tới thư mục có manifest.json')
  process.exit(1)
}
const out = path.resolve('public/sample-closet')
const manifest = JSON.parse(fs.readFileSync(path.join(source, 'manifest.json'), 'utf8'))

// Giữ lại recommend/: ảnh tủ gợi ý (server/recommendations/sample-wardrobe.ts) không nằm trong bộ flatlay.
for (const folder of ['items', 'looks']) {
  fs.rmSync(path.join(out, folder), { recursive: true, force: true })
  fs.mkdirSync(path.join(out, folder), { recursive: true })
}
const queue = [
  ...manifest.items.map((item) => [path.join(source, item.file), path.join(out, 'items', `${item.id}.webp`), 640, 80]),
  ...manifest.lookbooks.map((look) => [path.join(source, look.file), path.join(out, 'looks', `${look.id}.webp`), 1024, 84]),
]
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let job; (job = queue.shift());) {
    const [input, output, size, quality] = job
    await sharp(input).resize(size, size, { fit: 'inside', withoutEnlargement: true }).webp({ quality, alphaQuality: 85, effort: 5 }).toFile(output)
  }
}))

const packs = manifest.packs.map(({ id, label }) => ({ id, label }))
const items = manifest.items.map(({ id, pack, category, featured, dominantHex }) => ({ id, pack, category, ...(featured ? { featured: true } : {}), hex: dominantHex }))
const collections = manifest.lookCollections.map(({ id, group, label }) => ({ id, group, label }))
const looks = manifest.lookbooks.map(({ id, collection }) => ({ id, collection }))
const lookIds = JSON.stringify(looks.map(({ id }) => id))
fs.writeFileSync('src/shared/sample-closet/catalog.generated.ts', `// Tự sinh từ bộ ảnh flatlay đã xếp loại (manifest.json) bằng scripts/build-sample-closet.mjs. Không sửa tay.
import type { SampleClosetItem, SampleClosetPack, SampleLookCollection } from './types'

export const SAMPLE_CLOSET_PACKS: SampleClosetPack[] = ${JSON.stringify(packs)}

export const SAMPLE_CLOSET_ITEMS: SampleClosetItem[] = [
${items.map((item) => '  ' + JSON.stringify(item)).join(',\n')},
]

export const SAMPLE_LOOK_COLLECTIONS: SampleLookCollection[] = ${JSON.stringify(collections)}

export const SAMPLE_CLOSET_LOOKS: { id: string; collection: string }[] = [
${looks.map((look) => '  ' + JSON.stringify(look)).join(',\n')},
]

export const SAMPLE_CLOSET_LOOK_IDS = ${lookIds} as const
`)
// Máy chủ không import được src/ nên có danh sách id riêng.
fs.writeFileSync('server/sample-closet/look-ids.generated.ts', `// Tự sinh bằng scripts/build-sample-closet.mjs. Không sửa tay.
export const SAMPLE_LOOK_IDS: readonly string[] = ${lookIds}
`)
console.log(`Đã đóng gói ${items.length} món và ${looks.length} bộ phối sẵn.`)

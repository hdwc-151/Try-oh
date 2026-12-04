import type { OutfitScoreBreakdown } from '../../plugins/outfit-rule-engine/types'
import { scoreCriteria } from '../../../server/starter/score-comparison'
import type { WardrobeLanguage } from '../../shared/wardrobe/ui-language'
import { wardrobeScoreFormat } from '../../shared/wardrobe/mix-copy'

const localizedScores = {
  vi: {
    title: 'Xem điểm theo tiêu chí', band: 'Mức phối', scale: 'Cách đọc thang điểm',
    levels: ['Lệch tông', 'An toàn', 'Hài hòa', 'Nổi bật', 'Sáng tạo'],
    weatherEmpty: 'Chưa chọn thời tiết nên tiêu chí này dùng điểm mặc định.',
    weatherMissing: 'Chưa có dự báo. Điểm thời tiết đang dùng mức mặc định.',
    manual: 'Điểm thời tiết dựa trên nhiệt độ bạn nhập',
  },
  en: {
    title: 'View score breakdown', band: 'Outfit rating', scale: 'How to read the scale',
    levels: ['Clashing', 'Consistent', 'Harmonious', 'Distinctive', 'Creative'],
    weatherEmpty: 'The weather score uses a default until you set the temperature.',
    weatherMissing: 'The forecast is unavailable. The weather score uses a default.',
    manual: 'Weather score based on your temperature',
  },
  'zh-Hant': {
    title: '查看評分明細', band: '搭配等級', scale: '如何閱讀評分',
    levels: ['不協調', '穩妥', '協調', '亮眼', '創意'],
    weatherEmpty: '尚未設定氣溫，天氣項目使用預設分數。',
    weatherMissing: '無法取得預報，天氣項目使用預設分數。',
    manual: '以你輸入的氣溫計算天氣分數',
  },
}
const bandIndex = { 'lech-tong': 0, 'an-toan': 1, 'hai-hoa': 2, 'noi-bat': 3, editorial: 4 }
const axes = {
  en: { color: 'Color harmony', silhouette: 'Silhouette', formality: 'Formality and pattern', weather: 'Weather', contrast: 'Light and dark contrast' },
  'zh-Hant': { color: '色彩協調', silhouette: '版型比例', formality: '正式度與圖案', weather: '天氣', contrast: '明暗對比' },
}

export function scoreAxisLabel(key: keyof typeof scoreCriteria, language: WardrobeLanguage) {
  return language === 'vi' ? scoreCriteria[key].label : axes[language][key]
}

export function OutfitScoreDetails({ result, temperatureC, city, language = 'vi' }: {
  result: OutfitScoreBreakdown; temperatureC?: number; city?: string; language?: WardrobeLanguage
}) {
  if (result.vetoed) return null
  const copy = localizedScores[language]
  const format = wardrobeScoreFormat(language)

  return (
    <details className="mt-2 rounded-lg border border-black/10 px-3 py-2">
      <summary className="cursor-pointer text-xs font-bold">{copy.title}</summary>
      <div className="mt-3 text-xs">
        <p className="font-semibold">{copy.band} · {copy.levels[bandIndex[result.band]]}</p>
        <div aria-hidden="true" className="relative mt-2 h-2 overflow-hidden rounded-full bg-black/10">
          <div className="h-full bg-sage-700 motion-safe:transition-[width] motion-safe:duration-300" style={{width:result.score+'%'}}/>
          {[50,70,85,95].map(boundary=><span key={boundary} className="absolute inset-y-0 border-l border-white" style={{left:boundary+'%'}}/>)}
        </div>
        <details className="mt-1"><summary className="cursor-pointer">{copy.scale}</summary>
          <p>{['0–49', '50–69', '70–84', '85–94', '95–100'].map((range, index) => range + ' ' + copy.levels[index]).join(' · ')}</p>
        </details>
      </div>
      <dl className="mt-2 space-y-2">
        {Object.entries(result.axes).map(([key, value]) => {
          const axis = key as keyof typeof scoreCriteria
          const { max } = scoreCriteria[axis]
          return (
            <div key={key} className="grid grid-cols-[1fr_auto] items-center gap-x-3">
              <dt className="text-xs">{scoreAxisLabel(axis, language)}</dt>
              <dd className="text-xs tabular-nums">{format(value)} / {max}</dd>
              <div aria-hidden="true" className="col-span-2 mt-1 h-1 overflow-hidden rounded bg-black/10">
                <div className="h-full bg-ink" style={{ width: `${100 * value / max}%` }} />
              </div>
            </div>
          )
        })}
      </dl>
      <p className="mt-2 text-xs">{temperatureC === undefined
        ? (city ? copy.weatherMissing : copy.weatherEmpty)
        : city ? `${city} · ${temperatureC} °C (Open-Meteo)`
        : `${copy.manual}: ${temperatureC} °C.`}</p>
    </details>
  )
}

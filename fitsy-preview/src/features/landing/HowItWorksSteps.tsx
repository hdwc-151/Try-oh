import {
  Camera,
  CloudSun,
  Palette,
  Shirt,
} from 'lucide-react'
import { useInView } from './useInView'

export interface StepData {
  id: number
  stepNumber: string
  stepCount: string
  title: string
  shortDesc: string
  icon: typeof Camera
  accent: {
    text: string
    badgeBg: string
    border: string
    iconBg: string
    iconColor: string
  }
  highlightBadges: string[]
}

export const STEPS: StepData[] = [
  {
    id: 1,
    stepNumber: 'BƯỚC 01',
    stepCount: '01',
    title: 'Số hoá tủ đồ',
    shortDesc:
      'Chụp ảnh trang phục bằng điện thoại. AI tự động tách nền trong suốt và phân loại ngăn nắp theo từng danh mục.',
    icon: Camera,
    accent: {
      text: 'text-[#6E4BF2]',
      badgeBg: 'bg-[#F5F2FF] text-[#5334C7] border border-[#6E4BF2]/20',
      border: 'border-[#6E4BF2]/20',
      iconBg: 'bg-[#F5F2FF]',
      iconColor: 'text-[#6E4BF2]',
    },
    highlightBadges: ['⚡ Tách nền 0.8s', '📐 Phân loại tự động', '✨ PNG trong suốt'],
  },
  {
    id: 2,
    stepNumber: 'BƯỚC 02',
    stepCount: '02',
    title: 'Đồng bộ thời tiết & sự kiện',
    shortDesc:
      'Tự động cập nhật nhiệt độ thực tế và lắng nghe hoàn cảnh bạn sắp đến (đi làm, dạo phố, đi biển hay dự tiệc).',
    icon: CloudSun,
    accent: {
      text: 'text-[#6E4BF2]',
      badgeBg: 'bg-[#F5F2FF] text-[#5334C7] border border-[#6E4BF2]/20',
      border: 'border-[#6E4BF2]/20',
      iconBg: 'bg-[#F5F2FF]',
      iconColor: 'text-[#6E4BF2]',
    },
    highlightBadges: ['🌤️ Nhiệt độ thực tế', '📍 Định vị địa phương', '🎯 Đa dạng hoàn cảnh'],
  },
  {
    id: 3,
    stepNumber: 'BƯỚC 03',
    stepCount: '03',
    title: 'Gợi ý phối đồ hài hoà',
    shortDesc:
      'Tuyển chọn các món đồ sẵn có trong tủ để gợi ý những bản phối chuẩn tỷ lệ phom dáng và hòa sắc thanh lịch.',
    icon: Palette,
    accent: {
      text: 'text-[#6E4BF2]',
      badgeBg: 'bg-[#F5F2FF] text-[#5334C7] border border-[#6E4BF2]/20',
      border: 'border-[#6E4BF2]/20',
      iconBg: 'bg-[#F5F2FF]',
      iconColor: 'text-[#6E4BF2]',
    },
    highlightBadges: ['🎨 Bảng màu Stylist', '💡 Stylist Notes', '✨ Chuẩn tỷ lệ phối'],
  },
  {
    id: 4,
    stepNumber: 'BƯỚC 04',
    stepCount: '04',
    title: 'Thử đồ ảo & Lookbook',
    shortDesc:
      'Ướm thử trang phục trực quan lên vóc dáng thật, tự tin bước ra ngoài hoặc lưu trữ thành bộ lookbook cá nhân.',
    icon: Shirt,
    accent: {
      text: 'text-[#6E4BF2]',
      badgeBg: 'bg-[#F5F2FF] text-[#5334C7] border border-[#6E4BF2]/20',
      border: 'border-[#6E4BF2]/20',
      iconBg: 'bg-[#F5F2FF]',
      iconColor: 'text-[#6E4BF2]',
    },
    highlightBadges: ['📸 Poster Lookbook 2K', '👥 Bình chọn 5s', '📲 Xuất ảnh tức thì'],
  },
]

export interface HowItWorksStepsProps {
  onCollapse?: () => void
  night?: boolean
}

export function HowItWorksSteps({ onCollapse: _onCollapse, night = false }: HowItWorksStepsProps = {}) {
  const { ref, inView } = useInView({ threshold: 0.2, triggerOnce: true })

  return (
    <div ref={ref} className="relative">
      {/* Connecting animated warm-gold line (Desktop: horizontal, Mobile: vertical) */}
      <div className={`hidden lg:block pointer-events-none absolute top-12 left-12 right-12 h-0.5 -z-0 ${night ? 'bg-white/[0.08]' : 'bg-black/[0.06]'}`}>
        <div
          className="h-full bg-gradient-to-r from-[#8C6239] via-[#D4A86A] to-[#8C6239] transition-transform duration-1000 ease-out origin-left motion-reduce:!scale-x-100"
          style={{
            transform: inView ? 'scaleX(1)' : 'scaleX(0)',
          }}
        />
      </div>

      <div className={`lg:hidden pointer-events-none absolute top-8 bottom-8 left-8 w-0.5 -z-0 ${night ? 'bg-white/[0.08]' : 'bg-black/[0.06]'}`}>
        <div
          className="w-full bg-gradient-to-b from-[#8C6239] via-[#D4A86A] to-[#8C6239] transition-transform duration-1000 ease-out origin-top motion-reduce:!scale-y-100"
          style={{
            transform: inView ? 'scaleY(1)' : 'scaleY(0)',
          }}
        />
      </div>

      {/* 4 Steps Grid (Horizontal on desktop, vertical on mobile) */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 items-stretch relative z-10">
        {STEPS.map((step, idx) => {
          const Icon = step.icon
          const delayMs = idx * 80

          return (
            <div
              key={step.id}
              className={`group relative flex flex-col justify-between rounded-3xl border p-6 sm:p-7 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-lg motion-reduce:!opacity-100 motion-reduce:!transform-none motion-reduce:!transition-none ${
                night
                  ? 'border-white/[0.1] bg-[#332A22]/90 text-[#F3ECE3] hover:border-[#D4A86A]/45'
                  : 'border-black/[0.08] bg-[#FAF8F4]/95 text-[#241F1B] hover:border-[#8C6239]/40'
              }`}
              style={{
                opacity: inView ? 1 : 0,
                transform: inView ? 'translateY(0)' : 'translateY(20px)',
                transitionDuration: '500ms',
                transitionDelay: `${delayMs}ms`,
                transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
                willChange: 'opacity, transform',
              }}
            >
              <div>
                {/* Step number badge & icon */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className={`font-mono text-sm font-black ${night ? 'text-[#D4A86A]' : 'text-[#8C6239]'}`}>
                      {step.stepCount}
                    </span>
                    <span className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider border ${night ? 'border-[#D4A86A]/25 bg-[#D4A86A]/15 text-[#E6CFA8]' : 'border-[#8C6239]/20 bg-[#F3ECE1] text-[#6E4D2D]'}`}>
                      {step.stepNumber}
                    </span>
                  </div>

                  <div
                    className={`flex size-9 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6 ${
                      night ? 'bg-[#D4A86A]/15 text-[#D4A86A]' : 'bg-[#F3ECE1] text-[#8C6239]'
                    }`}
                  >
                    <Icon size={17} />
                  </div>
                </div>

                {/* Step Title */}
                <h3 className={`mt-5 font-display text-lg font-bold ${night ? 'text-[#F3ECE3]' : 'text-[#241F1B]'}`}>
                  {step.title}
                </h3>

                {/* Detailed Description */}
                <p
                  className={`mt-2 text-[13px] font-light leading-[1.7] ${night ? 'text-[#F3ECE3]/75' : 'text-[#241F1B]/70'}`}
                  style={{ textWrap: 'pretty' }}
                >
                  {step.shortDesc}
                </p>
              </div>

              {/* Feature Tags */}
              <div className={`mt-6 flex flex-wrap gap-1.5 border-t pt-3 ${night ? 'border-white/[0.08]' : 'border-black/[0.05]'}`}>
                {step.highlightBadges.map((badge, bIdx) => (
                  <span
                    key={bIdx}
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                      night
                        ? 'border-white/[0.1] bg-white/[0.06] text-[#F3ECE3]/85'
                        : 'border-[#8C6239]/15 bg-[#F3ECE1]/70 text-[#241F1B]/75'
                    }`}
                  >
                    {badge}
                  </span>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

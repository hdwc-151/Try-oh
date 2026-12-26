import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { t as tx } from '../../i18n'

type DestructionCountdownBarProps = {
  open: boolean
  durationSeconds?: number
  onCancel: () => void
  onComplete: () => void
}

type Particle = {
  x: number
  y: number
  vx: number
  vy: number
  rot: number
  vRot: number
  size: number
  alpha: number
  grow: number
  points?: Array<{ x: number; y: number }>
  kind: 'ash' | 'ember' | 'smoke'
}

function hash2(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

function noise2D(x: number, y: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)

  const a = hash2(ix, iy)
  const b = hash2(ix + 1, iy)
  const c = hash2(ix, iy + 1)
  const d = hash2(ix + 1, iy + 1)

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

function fbm2D(x: number, y: number): number {
  return (
    noise2D(x, y) * 0.55 +
    noise2D(x * 2.13 + 17.3, y * 2.13 + 9.1) * 0.3 +
    noise2D(x * 4.41 + 31.7, y * 4.41 + 5.7) * 0.15
  )
}

function drawRoundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

/**
 * Vẽ các đường vân than hồng dạng địa hình (topographic contour) neo theo tọa độ thanh,
 * sử dụng marching squares trên lưới thô để tạo hiệu ứng nứt cháy hữu cơ giống video.
 */
function drawContourVeins(
  ctx: CanvasRenderingContext2D,
  xStart: number,
  xEnd: number,
  yStart: number,
  yEnd: number,
  barX: number,
  barY: number,
) {
  const step = 4
  const minX = Math.floor((xStart - barX) / step) * step + barX
  const maxX = Math.ceil((xEnd - barX) / step) * step + barX
  const cols = Math.max(2, Math.floor((maxX - minX) / step))
  const rows = Math.max(2, Math.floor((yEnd - yStart) / step))

  const field = new Float32Array((cols + 1) * (rows + 1))
  for (let r = 0; r <= rows; r++) {
    const wy = (yStart + r * step - barY) * 0.085
    for (let c = 0; c <= cols; c++) {
      const wx = (minX + c * step - barX) * 0.085
      field[r * (cols + 1) + c] = fbm2D(wx, wy)
    }
  }

  const levels = [
    { t: 0.42, color: 'rgba(230, 82, 22, 0.72)', width: 1.15 },
    { t: 0.58, color: 'rgba(255, 145, 55, 0.85)', width: 0.95 },
  ]

  const interp = (v1: number, v2: number, t: number) => {
    const denom = v2 - v1
    if (Math.abs(denom) < 1e-5) return 0.5
    return Math.max(0, Math.min(1, (t - v1) / denom))
  }

  for (const { t, color, width } of levels) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.beginPath()

    for (let r = 0; r < rows; r++) {
      const y0 = yStart + r * step
      const y1 = y0 + step
      for (let c = 0; c < cols; c++) {
        const x0 = minX + c * step
        const x1 = x0 + step
        const idx = r * (cols + 1) + c
        const tl = field[idx]
        const tr = field[idx + 1]
        const br = field[idx + cols + 2]
        const bl = field[idx + cols + 1]

        const mask =
          (tl >= t ? 8 : 0) |
          (tr >= t ? 4 : 0) |
          (br >= t ? 2 : 0) |
          (bl >= t ? 1 : 0)

        if (mask === 0 || mask === 15) continue

        const top = { x: x0 + step * interp(tl, tr, t), y: y0 }
        const right = { x: x1, y: y0 + step * interp(tr, br, t) }
        const bottom = { x: x0 + step * interp(bl, br, t), y: y1 }
        const left = { x: x0, y: y0 + step * interp(tl, bl, t) }

        const seg = (p1: { x: number; y: number }, p2: { x: number; y: number }) => {
          ctx.moveTo(p1.x, p1.y)
          ctx.lineTo(p2.x, p2.y)
        }

        switch (mask) {
          case 1:
          case 14:
            seg(left, bottom)
            break
          case 2:
          case 13:
            seg(bottom, right)
            break
          case 3:
          case 12:
            seg(left, right)
            break
          case 4:
          case 11:
            seg(top, right)
            break
          case 5:
            seg(left, top)
            seg(bottom, right)
            break
          case 6:
          case 9:
            seg(top, bottom)
            break
          case 7:
          case 8:
            seg(left, top)
            break
          case 10:
            seg(top, right)
            seg(left, bottom)
            break
        }
      }
    }
    ctx.stroke()
  }
}

/**
 * Thanh tiến trình tự hủy nằm chính giữa màn hình với hiệu ứng cháy lan sát video:
 * - Mặt lửa chạy dọc chiều cao thanh và bốc lưỡi lửa lên trên
 * - Vùng than cháy xém (~52px) phía sau lửa với đường vân than hồng dạng địa hình
 * - Mép cháy răng cưa gồ ghề rã thành tàn tro đen bay sang phải và làn khói xám bốc chéo lên
 */
export function DestructionCountdownBar({
  open,
  durationSeconds = 10,
  onCancel,
  onComplete,
}: DestructionCountdownBarProps) {
  const [secondsLeft, setSecondsLeft] = useState(durationSeconds)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const completedRef = useRef(false)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  useEffect(() => {
    if (!open) {
      setSecondsLeft(durationSeconds)
      completedRef.current = false
      return
    }

    const totalMs = durationSeconds * 1000
    const start = performance.now()
    const particles: Particle[] = []
    let raf = 0

    // Offscreen canvas nhỏ để render lửa nhiễu FBM chân thực như shader (không bị nét vector cứng)
    const fireW = 96
    const fireH = 112
    const fireCanvas = document.createElement('canvas')
    fireCanvas.width = fireW
    fireCanvas.height = fireH
    const fireCtx = fireCanvas.getContext('2d')
    const fireImg = fireCtx ? fireCtx.createImageData(fireW, fireH) : null

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCancel()
      }
    }
    window.addEventListener('keydown', onKeyDown)

    const tick = (now: number) => {
      const elapsed = now - start
      const p = Math.min(1, elapsed / totalMs)
      const left = Math.max(0, Math.ceil((totalMs - elapsed) / 1000))
      setSecondsLeft(left)

      const canvas = canvasRef.current
      if (canvas) {
        const ctx = canvas.getContext('2d')
        if (ctx) {
          const cw = canvas.width
          const ch = canvas.height
          ctx.clearRect(0, 0, cw, ch)

          const barX = 28
          const barY = 78
          const barW = cw - 96
          const barH = 54

          // Mặt lửa chạy từ phải sang trái; vùng than xém rộng tối đa ~54px nằm bên phải mặt lửa
          const flameBaseX = barX + barW * (1 - p)
          const charWidth = Math.min(54, Math.max(0, barX + barW - flameBaseX))
          const ashBaseX = Math.min(barX + barW, flameBaseX + charWidth)

          const timeSec = elapsed * 0.001

          // Đường mép lửa uốn lượn dọc chiều cao thanh
          const getFlameX = (y: number) => {
            const ny = (y - barY) / barH
            const wave =
              Math.sin(ny * 6.5 + timeSec * 5.2) * 5.5 +
              Math.cos(ny * 13.0 - timeSec * 7.8) * 2.5 +
              (fbm2D(p * 10, ny * 3 + timeSec * 0.8) - 0.5) * 10
            return flameBaseX + wave
          }

          // Mép than rã thành tro bên phải: răng cưa sâu, gồ ghề kiểu giấy cháy
          const getAshEdgeX = (y: number) => {
            const ny = (y - barY) / barH
            const bite = Math.sin(ny * Math.PI) * 8 // phần giữa thanh bị khoét sâu hơn
            const jagged = (fbm2D(p * 14 + 4.2, ny * 8.5) - 0.5) * 24
            const fineTeeth = (noise2D(p * 26, ny * 28) - 0.5) * 8
            return Math.min(barX + barW, ashBaseX - bite + jagged + fineTeeth)
          }

          const isBurning = p > 0.006 && p < 0.996

          if (isBurning) {
            // Sinh làn khói xám bốc chéo lên trên về phía bên phải
            for (let s = 0; s < 2; s++) {
              if (Math.random() < 0.65) {
                particles.push({
                  x: flameBaseX + (Math.random() - 0.2) * 18,
                  y: barY - 6 + Math.random() * 16,
                  vx: 1.05 + Math.random() * 1.15,
                  vy: -(0.75 + Math.random() * 0.85),
                  rot: 0,
                  vRot: 0,
                  size: 16 + Math.random() * 18,
                  grow: 0.42 + Math.random() * 0.3,
                  alpha: 0.16,
                  kind: 'smoke',
                })
              }
            }

            // Sinh mảnh tàn tro đa giác đen rời ra từ mép than rã bên phải
            for (let i = 0; i < 3; i++) {
              const py = barY + 3 + Math.random() * (barH - 6)
              const px = getAshEdgeX(py)
              const isEmber = Math.random() < 0.12
              const r = isEmber ? 1.6 : 1.5 + Math.random() * 2.4
              particles.push({
                x: px + Math.random() * 6,
                y: py,
                vx: 0.45 + Math.random() * 1.25,
                vy: (Math.random() - 0.42) * 0.85,
                rot: Math.random() * Math.PI * 2,
                vRot: (Math.random() - 0.5) * 0.14,
                size: r,
                grow: 0,
                alpha: 0.85,
                points: isEmber
                  ? undefined
                  : [
                      { x: -r, y: -r * 0.6 },
                      { x: r * 0.9, y: -r * 0.8 },
                      { x: r * 0.7, y: r * 0.9 },
                      { x: -r * 0.5, y: r * 0.5 },
                    ],
                kind: isEmber ? 'ember' : 'ash',
              })
            }
          }

          // 1. Vẽ vệt khói xám mờ phía sau & làn khói bốc chéo lên phải
          if (isBurning && ashBaseX < barX + barW - 4) {
            const ghostGrad = ctx.createLinearGradient(ashBaseX - 8, 0, barX + barW, 0)
            ghostGrad.addColorStop(0, 'rgba(70, 65, 62, 0.12)')
            ghostGrad.addColorStop(0.55, 'rgba(90, 85, 80, 0.05)')
            ghostGrad.addColorStop(1, 'rgba(90, 85, 80, 0)')
            ctx.fillStyle = ghostGrad
            drawRoundedRectPath(ctx, barX, barY, barW, barH, 10)
            ctx.fill()
          }

          for (const pt of particles) {
            if (pt.kind !== 'smoke') continue
            const grad = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, pt.size)
            grad.addColorStop(0, `rgba(68, 63, 60, ${pt.alpha})`)
            grad.addColorStop(0.55, `rgba(82, 77, 73, ${pt.alpha * 0.55})`)
            grad.addColorStop(1, 'rgba(82, 77, 73, 0)')
            ctx.fillStyle = grad
            ctx.beginPath()
            ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2)
            ctx.fill()
          }

          // 2. Vẽ thanh bar chính & vùng than cháy xém
          ctx.save()
          drawRoundedRectPath(ctx, barX, barY, barW, barH, 10)
          ctx.clip()

          // Cắt bỏ phần bên phải của mép than rã
          if (p > 0.004) {
            ctx.beginPath()
            ctx.moveTo(barX - 4, barY - 4)
            for (let y = barY; y <= barY + barH; y += 2) {
              ctx.lineTo(getAshEdgeX(y), y)
            }
            ctx.lineTo(barX - 4, barY + barH + 4)
            ctx.closePath()
            ctx.clip()
          }

          // Vẽ lớp than cháy xém cho phần nằm giữa mặt lửa và mép rã
          ctx.fillStyle = '#25242B'
          ctx.fillRect(barX, barY, barW, barH)

          if (isBurning && charWidth > 3) {
            drawContourVeins(
              ctx,
              Math.max(barX, flameBaseX - 10),
              Math.min(barX + barW, ashBaseX + 16),
              barY,
              barY + barH,
              barX,
              barY,
            )

            // Ánh cam hắt nhẹ tại mép rã ngoài cùng
            ctx.strokeStyle = 'rgba(255, 160, 85, 0.55)'
            ctx.lineWidth = 1.2
            ctx.beginPath()
            for (let y = barY; y <= barY + barH; y += 2) {
              const ax = getAshEdgeX(y)
              if (y === barY) ctx.moveTo(ax, y)
              else ctx.lineTo(ax, y)
            }
            ctx.stroke()
          }

          // Clip phần còn nguyên vẹn bên trái mặt lửa để vẽ nền tối & chữ sắc nét
          ctx.save()
          ctx.beginPath()
          ctx.moveTo(barX - 4, barY - 4)
          for (let y = barY; y <= barY + barH; y += 2) {
            ctx.lineTo(getFlameX(y), y)
          }
          ctx.lineTo(barX - 4, barY + barH + 4)
          ctx.closePath()
          ctx.clip()

          ctx.fillStyle = '#161824'
          ctx.fillRect(barX, barY, barW, barH)

          ctx.fillStyle = '#FFFFFF'
          ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif'
          ctx.textBaseline = 'middle'
          ctx.fillText(tx('Tự hủy tài khoản sau {0}s', left), barX + 20, barY + barH / 2)

          // Vệt ám khói tối sát bên trái mặt lửa
          if (isBurning) {
            const sootGrad = ctx.createLinearGradient(flameBaseX - 42, 0, flameBaseX + 6, 0)
            sootGrad.addColorStop(0, 'rgba(22, 24, 36, 0)')
            sootGrad.addColorStop(0.65, 'rgba(42, 34, 32, 0.55)')
            sootGrad.addColorStop(1, 'rgba(255, 115, 35, 0.55)')
            ctx.fillStyle = sootGrad
            ctx.fillRect(flameBaseX - 44, barY, 56, barH)
          }
          ctx.restore()
          ctx.restore()

          // 3. Vẽ quầng sáng cam + lửa nhiễu FBM chân thực (billowing fire + detached wisps)
          if (isBurning) {
            const midFlameX = getFlameX(barY + barH * 0.5)
            const flameFade = Math.min(1, p / 0.035) * Math.min(1, (1 - p) / 0.035)

            // Hào quang cam dịu hình tròn (dùng arc thay vì fillRect để không bị vệt cạnh hộp)
            const halo = ctx.createRadialGradient(midFlameX, barY + barH * 0.45, 4, midFlameX, barY + barH * 0.45, 56)
            halo.addColorStop(0, `rgba(255, 120, 30, ${0.36 * flameFade})`)
            halo.addColorStop(0.5, `rgba(255, 70, 15, ${0.14 * flameFade})`)
            halo.addColorStop(1, 'rgba(255, 60, 10, 0)')
            ctx.fillStyle = halo
            ctx.beginPath()
            ctx.arc(midFlameX, barY + barH * 0.45, 56, 0, Math.PI * 2)
            ctx.fill()

            if (fireCtx && fireImg) {
              const data = fireImg.data
              const originX = flameBaseX - fireW / 2
              const originY = barY - 48

              for (let py = 0; py < fireH; py++) {
                const worldY = originY + py
                const ny = (worldY - barY) / barH
                const clampedY = Math.max(barY, Math.min(barY + barH, worldY))
                let centerX = getFlameX(clampedY)
                if (ny < 0) {
                  centerX += Math.sin(ny * 3.5 - timeSec * 4.2) * 5 + (-ny) * 7
                }

                let halfW = 14.5 + Math.sin(Math.max(0, Math.min(1, ny)) * Math.PI) * 3.5
                if (ny < 0) {
                  halfW = 15 * Math.max(0, 1 + ny * 1.15)
                } else if (ny > 1) {
                  halfW = 14.5 * Math.max(0, 1 - (ny - 1) * 5.5)
                }

                const aboveFade = ny < 0 ? Math.max(0, 1 + ny * 1.1) : 0

                for (let px = 0; px < fireW; px++) {
                  const idx = (py * fireW + px) * 4
                  const dx = Math.abs(originX + px - centerX)

                  if (dx > 28 || (halfW <= 0.2 && aboveFade <= 0.02)) {
                    data[idx + 3] = 0
                    continue
                  }

                  const n = fbm2D(px * 0.13 + timeSec * 0.55, py * 0.11 + timeSec * 4.4)
                  const radial = halfW > 0.5 ? Math.max(0, 1 - dx / halfW) : 0

                  let heat = 0
                  if (ny >= 0 && ny <= 1) {
                    heat = radial * (0.46 + n * 0.88) + (n - 0.48) * 0.28 * (radial > 0.04 ? 1 : 0)
                  } else if (ny < 0) {
                    const wisp = fbm2D(px * 0.2 + 9.1, py * 0.15 + timeSec * 5.6)
                    heat =
                      radial * (0.26 + n * 0.94) +
                      (wisp - 0.56) * 0.62 * aboveFade * (dx < 21 ? 1 : 0)
                  } else {
                    heat = radial * (0.4 + n * 0.7)
                  }

                  if (heat <= 0.16) {
                    data[idx + 3] = 0
                    continue
                  }

                  const t = Math.min(1, (heat - 0.16) / 0.84)
                  const r = t < 0.25 ? 215 + (t / 0.25) * 40 : 255
                  const g =
                    t < 0.35
                      ? 45 + (t / 0.35) * 95
                      : t < 0.72
                        ? 140 + ((t - 0.35) / 0.37) * 90
                        : 230 + ((t - 0.72) / 0.28) * 25
                  const b =
                    t < 0.5
                      ? 10
                      : t < 0.8
                        ? 10 + ((t - 0.5) / 0.3) * 115
                        : 125 + ((t - 0.8) / 0.2) * 110
                  const a = Math.min(255, Math.round(Math.pow(t, 0.7) * 255 * flameFade))

                  data[idx] = r
                  data[idx + 1] = g
                  data[idx + 2] = b
                  data[idx + 3] = a
                }
              }

              fireCtx.putImageData(fireImg, 0, 0)
              ctx.save()
              ctx.imageSmoothingEnabled = true
              ctx.drawImage(fireCanvas, originX, originY)
              ctx.restore()
            }
          }

          // 4. Cập nhật & vẽ hạt tàn tro / tia lửa / khói
          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i]
            pt.x += pt.vx
            pt.y += pt.vy
            pt.rot += pt.vRot
            pt.size += pt.grow
            pt.alpha -= pt.kind === 'smoke' ? 0.0032 : 0.013
            if (pt.alpha <= 0) {
              particles.splice(i, 1)
              continue
            }
            if (pt.kind === 'smoke') continue

            ctx.save()
            ctx.translate(pt.x, pt.y)
            ctx.rotate(pt.rot)
            if (pt.kind === 'ember') {
              ctx.fillStyle = `rgba(255, 165, 55, ${pt.alpha})`
              ctx.fillRect(-pt.size / 2, -pt.size / 2, pt.size, pt.size)
            } else if (pt.points) {
              ctx.fillStyle = `rgba(34, 32, 36, ${pt.alpha})`
              ctx.beginPath()
              ctx.moveTo(pt.points[0].x, pt.points[0].y)
              for (let j = 1; j < pt.points.length; j++) {
                ctx.lineTo(pt.points[j].x, pt.points[j].y)
              }
              ctx.closePath()
              ctx.fill()
            }
            ctx.restore()
          }
        }
      }

      if (p >= 1) {
        if (!completedRef.current) {
          completedRef.current = true
          onCompleteRef.current()
        }
        return
      }
      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, durationSeconds, onCancel])

  if (!open) return null

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-live="assertive"
      aria-label={tx('Tài khoản sẽ bị xóa sau {0} giây', secondsLeft)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[3px]"
    >
      <div className="flex flex-col items-center gap-2">
        <canvas
          ref={canvasRef}
          width={450}
          height={164}
          className="h-auto w-[min(92vw,450px)] select-none"
        />
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex h-[44px] items-center gap-1.5 rounded-xl border border-black/15 bg-white px-5 text-xs font-bold text-ink shadow-[0_12px_32px_rgba(0,0,0,0.25)] transition hover:bg-stone-100 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C6239]"
        >
          <X size={14} />
          <span>{tx('Hủy yêu cầu')}</span>
        </button>
      </div>
    </div>
  )
}

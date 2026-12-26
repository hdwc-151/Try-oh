import { BufferAttribute, BufferGeometry, Mesh, type Material } from 'three'
import { prefersReducedMotion } from '../motion'

const TAU = Math.PI * 2
/**
 * Lò xo luôn chạy theo bước cố định, không theo thời gian khung hình: khung hình dài ngắn thất thường
 * làm các đỉnh cạnh nhau rung ngược pha rồi khuếch đại tới khi mặt vải vỡ vụn.
 */
const STEP = 1 / 120
const STIFFNESS = 620
/** Kéo vận tốc các đỉnh cạnh nhau về gần nhau, để nếp gấp luôn mềm. */
const VISCOSITY = 5
const DAMPING = Math.exp(-STEP * 2.6)
const MAX_PUSH = 5
const cap = (value: number) => Math.min(MAX_PUSH, Math.max(-MAX_PUSH, value))

/** Thứ đang chạm vào vải: con trỏ của khách hoặc người mẫu vừa đi qua. */
export type ClothTouch = { on: boolean; over: number; x: number; y: number; vx: number; vy: number }

/**
 * Một cánh rèm: dáng xếp ly tính sẵn cộng với một trường lò xo ở từng đỉnh, nhờ vậy cú chạm và tốc độ kéo lan qua mặt vải.
 * Chạy mỗi khung hình trên vài nghìn đỉnh nên dùng mảng phẳng và tính sẵn mọi thứ không đổi theo thời gian.
 */
export class ClothPanel {
  readonly mesh: Mesh<BufferGeometry, Material>
  private readonly geometry = new BufferGeometry()
  private readonly position: Float32Array
  private readonly normal: Float32Array
  private readonly shade: Float32Array
  private readonly uv: Float32Array
  /** Độ lệch và vận tốc lò xo so với dáng xếp ly. */
  private readonly offset: Float32Array
  private readonly velocity: Float32Array
  /** Độ mở của từng hàng: gấu rèm chạy theo sau mép trên. */
  private readonly rowOpen: Float32Array
  private readonly foldCos: Float32Array
  private readonly foldSin: Float32Array
  private readonly foldDepth: Float32Array
  private readonly breeze: Float32Array
  private readonly rippleSin: Float32Array
  private readonly rippleCos: Float32Array
  private width = 2
  /** Thời gian chưa mô phỏng tới. */
  private pending = 0
  private awake = false
  private draped = false

  constructor(readonly side: -1 | 1, private readonly cols: number, private readonly rows: number, material: Material) {
    const count = (cols + 1) * (rows + 1)
    this.position = new Float32Array(count * 3)
    this.normal = new Float32Array(count * 3)
    this.shade = new Float32Array(count * 3).fill(1)
    this.uv = new Float32Array(count * 2)
    this.offset = new Float32Array(count * 3)
    this.velocity = new Float32Array(count * 3)
    this.rowOpen = new Float32Array(rows + 1)
    this.foldCos = new Float32Array(count)
    this.foldSin = new Float32Array(count)
    this.foldDepth = new Float32Array(count)
    this.breeze = new Float32Array(cols + 1)
    this.rippleSin = new Float32Array(cols + 1)
    this.rippleCos = new Float32Array(cols + 1)

    const index: number[] = []
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const a = row * (cols + 1) + col, b = a + 1, c = a + cols + 1, d = c + 1
        if (side < 0) index.push(a, c, b, b, c, d)
        else index.push(a, b, c, b, d, c)
      }
    }
    this.geometry.setIndex(index)
    this.geometry.setAttribute('position', new BufferAttribute(this.position, 3))
    this.geometry.setAttribute('normal', new BufferAttribute(this.normal, 3))
    this.geometry.setAttribute('color', new BufferAttribute(this.shade, 3))
    this.geometry.setAttribute('uv', new BufferAttribute(this.uv, 2))
    this.mesh = new Mesh(this.geometry, material)
    this.mesh.frustumCulled = false
  }

  layout(width: number) {
    this.width = width
    const { cols, rows, side } = this
    const folds = Math.max(3, Math.round(width * 2.1))
    for (let row = 0, i = 0; row <= rows; row++) {
      for (let col = 0; col <= cols; col++, i++) {
        const s = col / cols, y = row / rows
        const phase = s * folds * TAU + 0.55 * Math.sin(y * 2.6 + side * 1.3) + 0.3 * Math.sin(s * 9 + side)
        this.uv[i * 2] = (side * (1 - s)) / 2 + 0.5
        this.uv[i * 2 + 1] = 1 - y
        this.foldCos[i] = Math.cos(phase)
        this.foldSin[i] = Math.sin(phase)
        this.foldDepth[i] = Math.cos(phase) + 0.22 * Math.cos(2 * phase + 0.7)
      }
    }
    this.geometry.attributes.uv.needsUpdate = true
  }

  update(dt: number, time: number, open: number, touch: ClothTouch, top: number, hem: number) {
    const { cols, rows, side, width, position, shade, rowOpen, foldCos, foldSin, foldDepth, breeze, rippleSin, rippleCos } = this
    const calm = prefersReducedMotion()
    const closed = (width / 2) * 1.02 + 0.022
    const gathered = Math.min(0.24, width * 0.075)
    const step = Math.min(dt, 1 / 30)
    if (touch.on && !calm) this.awake = true

    // Khung hình đầu tiên đứng sẵn ở độ mở hiện tại, không trượt từ trạng thái khép.
    if (!this.draped) rowOpen.fill(open)
    this.draped = true

    for (let col = 0; col <= cols; col++) {
      const s = col / cols
      breeze[col] = calm ? 0 : 0.011 * Math.sin(time * 0.8 + s * 4 + side)
      rippleSin[col] = calm ? 0 : 0.007 * Math.sin(time * 1.6 + s * 10)
      rippleCos[col] = calm ? 0 : 0.007 * Math.cos(time * 1.6 + s * 10)
    }

    for (let row = 0, i = 0; row <= rows; row++) {
      const y = row / rows
      rowOpen[row] += (open - rowOpen[row]) * (calm ? 1 : 1 - Math.exp(-step * (11 - 6.5 * y)))
      const q = rowOpen[row]
      const tie = Math.exp(-Math.pow((y - 0.56) / 0.17, 2))
      const span = closed + (gathered * (1 - 0.42 * tie * q) * (1 + 0.12 * y * q) - closed) * q
      const depth = (0.03 + 0.032 * q) * (0.6 + 0.4 * y)
      const rowY = top + (hem - top) * y
      const cosY = Math.cos(y * 3), sinY = Math.sin(y * 3)
      const darkest = 0.8 - 0.3 * q
      const sway = 0.012 * (1 + q) * side
      const edge = side * width * 0.51

      for (let col = 0; col <= cols; col++, i++) {
        const k = i * 3, fold = foldDepth[i]
        const baseX = edge - side * (col / cols) * span + sway * foldSin[i]
        const baseY = rowY + 0.008 * foldCos[i] * y
        const baseZ = depth * fold + y * (breeze[col] + rippleSin[col] * cosY - rippleCos[col] * sinY) + 0.05 * q * y

        position[k] = baseX
        position[k + 1] = baseY
        position[k + 2] = baseZ

        let light = (fold + 1.1) / 1.8
        light = light < 0 ? 0 : light > 1 ? 1 : light
        const tone = darkest + (1 - darkest) * light * light * (3 - 2 * light)
        shade[k] = tone
        shade[k + 1] = tone * tone
        shade[k + 2] = tone
      }
    }

    if (this.awake && !calm) {
      this.pending = Math.min(this.pending + dt, 6 * STEP)
      for (; this.pending >= STEP; this.pending -= STEP) this.simulate(touch)
      this.applyOffsets(touch.on)
    }
    this.updateNormals()
    const { position: p, color, normal } = this.geometry.attributes
    p.needsUpdate = color.needsUpdate = normal.needsUpdate = true
  }

  /** Một bước lò xo; `position` lúc này còn là dáng xếp ly, chưa cộng độ lệch. */
  private simulate(touch: ClothTouch) {
    const { cols, rows, position, offset, velocity } = this
    const stride = (cols + 1) * 3
    const pushX = cap(touch.vx), pushY = cap(touch.vy)
    const pushZ = Math.min(6, Math.abs(touch.vx) + Math.abs(touch.vy)) * 2.2 - 9 * touch.over
    for (let row = 0, k = 0; row <= rows; row++) {
      const hold = 20 + 260 * Math.pow(1 - row / rows, 5)
      for (let col = 0; col <= cols; col++, k += 3) {
        const left = col ? -3 : 0, right = col < cols ? 3 : 0
        const up = row ? -stride : 0, down = row < rows ? stride : 0
        let near = 0
        if (touch.on) {
          const dx = position[k] - touch.x, dy = position[k + 1] - touch.y, distance = dx * dx + dy * dy
          if (distance < 0.12) near = Math.exp(-distance / 0.022)
        }
        for (let axis = 0; axis < 3; axis++) {
          const i = k + axis, o = offset[i], v = velocity[i]
          const pull = offset[i + left] + offset[i + right] + offset[i + up] + offset[i + down] - 4 * o
          const drag = velocity[i + left] + velocity[i + right] + velocity[i + up] + velocity[i + down] - 4 * v
          const push = axis === 0 ? pushX * 5.5 : axis === 1 ? pushY * 3.5 : pushZ
          velocity[i] = (v + (pull * STIFFNESS + drag * VISCOSITY - hold * o + near * push) * STEP) * DAMPING
        }
      }
    }
    for (let i = 0; i < offset.length; i++) {
      const limit = i % 3 === 1 ? 0.2 : 0.3
      const next = offset[i] + velocity[i] * STEP
      offset[i] = next > limit ? limit : next < -limit ? -limit : next
    }
  }

  /** Cộng độ lệch vào dáng xếp ly, rồi cho vải nghỉ khi không còn rung. */
  private applyOffsets(touched: boolean) {
    const { position, offset, velocity } = this
    let peak = 0
    for (let i = 0; i < offset.length; i++) {
      position[i] += offset[i]
      peak = Math.max(peak, Math.abs(offset[i]))
    }
    if (!touched && peak < 2e-4) {
      this.awake = false
      this.pending = 0
      offset.fill(0)
      velocity.fill(0)
    }
  }

  private updateNormals() {
    const { cols, rows, position: p, normal, side } = this
    const stride = (cols + 1) * 3
    for (let row = 0, k = 0; row <= rows; row++) {
      for (let col = 0; col <= cols; col++, k += 3) {
        const left = col ? k - 3 : k, right = col < cols ? k + 3 : k
        const up = row ? k - stride : k, down = row < rows ? k + stride : k
        const ax = p[right] - p[left], ay = p[right + 1] - p[left + 1], az = p[right + 2] - p[left + 2]
        const bx = p[down] - p[up], by = p[down + 1] - p[up + 1], bz = p[down + 2] - p[up + 2]
        const x = (ay * bz - az * by) * side, y = (az * bx - ax * bz) * side, z = (ax * by - ay * bx) * side
        const scale = 1 / (Math.sqrt(x * x + y * y + z * z) || 1)
        normal[k] = x * scale
        normal[k + 1] = y * scale
        normal[k + 2] = z * scale
      }
    }
  }
}

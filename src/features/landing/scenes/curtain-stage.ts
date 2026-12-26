import { CanvasTexture, Color, DirectionalLight, DoubleSide, HemisphereLight, MeshPhysicalMaterial, SRGBColorSpace } from 'three'
import { prefersReducedMotion } from '../motion'
import { PRINT_FONT, printFontReady } from '../print-font'
import { ClothPanel, type ClothTouch } from './cloth-panel'
import { COLORS, Stage } from './stage'

const TOP = 1.12
const NARROW = 1.4

type CurtainOptions = {
  /** Chữ in trên vải. */
  print: string
  /** Bề ngang chữ so với bề ngang rèm. */
  printWidth: number
  /** Độ cao gấu rèm. */
  hem: number
  /** Nền trong suốt để rèm phủ lên phần trang phía sau. */
  overlay?: boolean
}

export class CurtainStage extends Stage {
  /** 0 là rèm khép kín, 1 là mở hết. */
  open = 0
  /** Đẩy hai cánh rèm ra ngoài mép màn hình. */
  away = 0
  protected readonly panels: ClothPanel[]
  private readonly cloth: CanvasTexture
  private readonly sun = new DirectionalLight('#ffffff', 2.1)
  private readonly sky = new HemisphereLight('#ffffff', '#ff8fa0', 1.75)
  private repaint = 0

  constructor(canvas: HTMLCanvasElement, private readonly options: CurtainOptions) {
    super(canvas, { alpha: options.overlay })
    this.cloth = new CanvasTexture(document.createElement('canvas'))
    this.cloth.colorSpace = SRGBColorSpace
    this.cloth.anisotropy = 8
    const fabric = new MeshPhysicalMaterial({
      map: this.cloth, vertexColors: true, side: DoubleSide,
      roughness: 0.78, specularIntensity: 0.35, sheen: 0.16, sheenRoughness: 0.5, sheenColor: new Color('#ff9aa6'),
    })
    const small = window.innerWidth < 700
    this.panels = ([-1, 1] as const).map(side => new ClothPanel(side, small ? 60 : 108, small ? 28 : 44, fabric))
    this.scene.add(...this.panels.map(panel => panel.mesh))

    this.sun.position.set(-2.6, 1.6, 2.6)
    const rim = new DirectionalLight('#c9d2ff', 0.55)
    rim.position.set(3, 0.6, 1.2)
    this.scene.add(this.sky, this.sun, rim)

    this.resize()
    this.layoutPanels()
    this.paint()
    if (!printFontReady(options.print)) document.fonts.ready.then(() => this.paint(), () => {})
  }

  setNight(night: boolean) {
    this.sun.intensity = night ? 1.5 : 2.1
    this.sky.intensity = night ? 1.25 : 1.75
  }

  protected override onResize() {
    this.layoutPanels()
    window.clearTimeout(this.repaint)
    this.repaint = window.setTimeout(() => this.paint(), 60)
  }

  private layoutPanels() {
    this.panels.forEach(panel => panel.layout(this.width))
  }

  private paint() {
    if (this.disposed) return
    const { print, printWidth, hem } = this.options
    const canvas = this.cloth.image as HTMLCanvasElement
    const width = this.pixelWidth < 700 ? 2048 : 4096
    const height = Math.round((width * (TOP - hem)) / this.width)
    canvas.width = width
    canvas.height = Math.min(4096, height)
    const pen = canvas.getContext('2d')
    if (!pen) return
    pen.scale(1, canvas.height / height)
    pen.fillStyle = COLORS.coral
    pen.fillRect(0, 0, width, height)

    const narrow = this.width < NARROW
    const setSize = (size: number) => {
      pen.font = `800 ${size}px ${PRINT_FONT}, "Arial Black", sans-serif`
      if ('fontStretch' in pen) pen.fontStretch = 'expanded'
    }
    pen.fillStyle = COLORS.navy
    pen.textAlign = 'center'
    pen.textBaseline = 'alphabetic'
    // Màn hình hẹp: chữ cuối xuống dòng riêng để cả hai dòng đủ to.
    const lines = narrow && print.includes(' ') ? print.split(/ (?=\S+$)/) : [print]
    setSize(400)
    const widest = Math.max(...lines.map(line => pen.measureText(line).width))
    const size = Math.min((400 * width * (narrow ? 0.84 : printWidth)) / widest, height * 0.62)
    setSize(size)
    const middle = height * (narrow ? 0.4 : 0.47)
    lines.forEach((line, i) => pen.fillText(line, width / 2, middle + size * 0.3 + (i - (lines.length - 1) / 2) * size * 0.98))

    // Hai đường chỉ may ở gấu rèm.
    const unit = width / (this.width * 500)
    pen.strokeStyle = 'rgba(20,26,60,.7)'
    pen.lineWidth = 1.6 * unit
    pen.setLineDash([9 * unit, 6 * unit])
    for (const inset of [20, 27]) {
      pen.beginPath()
      pen.moveTo(0, height - inset * unit)
      pen.lineTo(width, height - inset * unit)
      pen.stroke()
    }
    // Đổi cỡ canvas thì phải bỏ texture cũ trên card đồ hoạ, nếu không ảnh mới không lên.
    this.cloth.dispose()
    this.cloth.needsUpdate = true
  }

  protected update(dt: number, time: number) {
    this.drape(dt, time)
  }

  /** `push` là chuyển động của người mẫu làm vải lay khi khách không chạm vào rèm. */
  protected drape(dt: number, time: number, push = 0) {
    const pointer = this.pointer
    const touched = Boolean(pointer.over) || Math.abs(pointer.vx) > 0.02
    for (const panel of this.panels) {
      panel.mesh.position.x = panel.side * this.away * 0.5
      const touch: ClothTouch = touched || !push || prefersReducedMotion()
        ? { ...pointer, on: touched }
        : { on: true, over: 0, x: panel.side * (this.width / 2 - 0.2), y: -0.05, vx: push * 1.5, vy: 0 }
      panel.update(dt, time, this.open, touch, TOP, this.options.hem)
    }
  }

  override dispose() {
    window.clearTimeout(this.repaint)
    super.dispose()
  }
}

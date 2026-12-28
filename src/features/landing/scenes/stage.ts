import {
  CanvasTexture, Mesh, MeshBasicMaterial, NoToneMapping, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace,
  Texture, Vector3, WebGLRenderer, type Material, type Object3D,
} from 'three'
import { landingImage } from '../landing-images'

export const COLORS = { coral: '#FF5A6E', navy: '#141A3C', sky: '#C9D2FF', disc: '#1F2750' }

/** Cỡ ảnh [rộng, cao]: dựng khung hình đúng tỉ lệ trước khi ảnh tải xong. */
const IMAGE_SIZES: Record<string, [number, number]> = {
  'hero-32': [354, 900], 'hero-33': [287, 900], 'hero-34': [308, 900], 'hero-35': [287, 900], 'hero-36': [305, 900], 'hero-37': [370, 900],
  'look-04': [398, 1040], 'look-08': [352, 1040], 'look-10': [322, 1040],
  '04-boots': [163, 256], '04-cap': [256, 241], '04-dress': [179, 256], '04-jacket': [256, 237], '04-socks': [220, 256],
  '08-knit': [256, 226], '08-skirt': [216, 256], '08-slingbacks': [186, 256],
  '10-blouse': [226, 256], '10-scarf': [237, 256], '10-slingbacks': [181, 256], '10-trench': [245, 256], '10-trousers': [134, 256],
  'basic-onepiece-05': [311, 560], 'basic-tops-08': [560, 538], 'basic-tops-18': [560, 519], 'basic-tops-21': [552, 560], 'basic-tops-25': [552, 560],
  'boho-bottoms-01': [454, 560], 'boho-outerwear-05': [560, 389], 'boho-outerwear-09': [560, 496], 'business-outerwear-09': [550, 560],
  'coquette-outerwear-08': [560, 510], 'coquette-outerwear-09': [560, 478], 'dark-academia-bottoms-09': [492, 560],
  'dark-academia-outerwear-05': [377, 560], 'minimal-outerwear-03': [416, 560],
}

export function imageTexture(id: string) {
  const [width, height] = IMAGE_SIZES[id]
  const map = new Texture<HTMLImageElement>()
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 8
  const image = new Image()
  image.onload = () => { map.image = image; map.needsUpdate = true }
  image.src = landingImage(id)
  return { map, ratio: width / height }
}

export type Cutout = { mesh: Mesh<PlaneGeometry, MeshBasicMaterial>; ratio: number; height: number }

export function cutout(id: string, height: number): Cutout {
  const { map, ratio } = imageTexture(id)
  const material = new MeshBasicMaterial({ map, transparent: true, alphaTest: 0.02, depthWrite: false })
  return { mesh: new Mesh(new PlaneGeometry(height * ratio, height), material), ratio, height }
}

export function softShadow(width: number, height: number, alpha = 0.4) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const pen = canvas.getContext('2d')!
  pen.setTransform(1, 0, 0, 0.25, 0, 0)
  const fade = pen.createRadialGradient(128, 128, 0, 128, 128, 128)
  fade.addColorStop(0, `rgba(20,26,60,${alpha})`)
  fade.addColorStop(0.55, `rgba(20,26,60,${alpha * 0.35})`)
  fade.addColorStop(1, 'rgba(20,26,60,0)')
  pen.fillStyle = fade
  pen.fillRect(0, 0, 256, 256)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  return new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map, transparent: true, depthWrite: false }))
}

/** Con trỏ tính theo đơn vị cảnh; nx, ny từ -1 đến 1. */
export type Pointer = { x: number; y: number; vx: number; vy: number; over: number; nx: number; ny: number }

/** Phần chung của mọi cảnh. Chiều cao khung nhìn luôn là 2 đơn vị ở z = 0, chiều rộng là `width`. */
export abstract class Stage {
  protected readonly renderer: WebGLRenderer
  protected readonly scene = new Scene()
  protected readonly camera: PerspectiveCamera
  protected readonly host: HTMLElement
  protected readonly pointer: Pointer = { x: 9, y: 9, vx: 0, vy: 0, over: 0, nx: 0, ny: 0 }
  protected width = 2
  protected disposed = false
  pixelWidth = 1
  pixelHeight = 1
  private visible = false
  private slowness = 0
  private lowDetail = false
  private readonly resizing = new ResizeObserver(() => this.resize())
  private readonly watching = new IntersectionObserver(entries => {
    this.visible = entries[entries.length - 1].isIntersecting
  }, { rootMargin: '80px' })

  constructor(protected readonly canvas: HTMLCanvasElement, { fov = 28, alpha = false } = {}) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha, powerPreference: 'high-performance' })
    this.renderer.toneMapping = NoToneMapping
    this.camera = new PerspectiveCamera(fov, 1, 0.1, 50)
    this.camera.position.z = 1 / Math.tan((fov * Math.PI) / 360)
    this.host = canvas.parentElement!
    this.host.addEventListener('pointermove', this.trackPointer)
    this.host.addEventListener('pointerleave', this.releasePointer)
    this.resizing.observe(canvas)
    this.watching.observe(canvas)
  }

  protected abstract update(dt: number, time: number): void
  protected onResize() {}
  abstract setNight(night: boolean): void

  protected readonly trackPointer = (event: PointerEvent) => {
    const box = this.canvas.getBoundingClientRect()
    const pointer = this.pointer
    const x = (((event.clientX - box.left) / box.width) * 2 - 1) * (this.width / 2)
    const y = 1 - ((event.clientY - box.top) / box.height) * 2
    if (pointer.over) {
      pointer.vx += (x - pointer.x) * 14
      pointer.vy += (y - pointer.y) * 14
    }
    Object.assign(pointer, { x, y, nx: x / (this.width / 2), ny: y, over: 1 })
  }

  private readonly releasePointer = () => { this.pointer.over = 0 }

  /** Lớp con gọi một lần ở cuối hàm dựng, khi mọi thứ `onResize` cần đã có. */
  protected resize() {
    const width = this.canvas.clientWidth
    const height = this.canvas.clientHeight
    if (this.disposed || !width || !height || (width === this.pixelWidth && height === this.pixelHeight)) return
    this.pixelWidth = width
    this.pixelHeight = height
    this.renderer.setPixelRatio(this.lowDetail ? 1 : Math.min(window.devicePixelRatio || 1, width * height > 1.6e6 ? 1.25 : 1.75))
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.width = (2 * width) / height
    this.onResize()
    if (this.visible) this.renderer.render(this.scene, this.camera)
  }

  frame(dt: number, time: number) {
    if (!this.visible) return
    // Máy chạy chậm đều đều: vẽ ít điểm ảnh hơn để khỏi giật.
    this.slowness = this.slowness * 0.97 + (dt > 0.028 ? 0.03 : 0)
    if (this.slowness > 0.75 && !this.lowDetail) {
      this.lowDetail = true
      this.renderer.setPixelRatio(1)
      this.renderer.setSize(this.pixelWidth, this.pixelHeight, false)
    }
    const damping = Math.exp(-dt * 7)
    this.pointer.vx *= damping
    this.pointer.vy *= damping
    this.update(dt, time)
    this.renderer.render(this.scene, this.camera)
  }

  /** Đổi một điểm trong cảnh (bị ghi đè) ra điểm ảnh trên canvas. */
  toPixels(point: Vector3): [number, number] {
    point.project(this.camera)
    return [((point.x + 1) / 2) * this.pixelWidth, ((1 - point.y) / 2) * this.pixelHeight]
  }

  dispose() {
    this.disposed = true
    this.resizing.disconnect()
    this.watching.disconnect()
    this.host.removeEventListener('pointermove', this.trackPointer)
    this.host.removeEventListener('pointerleave', this.releasePointer)
    this.scene.traverse(disposeObject)
    if (this.scene.background instanceof Texture) this.scene.background.dispose()
    this.renderer.dispose()
  }
}

function disposeObject(object: Object3D) {
  const { geometry, material } = object as Partial<Mesh>
  geometry?.dispose()
  for (const item of material ? [material].flat() : []) {
    const { map, uniforms } = item as Material & { map?: Texture | null; uniforms?: { map?: { value?: Texture } } }
    map?.dispose()
    uniforms?.map?.value?.dispose()
    item.dispose()
  }
}

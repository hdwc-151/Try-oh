import {
  BoxGeometry, CatmullRomCurve3, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, Raycaster, TubeGeometry, Vector2, Vector3,
} from 'three'
import { clamp, mix, prefersReducedMotion } from '../motion'
import { COLORS, Stage, imageTexture } from './stage'

export type RailPiece = { id: string; height: number; /** Quần, váy: kẹp thay cho móc vai. */ clipped?: boolean }

type Garment = {
  group: Group
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>
  rest: Float32Array
  width: number
  height: number
  swing: number
  swingSpeed: number
}

const ROD_Y = 0.84
const HOOK = 0.224
/** Kéo chừng này điểm ảnh thì sang món kế tiếp. */
const DRAG_STEP = 130

const tube = (points: [number, number, number][], radius: number, closed = false) =>
  new TubeGeometry(new CatmullRomCurve3(points.map(point => new Vector3(...point)), closed, 'catmullrom', 0.35), points.length * 10, radius, 8, closed)

/** Thanh treo đồ: món đang chọn xoay ra phía trước, các món còn lại xếp nghiêng hai bên. */
export class RailStage extends Stage {
  /** Vị trí muốn tới, có thể lẻ khi đang kéo. */
  target: number
  /** Khách đã tự chọn món thì cuộn trang không đổi món nữa. */
  touched = false
  private readonly garments: Garment[]
  private readonly metal = new MeshStandardMaterial({ color: COLORS.navy, roughness: 0.32, metalness: 0.35 })
  private readonly ray = new Raycaster()
  private current: number
  private picked = -1
  private drag: { x: number; from: number; moved: number } | null = null

  constructor(canvas: HTMLCanvasElement, pieces: RailPiece[], start: number, private readonly onPick: (index: number) => void) {
    super(canvas, { fov: 24, alpha: true })
    this.target = this.current = start
    const light = new DirectionalLight('#fff', 2.4)
    light.position.set(-1, 3, 3)
    const rod = new Mesh(new CylinderGeometry(0.017, 0.017, 14, 16), this.metal)
    rod.rotation.z = Math.PI / 2
    rod.position.y = ROD_Y
    this.scene.add(new HemisphereLight('#fff', '#8f9be0', 2.2), light, rod)
    this.garments = this.hang(pieces)
    this.host.addEventListener('pointerdown', this.startDrag)
    this.host.addEventListener('pointermove', this.moveDrag)
    this.host.addEventListener('pointerup', this.endDrag)
    this.host.addEventListener('pointercancel', this.endDrag)
    this.resize()
  }

  get dragging() { return this.drag !== null }

  step(by: number) {
    this.target = clamp(Math.round(this.target) + by, 0, this.garments.length - 1)
    this.touched = true
  }

  setNight(night: boolean) { this.metal.color.set(night ? COLORS.sky : COLORS.navy) }

  private hang(pieces: RailPiece[]): Garment[] {
    const clip = new MeshStandardMaterial({ color: COLORS.coral, roughness: 0.5 })
    const curl = Array.from({ length: 9 }, (_, i): [number, number, number] => {
      const angle = Math.PI * (1.08 - (i * 1.3) / 8)
      return [Math.cos(angle) * 0.027, 0.215 + Math.sin(angle) * 0.027, 0]
    })
    const hook = tube([...curl, [0.006, 0.16, 0], [0, 0.12, 0], [0, 0.06, 0]], 0.0065)
    const shoulders = tube([[0, 0.075, 0], [0.12, 0.035, 0], [0.27, -0.05, 0], [0.24, -0.066, 0], [0, -0.06, 0], [-0.24, -0.066, 0], [-0.27, -0.05, 0], [-0.12, 0.035, 0]], 0.009, true)
    const bar = tube([[-0.2, 0.07, 0], [0, 0.075, 0], [0.2, 0.07, 0]], 0.008)
    const clamps = new BoxGeometry(0.03, 0.06, 0.03)

    return pieces.map(({ id, height, clipped }, index) => {
      const { map, ratio } = imageTexture(id)
      const width = height * ratio
      const geometry = new PlaneGeometry(width, height, 10, 14)
      geometry.translate(0, -height / 2 + (clipped ? 0.045 : 0.035), 0)
      const mesh = new Mesh(geometry, new MeshBasicMaterial({ map, transparent: true, alphaTest: 0.3, side: DoubleSide }))
      mesh.userData.index = index

      const group = new Group()
      group.add(new Mesh(hook, this.metal))
      if (clipped) {
        group.add(new Mesh(bar, this.metal))
        for (const side of [-1, 1]) {
          const grip = new Mesh(clamps, clip)
          grip.position.set(side * Math.min(0.17, width * 0.27), 0.04, 0.012)
          group.add(grip)
        }
      } else {
        const hanger = new Mesh(shoulders, this.metal)
        hanger.scale.x = Math.min(1, (width * 0.2) / 0.27)
        hanger.position.set(0, -0.015, -0.02)
        group.add(hanger)
      }
      group.add(mesh)
      this.scene.add(group)
      return { group, mesh, width, height, rest: Float32Array.from(geometry.attributes.position.array), swing: 0, swingSpeed: 0 }
    })
  }

  private readonly startDrag = (event: PointerEvent) => {
    if (event.button || !event.isPrimary) return
    this.trackPointer(event)
    this.drag = { x: event.clientX, from: this.target, moved: 0 }
    this.host.setPointerCapture(event.pointerId)
  }

  private readonly moveDrag = (event: PointerEvent) => {
    if (!this.drag || !event.isPrimary) return
    const distance = event.clientX - this.drag.x
    this.drag.moved = Math.max(this.drag.moved, Math.abs(distance))
    this.target = clamp(this.drag.from - distance / DRAG_STEP, 0, this.garments.length - 1)
  }

  private readonly endDrag = (event: PointerEvent) => {
    if (!this.drag || !event.isPrimary) return
    const { moved, from } = this.drag
    this.drag = null
    if (event.type === 'pointercancel') {
      this.target = Math.round(from)
      return
    }
    if (moved < 6) {
      this.trackPointer(event)
      this.ray.setFromCamera(new Vector2(this.pointer.nx, this.pointer.ny), this.camera)
      const [hit] = this.ray.intersectObjects(this.garments.filter(({ group }) => group.visible).map(({ mesh }) => mesh))
      if (hit) this.target = hit.object.userData.index as number
    }
    this.target = Math.round(this.target)
    this.touched = true
  }

  protected update(dt: number, time: number) {
    const calm = prefersReducedMotion()
    const before = this.current
    this.current += (this.target - this.current) * (calm ? 1 : 1 - Math.exp(-dt * 7))
    const speed = calm ? 0 : (this.current - before) / Math.max(dt, 0.001)
    const nearest = Math.round(this.current)
    if (nearest !== this.picked) {
      this.picked = nearest
      this.onPick(nearest)
    }

    this.garments.forEach((garment, i) => {
      const { group, mesh } = garment
      const distance = i - this.current
      group.visible = Math.abs(distance) * 0.3 < this.width / 2 + 1
      if (!group.visible) return
      const near = clamp(distance, -1, 1), rest = distance - near
      const turned = Math.sin((near * Math.PI) / 2), side = Math.abs(turned)
      const z = (1 - side) * 0.42 - Math.abs(rest) * 0.01
      const eye = this.camera.position.z
      group.position.set(turned * 0.74 + rest * 0.235, (ROD_Y * (eye - z)) / eye - HOOK, z)

      const step = Math.min(dt, 0.033)
      garment.swingSpeed = calm ? 0 : garment.swingSpeed + (-garment.swing * 60 - garment.swingSpeed * 4.5 + speed * (1.6 + (i % 3) * 0.3)) * step
      garment.swing = calm ? 0 : clamp(garment.swing + garment.swingSpeed * step, -0.5, 0.5)
      group.rotation.set(0, -turned * 1.16, garment.swing * 0.22 + (calm ? 0 : 0.012 * Math.sin(time * 1.1 + i * 1.7)))
      this.bend(garment, calm ? null : time + i / 1.3)

      const light = mix(1, 0.74, side)
      mesh.material.color.setRGB(light, light, mix(1, 0.82, side))
      // Đồ trong suốt phải vẽ từ xa tới gần.
      for (const child of group.children) child.renderOrder = -Math.abs(distance) * 10 + (child === mesh ? 1 : 0)
    })
  }

  private bend({ mesh, rest, width, height, swing }: Garment, time: number | null) {
    const position = mesh.geometry.attributes.position
    const points = position.array
    for (let k = 0; k < rest.length; k += 3) {
      const u = (rest[k] / width) * 2, v = -rest[k + 1] / height
      points[k] = rest[k] - swing * 0.22 * v * v
      points[k + 2] = -0.05 * u * u * (0.5 + v) + (time === null ? 0 : 0.02 * Math.sin(v * 5 + time * 1.3) * v) + swing * 0.12 * u * v
    }
    position.needsUpdate = true
  }

  override dispose() {
    super.dispose()
    this.host.removeEventListener('pointerdown', this.startDrag)
    this.host.removeEventListener('pointermove', this.moveDrag)
    this.host.removeEventListener('pointerup', this.endDrag)
    this.host.removeEventListener('pointercancel', this.endDrag)
  }
}

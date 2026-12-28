import {
  BufferAttribute, BufferGeometry, CircleGeometry, Color, Group, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, PlaneGeometry,
  ShaderMaterial, Vector2,
} from 'three'
import { clamp, ease, mix, prefersReducedMotion, smooth } from '../motion'
import { COLORS, Stage, cutout, imageTexture, type Cutout } from './stage'
import fragmentShader from './weave.frag.glsl?raw'

/** Một món bay từ `start` (x, y, z) vào `target` trên người; `target.y`: 0 là đỉnh đầu, 1 là bàn chân. */
type PieceSpec = { id: string; start: [number, number, number]; height: number; tilt: number; target: { x: number; y: number; height: number } }
type Piece = Omit<PieceSpec, 'height' | 'target'> & Cutout & { line: Line<BufferGeometry, LineBasicMaterial>; delay: number; endY: number; endScale: number }
type Outfit = { group: Group; figure: Mesh<PlaneGeometry, ShaderMaterial>; pieces: Piece[] }

const piece = (id: string, start: PieceSpec['start'], height: number, tilt: number, y: number, targetHeight: number): PieceSpec =>
  ({ id, start, height, tilt, target: { x: 0, y, height: targetHeight } })

const OUTFITS: { look: string; pieces: PieceSpec[] }[] = [
  { look: 'look-10', pieces: [
    piece('10-trench', [-0.62, 0.1, 0.2], 0.56, -0.12, 0.36, 0.62),
    piece('10-blouse', [0.66, 0.46, 0.1], 0.46, 0.12, 0.3, 0.46),
    piece('10-trousers', [0.7, -0.24, 0.2], 0.6, 0.08, 0.72, 0.78),
    piece('10-slingbacks', [-0.56, -0.42, 0.2], 0.32, 0.14, 0.96, 0.14),
    piece('10-scarf', [0.4, 0.8, 0.1], 0.2, -0.16, 0.17, 0.16),
  ] },
  { look: 'look-04', pieces: [
    piece('04-jacket', [-0.62, 0.1, 0.2], 0.5, -0.12, 0.32, 0.5),
    piece('04-dress', [0.66, 0.3, 0.15], 0.56, 0.1, 0.5, 0.5),
    piece('04-boots', [0.68, -0.36, 0.2], 0.36, 0.1, 0.9, 0.26),
    piece('04-cap', [0.38, 0.8, 0.1], 0.2, -0.16, 0.06, 0.14),
    piece('04-socks', [-0.58, -0.44, 0.2], 0.3, 0.14, 0.76, 0.2),
  ] },
  { look: 'look-08', pieces: [
    piece('08-knit', [-0.62, 0.12, 0.2], 0.46, -0.12, 0.28, 0.42),
    piece('08-skirt', [0.68, 0.16, 0.2], 0.6, 0.1, 0.6, 0.66),
    piece('08-slingbacks', [-0.56, -0.42, 0.2], 0.32, 0.14, 0.97, 0.14),
  ] },
]
const FIGURE = 1.72
const THREAD_POINTS = 26
const WEAVE_COLUMNS = 38
const REPLAY_SECONDS = 3.4

const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'

/** Các món rời bay theo sợi chỉ vào người, rồi cả bộ được dệt dần từ trên xuống. */
export class TryOnStage extends Stage {
  /** Tiến độ theo cuộn trang, 0 đến 1. */
  scroll = 0
  private readonly root = new Group()
  private readonly outfits: Outfit[]
  private active = 0
  private progress = 0
  private lastScroll = 0
  /** Khách bấm chọn bộ: tự chạy lại từ đầu, không theo cuộn trang. */
  private replay: number | null = null
  private spread = 1

  constructor(canvas: HTMLCanvasElement, private readonly onProgress: (progress: number) => void) {
    super(canvas, { fov: 30 })
    const disc = new Mesh(new CircleGeometry(0.96, 96), new MeshBasicMaterial({ color: COLORS.disc }))
    disc.position.z = -0.25
    this.root.add(disc)
    this.outfits = OUTFITS.map((outfit, i) => this.dress(outfit, i === 0))
    this.scene.add(this.root)
    this.resize()
    this.onResize()
  }

  pick(index: number) {
    this.outfits.forEach(({ group }, i) => { group.visible = i === index })
    this.active = index
    this.replay = prefersReducedMotion() ? 1 : 0
  }

  setNight(night: boolean) { this.scene.background = new Color(night ? '#0E1333' : COLORS.navy) }

  protected override onResize() {
    const wide = this.width > 1.5
    this.spread = wide ? Math.min(1.12, this.width / 3.1) : Math.min(0.8, this.width * 0.72)
    this.root.position.set(wide ? this.width * 0.17 : 0, wide ? 0 : 0.03, 0)
    this.root.scale.setScalar(wide ? 1 : 0.63)
  }

  private dress({ look, pieces }: (typeof OUTFITS)[number], visible: boolean): Outfit {
    const group = new Group()
    group.visible = visible
    const { map, ratio } = imageTexture(look)
    const figure = new Mesh(new PlaneGeometry(FIGURE * ratio, FIGURE), new ShaderMaterial({
      transparent: true, depthWrite: false, vertexShader, fragmentShader,
      uniforms: {
        map: { value: map }, progress: { value: 0 }, time: { value: 0 },
        grid: { value: new Vector2(WEAVE_COLUMNS, Math.round(WEAVE_COLUMNS / ratio)) },
        thread: { value: new Color(COLORS.sky) }, coral: { value: new Color(COLORS.coral) },
      },
    }))
    figure.renderOrder = 5
    group.add(figure)
    this.root.add(group)
    return { group, figure, pieces: pieces.map((spec, i) => {
      const image = cutout(spec.id, spec.height)
      image.mesh.renderOrder = 10 + i
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(THREAD_POINTS * 3), 3))
      const line = new Line(geometry, new LineBasicMaterial({ color: COLORS.coral, transparent: true }))
      line.renderOrder = 7
      line.frustumCulled = false
      group.add(image.mesh, line)
      return {
        ...image, id: spec.id, start: spec.start, tilt: spec.tilt, line, delay: (i / pieces.length) * 0.16,
        endY: FIGURE / 2 - spec.target.y * FIGURE, endScale: spec.target.height / spec.height,
      }
    }) }
  }

  protected update(dt: number, time: number) {
    const reduced = prefersReducedMotion()
    if (this.replay !== null) {
      this.replay = Math.min(1, this.replay + dt / REPLAY_SECONDS)
      if (this.scroll < 0.12 && this.lastScroll >= 0.12) this.replay = null
    }
    this.lastScroll = this.scroll
    const goal = this.replay ?? this.scroll
    this.progress = reduced || this.replay !== null ? goal : mix(this.progress, goal, 1 - Math.exp(-dt * 8))
    this.onProgress(this.progress)

    const { figure, pieces } = this.outfits[this.active]
    figure.material.uniforms.progress.value = clamp((this.progress - 0.4) / 0.46)
    figure.material.uniforms.time.value = reduced ? 0 : time
    const follow = this.pointer.over && !reduced
    this.root.rotation.y = mix(this.root.rotation.y, follow ? this.pointer.nx * 0.14 : 0, 0.05)
    this.root.rotation.x = mix(this.root.rotation.x, follow ? -this.pointer.ny * 0.05 : 0, 0.05)
    pieces.forEach((item, i) => this.fly(item, i, time, reduced))
  }

  private fly({ mesh, line, start: [startX, startY, startZ], tilt, delay, endY, endScale }: Piece, i: number, time: number, reduced: boolean) {
    const e = ease(clamp((this.progress - 0.1 - delay) / 0.36)), left = 1 - e
    const float = reduced ? 0 : left
    const x = startX * this.spread * (left * left + 2.3 * left * e) + float * 0.014 * Math.sin(time * 0.8 + i * 2)
    const y = startY * left * left + (startY + 0.3) * 2 * left * e + endY * e * e + float * 0.02 * Math.sin(time * 0.95 + i * 1.4)
    const z = startZ * left + 0.05
    mesh.visible = e < 1
    mesh.position.set(x, y, z)
    mesh.rotation.set(0, float * 0.28 * Math.sin(time * 0.6 + i) + e * left * 3.2, tilt * left)
    mesh.scale.setScalar(mix(1, endScale, e))
    mesh.material.opacity = 1 - smooth(0.78, 1, e)

    const points = line.geometry.attributes.position
    for (let n = 0; n < THREAD_POINTS; n++) {
      const t = n / (THREAD_POINTS - 1)
      const sag = Math.sin(t * Math.PI) * 0.16 * left - float * 0.012 * Math.sin(t * 12 - time * 2 + i)
      points.setXYZ(n, mix(x, 0, t), mix(y, endY, t) - sag, mix(z - 0.02, 0, t))
    }
    points.needsUpdate = true
    line.material.opacity = smooth(0, 0.15, left) * 0.95
  }
}

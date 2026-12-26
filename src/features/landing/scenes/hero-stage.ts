import { CanvasTexture, Group, SRGBColorSpace, Vector3, type Mesh } from 'three'
import { clamp, mix, prefersReducedMotion } from '../motion'
import { CurtainStage } from './curtain-stage'
import { cutout, softShadow, type Cutout } from './stage'

const FLOOR = -0.885
const DEPTH = -0.4
const WALK_SECONDS = 0.95

type Person = Cutout & { shadow: Mesh }

const ROOM = {
  day: [[0, '#B7C2FB'], [0.72, '#C9D2FF'], [0.86, '#DDE3FF'], [1, '#D3DAFF']],
  night: [[0, '#1D2654'], [0.72, '#34417F'], [0.86, '#4A58A0'], [1, '#3D4A8E']],
} satisfies Record<string, [number, string][]>

/** Phòng thử đồ sau tấm rèm: mỗi lúc một người đứng giữa, người cũ đi khuất rồi người mới bước ra. */
export class HeroStage extends CurtainStage {
  /** Bộ cần đưa ra giữa phòng. */
  target = 0
  private readonly people: Person[]
  private readonly room = new Group()
  private readonly wall: CanvasTexture
  private readonly spot = new Vector3()
  private position = 0
  private speed = 0
  private from = 0
  private to: number | undefined
  private startSpeed = 0
  private progress = 1
  private turn = 0

  constructor(canvas: HTMLCanvasElement, looks: { id: string; height: number }[]) {
    super(canvas, { print: 'fitsy', printWidth: 0.74, hem: -1.1 })
    const wall = document.createElement('canvas')
    wall.width = 32
    wall.height = 512
    this.wall = new CanvasTexture(wall)
    this.wall.colorSpace = SRGBColorSpace
    this.scene.background = this.wall
    this.scene.add(this.room)
    this.people = looks.map(({ id, height }) => {
      const person = { ...cutout(id, height), shadow: softShadow(height * 0.46, 0.1) }
      person.shadow.position.set(0, FLOOR, DEPTH - 0.01)
      person.shadow.renderOrder = 1
      person.mesh.renderOrder = 2
      this.room.add(person.shadow, person.mesh)
      return person
    })
  }

  override setNight(night: boolean) {
    super.setNight(night)
    const pen = (this.wall.image as HTMLCanvasElement).getContext('2d')!
    const paint = pen.createLinearGradient(0, 0, 0, 512)
    for (const [stop, color] of night ? ROOM.night : ROOM.day) paint.addColorStop(stop, color)
    pen.fillStyle = paint
    pen.fillRect(0, 0, 32, 512)
    this.wall.needsUpdate = true
  }

  /** Người đang được chọn đã đứng yên ở giữa phòng. */
  get settled() {
    return this.to === this.target && this.progress === 1 && Math.abs(this.position - this.target) < 0.01
  }

  /** Vị trí trên màn hình của một điểm trên ảnh người mẫu; u, v tính từ góc trên trái, 0 đến 1. */
  locate(look: number, u: number, v: number) {
    const { mesh, ratio, height } = this.people[look]
    this.spot.set((u - 0.5) * height * ratio, (0.5 - v) * height, 0)
    return this.toPixels(mesh.localToWorld(this.spot))
  }

  protected override update(dt: number, time: number) {
    const reduced = prefersReducedMotion()
    if (!reduced) {
      this.turn = mix(this.turn, clamp(this.pointer.nx, -1, 1) * 0.16, 0.06)
      this.room.position.x = mix(this.room.position.x, -this.pointer.nx * 0.025, 0.06)
    }
    this.drape(dt, time, this.walk(dt, reduced))
  }

  /** Trả về hướng người mẫu đẩy vào rèm, 0 khi không ai di chuyển. */
  private walk(dt: number, reduced: boolean) {
    if (this.target !== this.to) {
      const instant = this.to === undefined || reduced || this.open < 0.2
      this.startSpeed = instant || this.progress >= 1 ? 0 : this.speed
      this.from = this.position
      this.to = this.target
      this.progress = instant ? 1 : 0
    }
    this.progress = Math.min(1, this.progress + dt / WALK_SECONDS)
    const s = this.progress, before = this.position
    // Giữ vận tốc cũ khi đích đổi giữa chừng, để cuộn nhanh qua nhiều bộ vẫn là một nhịp liền.
    const carried = this.startSpeed * WALK_SECONDS * s * (1 - s) * (1 - s)
    this.position = clamp(this.from + (this.to! - this.from) * s * s * (3 - 2 * s) + carried, 0, this.people.length - 1)
    if (dt > 0) this.speed = (this.position - before) / dt

    // Màn hình hẹp hoặc thấp: thu người lại để không chạm hàng chữ và nút.
    const scale = this.width < 1.7 || this.pixelWidth < 760 || this.pixelHeight < 480 ? 0.76 : 1
    this.people.forEach(({ mesh, shadow, height }, i) => {
      const away = i - this.position
      mesh.visible = shadow.visible = Math.abs(away) < 0.995
      if (!mesh.visible) return
      const x = away * (this.width / 2 + 0.5)
      const bob = s < 1 ? 0.014 * Math.abs(Math.sin(away * 11)) : 0
      mesh.scale.setScalar(scale)
      mesh.position.set(x, FLOOR + (height * scale) / 2 + bob, DEPTH)
      mesh.rotation.y = -away * 0.8 + this.turn
      shadow.position.x = x
      shadow.scale.x = scale
    })
    return s < 1 ? Math.sign(this.from - this.to!) : 0
  }
}

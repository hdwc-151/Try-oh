import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SocialSnapshot } from '../../../server/social/types'
import { socialApi } from '../../services/social-api'
import type { PublishEntry } from '../social/publish-queue'
import { GuideLayer } from './GuideLayer'
import { useGuideStore } from './guide-store'
import { visibleTasks } from './guide-tasks'

const queue = vi.hoisted(() => ({ entries: [] as unknown[], published: null as null | ((snapshot: unknown) => void) }))
vi.mock('../social/publish-queue', () => ({
  usePublishEntries: () => queue.entries as PublishEntry[],
  useOnPublished: (listener: (snapshot: unknown) => void) => { queue.published = listener },
}))
vi.mock('../../services/social-api', () => ({ socialApi: { snapshot: vi.fn() } }))

const snapshot = (part: { postOwners?: string[]; pollOwners?: string[] } = {}) => ({
  me: { id: 'me' },
  posts: (part.postOwners ?? []).map((id) => ({ owner: { id } })),
  polls: (part.pollOwners ?? []).map((id) => ({ owner: { id } })),
}) as unknown as SocialSnapshot

const tasks = visibleTasks({ tryOn: true, social: true })
const onStart = vi.fn()
type Props = Partial<Parameters<typeof GuideLayer>[0]>
const layer = (props: Props = {}, anchors?: ReactNode) => (
  <>{anchors}<GuideLayer tasks={tasks} counts={{ garments: 0, outfits: 0 }} hasTryOn={false} onStart={onStart} {...props} /></>
)

describe('GuideLayer', () => {
  beforeEach(() => {
    window.localStorage.clear()
    queue.entries = []
    onStart.mockReset()
    vi.mocked(socialApi.snapshot).mockReset().mockResolvedValue(snapshot())
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
    useGuideStore.getState().load('u1')
  })
  afterEach(() => { vi.restoreAllMocks() })

  it('tài khoản cũ hoặc đã tắt: không vẽ gì, không gọi máy chủ', () => {
    const { container } = render(layer())
    expect(container).toBeEmptyDOMElement()
    act(() => { useGuideStore.getState().open(); useGuideStore.getState().turnOff() })
    expect(container).toBeEmptyDOMElement()
    expect(socialApi.snapshot).not.toHaveBeenCalled()
  })

  it('hiện việc làm được và việc còn thiếu điều kiện', async () => {
    useGuideStore.getState().open()
    render(layer())
    expect(screen.getByText('0/4')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bắt đầu: Thêm món đầu tiên' })).toBeInTheDocument()
    expect(screen.getByText('Cần 1 món')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Bắt đầu: Thử đồ lên ảnh của bạn' })).not.toBeInTheDocument()
    await waitFor(() => expect(socialApi.snapshot).toHaveBeenCalledTimes(1))
  })

  it('chưa tải xong tủ đồ thì không báo thiếu món', () => {
    useGuideStore.getState().open()
    render(layer({ counts: { garments: null, outfits: null } }))
    expect(screen.getAllByText('Đang tải…')).toHaveLength(3)
    expect(screen.queryByText('Cần 1 món')).not.toBeInTheDocument()
  })

  it('chưa tải được bộ đã lưu thì việc thêm món vẫn được tích', async () => {
    useGuideStore.getState().open()
    render(layer({ counts: { garments: 1, outfits: null } }))
    await waitFor(() => expect(useGuideStore.getState().done).toEqual(['add']))
    expect(screen.getByRole('button', { name: 'Bắt đầu: Thử đồ lên ảnh của bạn' })).toBeInTheDocument()
    expect(screen.getAllByText('Đang tải…')).toHaveLength(2)
  })

  it('đang tạo ảnh thì không hiện thanh tiếp tục', async () => {
    useGuideStore.getState().open()
    useGuideStore.getState().start('try')
    render(layer({ counts: { garments: 1, outfits: 0 }, isGenerating: true }))
    await new Promise((resolve) => setTimeout(resolve, 900))
    expect(screen.queryByText(/Đang hướng dẫn/)).not.toBeInTheDocument()
  })

  it('tích theo việc đã làm thật, chỉ tính bài và bình chọn của mình', async () => {
    vi.mocked(socialApi.snapshot).mockResolvedValue(snapshot({ postOwners: ['me'], pollOwners: ['friend'] }))
    useGuideStore.getState().open()
    render(layer({ counts: { garments: 1, outfits: 2 } }))
    await waitFor(() => expect(useGuideStore.getState().done).toEqual(['add', 'post']))
    expect(screen.getByText('2/4')).toBeInTheDocument()
  })

  it('chỉ vào nút và bấm hộ; bỏ qua thì quay về bảng', async () => {
    const opened = vi.fn()
    useGuideStore.getState().open()
    render(layer({}, <button data-guide="add-open" onClick={opened}>Nút thật</button>))
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu: Thêm món đầu tiên' }))
    expect(onStart).toHaveBeenCalledWith('add', undefined)
    expect(await screen.findByText('Bấm vào đây để thêm món đầu tiên.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mở khung thêm món' }))
    expect(opened).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua' }))
    expect(screen.getByRole('region', { name: 'Bắt đầu với Fitsy' })).toBeInTheDocument()
  })

  it('nhắc lại lỗi của thao tác vừa làm ngay trong ô', async () => {
    useGuideStore.getState().open()
    useGuideStore.getState().start('add')
    render(layer({}, <><p role="alert">Không thể lưu món đồ.</p><button data-guide="add-save">Lưu thật</button></>))
    expect(await screen.findByText('Xem lại ảnh rồi lưu vào tủ.')).toBeInTheDocument()
    expect(screen.getAllByText('Không thể lưu món đồ.')).toHaveLength(2)
  })

  it('có một bộ thì mời thử thêm bộ để tạo bình chọn', async () => {
    useGuideStore.getState().open()
    render(layer({ counts: { garments: 1, outfits: 1 }, hasTryOn: true }))
    fireEvent.click(await screen.findByRole('button', { name: 'Thử thêm bộ' }))
    expect(onStart).toHaveBeenCalledWith('try', true)
    expect(useGuideStore.getState().active).toBe('try')
  })

  it('sang màn hình khác thì hiện thanh tiếp tục', async () => {
    useGuideStore.getState().open()
    render(layer())
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu: Thêm món đầu tiên' }))
    expect(await screen.findByText('Đang hướng dẫn: Thêm món đầu tiên', {}, { timeout: 2000 })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }))
    expect(onStart).toHaveBeenCalledTimes(2)
  })

  it('thu nhỏ, mở lại và tắt', () => {
    useGuideStore.getState().open()
    render(layer())
    fireEvent.click(screen.getByRole('button', { name: 'Để sau' }))
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu 0/4' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tắt hướng dẫn' }))
    expect(useGuideStore.getState().status).toBe('off')
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('làm xong việc cuối thì chúc mừng rồi ẩn hẳn', async () => {
    vi.mocked(socialApi.snapshot).mockResolvedValue(snapshot({ postOwners: ['me'] }))
    useGuideStore.getState().open()
    render(layer({ counts: { garments: 1, outfits: 2 }, hasTryOn: true }))
    expect(await screen.findByText('3/4')).toBeInTheDocument()
    act(() => queue.published!(snapshot({ postOwners: ['me'], pollOwners: ['me'] })))
    expect(await screen.findByText('Bạn đã thử hết các tính năng chính!')).toBeInTheDocument()
    // Tải lại trang mà chưa bấm Đóng: bảng không quay lại.
    expect(JSON.parse(window.localStorage.getItem('fitsy:guide:u1:v1')!)).toMatchObject({ status: 'off' })
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(useGuideStore.getState().status).toBe('off')
  })

  it('mở lại bảng đã tích đủ: không chúc mừng, xem lại được tới ô cuối', async () => {
    vi.mocked(socialApi.snapshot).mockResolvedValue(snapshot({ postOwners: ['me'], pollOwners: ['me'] }))
    useGuideStore.getState().open()
    render(layer({ counts: { garments: 1, outfits: 2 }, hasTryOn: true }, <button data-guide="add-save">Lưu thật</button>))
    expect(await screen.findByText('4/4')).toBeInTheDocument()
    expect(screen.queryByText('Bạn đã thử hết các tính năng chính!')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Xem lại: Thêm món đầu tiên' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Lưu món đồ' }))
    expect(useGuideStore.getState()).toMatchObject({ status: 'open', active: null })
  })

  it('bài đăng lỗi thì chưa tích và không chỉ lại vào nút đăng', async () => {
    queue.entries = [{ job: { id: 'j', kind: 'post' }, status: 'failed' }]
    useGuideStore.getState().open()
    useGuideStore.getState().start('post')
    render(layer({ counts: { garments: 1, outfits: 1 } }, <button data-guide="post-open">Đăng</button>))
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(screen.queryByText('Bấm vào đây để đăng bộ đồ.')).not.toBeInTheDocument()
    expect(useGuideStore.getState().done).not.toContain('post')
  })
})

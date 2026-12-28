import { beforeEach, describe, expect, it } from 'vitest'
import { storageKeys } from '../../services/local-storage-keys'
import { useGuideStore } from './guide-store'

const guide = () => useGuideStore.getState()
const saved = (userId = 'u1') => window.localStorage.getItem(storageKeys.guide(userId))

describe('useGuideStore', () => {
  beforeEach(() => {
    window.localStorage.clear()
    guide().load('u1')
  })

  it('chưa có dữ liệu hoặc dữ liệu hỏng thì không bật và không ghi gì', () => {
    expect(guide().status).toBe('none')
    expect(saved()).toBeNull()
    window.localStorage.setItem(storageKeys.guide('u1'), '{hỏng')
    guide().load('u1')
    expect(guide().status).toBe('none')
  })

  it('nhớ trạng thái sau khi tải lại', () => {
    guide().open()
    guide().load('u1')
    expect(guide().status).toBe('open')
    guide().start('post')
    guide().load('u1')
    expect(guide()).toMatchObject({ status: 'minimized', active: 'post' })
  })

  it('xong việc đang làm thì về bảng, không tích trùng', () => {
    guide().open()
    guide().start('post')
    guide().complete('post')
    guide().complete('post')
    expect(guide()).toMatchObject({ status: 'open', active: null, done: ['post'] })
  })

  it('thử đồ xong thì thu nhỏ bảng để không che ảnh', () => {
    guide().open()
    guide().start('try')
    guide().complete('try')
    expect(guide()).toMatchObject({ status: 'minimized', active: null, done: ['try'] })
  })

  it('tài khoản cũ làm việc bình thường thì không sinh dữ liệu', () => {
    guide().complete('add')
    expect(guide().status).toBe('none')
    expect(saved()).toBeNull()
  })

  it('tắt rồi mở lại vẫn giữ các việc đã xong', () => {
    guide().open()
    guide().complete('add')
    guide().turnOff()
    expect(guide().status).toBe('off')
    guide().open()
    expect(guide()).toMatchObject({ status: 'open', done: ['add'] })
  })

  it('đổi tài khoản không mang theo việc đã xong', () => {
    guide().open()
    guide().complete('add')
    guide().load('u2')
    expect(guide()).toMatchObject({ status: 'none', done: [] })
  })
})

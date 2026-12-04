import { describe, expect, it } from 'vitest'
import { findSettings } from './settings-directory'

describe('Settings directory', () => {
  it('finds settings by common tasks and Vietnamese without accents', () => {
    expect(findSettings('vi', 'xoa tai khoan').flatMap(group => group.items)).toEqual(['security'])
    expect(findSettings('vi', 'chuyen khoan').flatMap(group => group.items)).toEqual(['plans'])
  })

  it('supports translated queries and excludes controls absent on a platform', () => {
    expect(findSettings('en', 'return').flatMap(group => group.items)).toEqual(['policies'])
    expect(findSettings('zh-Hant', '客服').flatMap(group => group.items)).toEqual(['support'])
    expect(findSettings('en', 'appearance', ['appearance'])).toEqual([])
  })
})

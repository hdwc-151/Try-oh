import { describe, expect, it } from 'vitest'
import { colorFamily, facetLabel, wardrobeFacets } from './attribute-facets'

describe('wardrobe attribute facets', () => {
  it('groups AI colour names into a small set of families', () => {
    expect(colorFamily('white')).toBe('white')
    expect(colorFamily('light blue')).toBe('blue')
    expect(colorFamily('Charcoal')).toBe('gray')
    expect(colorFamily('off-white')).toBe('white')
    expect(colorFamily('iridescent')).toBeNull()
  })

  it('counts what the wardrobe has, colours first, most common first', () => {
    const facets = wardrobeFacets([
      { attributes: { colors: ['black'], styles: ['office'] } },
      { attributes: { colors: ['white', 'black'], styles: ['office', 'casual'] } },
      { attributes: { colors: ['white'] } },
      { attributes: null },
    ])
    expect(facets.map(facet => `${facet.key}=${facet.count}`)).toEqual([
      'color:white=2', 'color:black=1', 'style:office=2', 'style:casual=1',
    ])
    expect(facetLabel(facets[0]!, 'vi')).toBe('Trắng')
    expect(facetLabel(facets[2]!, 'en')).toBe('Office')
  })
})

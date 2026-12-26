import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { OutfitPicker } from './OutfitPicker'

const outfits = Array.from({ length: 12 }, (_, index) => ({ id: `o${index + 1}`, frontImageUrl: `/${index + 1}.png`, title: `Bộ ${index + 1}` }))

function Harness({ items = outfits }: { items?: typeof outfits }) {
  const [selected, setSelected] = useState<string[]>([])
  return <OutfitPicker outfits={items} selected={selected} onChange={setSelected} slots={['A', 'B']}
    onSearch={query => items.filter(item => item.title.includes(query)).map(item => item.id)} />
}

describe('OutfitPicker', () => {
  it('locks the rest when full and frees a slot when one is removed', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bộ 1' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bộ 3' }))
    expect(screen.getByRole('checkbox', { name: 'Bộ 2' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn Bộ 1' }))
    expect(screen.getByRole('checkbox', { name: 'Bộ 1' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Bộ 2' })).toBeEnabled()
  })

  it('keeps a picked outfit visible while searching for another', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bộ 3' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Bộ 12' } })
    expect(screen.queryByRole('checkbox', { name: 'Bộ 3' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bỏ chọn Bộ 3' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Bộ 12' })).toBeInTheDocument()
  })

  it('has no search box for a short list', () => {
    render(<Harness items={outfits.slice(0, 3)} />)
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })
})

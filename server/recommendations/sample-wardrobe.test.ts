import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SAMPLE_GARMENT_RECORDS, sampleGarmentResponse } from './sample-wardrobe.js'

describe('sampleGarmentResponse', () => {
  it('trả ảnh tĩnh có sẵn trong public/ và tên theo ngôn ngữ, không đi qua kho ảnh', () => {
    for (const record of SAMPLE_GARMENT_RECORDS) {
      const response = sampleGarmentResponse(record, 'en')
      expect(response.frontProcessedUrl).toBe(`/sample-closet/recommend/${record.id}.webp`)
      expect(existsSync(path.resolve('public', response.frontProcessedUrl.slice(1)))).toBe(true)
      expect(response.name).toBe(record.names?.en)
      expect(sampleGarmentResponse(record, 'vi').name).toBe(record.names?.vi)
    }
  })
})

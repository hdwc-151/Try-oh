import type { NextFunction, Request, Response } from 'express'
import type { FeatureFlagStore } from './feature-flag-store.js'
import { FEATURE_INFO, FEATURE_KEYS, OFF_BY_DEFAULT, type FeatureFlags, type FeatureFlagView, type FeatureKey } from './types.js'

/** Giá trị khi admin chưa đổi cờ nào. KOC đi theo FEATURE_KOC, OFF_BY_DEFAULT tắt, còn lại bật. */
export const defaultFeatureFlags = (kocEnabled: boolean): FeatureFlags => ({
  koc: kocEnabled,
  shop: true,
  social: true,
  ai_extract: true,
  try_on: true,
  live_preview: true,
  recommendations: true,
  billing: true,
  ...OFF_BY_DEFAULT,
})

export const FEATURE_DISABLED_MESSAGE = 'Tính năng này đang tạm dừng. Vui lòng thử lại sau.'

/**
 * Đọc cờ tính năng có bộ nhớ đệm ngắn: mỗi instance hỏi CSDL tối đa một lần mỗi `ttlMs`,
 * nên admin đổi cờ thì mọi instance đổi theo trong vài giây. CSDL lỗi (vd. chưa chạy migration)
 * thì dùng giá trị đọc được gần nhất, chưa có thì dùng mặc định, không làm hỏng request.
 */
export class FeatureFlagService {
  private cache: { flags: FeatureFlags; rows: Awaited<ReturnType<FeatureFlagStore['list']>>; expiresAt: number } | null = null
  private inflight: Promise<FeatureFlags> | null = null
  private warned = false

  constructor(
    private readonly store: FeatureFlagStore,
    private readonly defaults: FeatureFlags,
    private readonly ttlMs = 10_000,
    private readonly now: () => number = Date.now,
  ) {}

  async snapshot(): Promise<FeatureFlags> {
    if (this.cache && this.cache.expiresAt > this.now()) return this.cache.flags
    this.inflight ??= this.load().finally(() => { this.inflight = null })
    return this.inflight
  }

  async isEnabled(key: FeatureKey): Promise<boolean> {
    return (await this.snapshot())[key]
  }

  async list(): Promise<FeatureFlagView[]> {
    await this.snapshot()
    const rows = new Map((this.cache?.rows ?? []).map(row => [row.key, row]))
    return FEATURE_KEYS.map(key => ({
      key,
      ...FEATURE_INFO[key],
      enabled: this.cache?.flags[key] ?? this.defaults[key],
      defaultEnabled: this.defaults[key],
      updatedAt: rows.get(key)?.updatedAt ?? null,
      updatedBy: rows.get(key)?.updatedBy ?? null,
    }))
  }

  async set(key: FeatureKey, enabled: boolean, actorId: string): Promise<{ before: boolean; after: boolean }> {
    const before = await this.isEnabled(key)
    await this.store.set(key, enabled, actorId)
    this.cache = null
    return { before, after: enabled }
  }

  private async load(): Promise<FeatureFlags> {
    try {
      const rows = await this.store.list()
      const flags = { ...this.defaults }
      for (const row of rows) flags[row.key] = row.enabled
      this.cache = { flags, rows, expiresAt: this.now() + this.ttlMs }
      this.warned = false
      return flags
    } catch (error) {
      if (!this.warned) {
        console.error('[features] Không đọc được cờ tính năng, dùng giá trị gần nhất/mặc định:', error instanceof Error ? error.message : 'unknown')
        this.warned = true
      }
      const flags = this.cache?.flags ?? { ...this.defaults }
      this.cache = { flags, rows: this.cache?.rows ?? [], expiresAt: this.now() + this.ttlMs }
      return flags
    }
  }
}

/** Chặn route khi cờ tắt: 503 kèm code 'feature_disabled' để client hiện thông báo tạm dừng. */
export const requireFeature = (flags: FeatureFlagService, key: FeatureKey) =>
  async (_request: Request, response: Response, next: NextFunction) => {
    try {
      if (await flags.isEnabled(key)) { next(); return }
      response.status(503).json({ message: FEATURE_DISABLED_MESSAGE, code: 'feature_disabled', feature: key })
    } catch (error) {
      next(error)
    }
  }

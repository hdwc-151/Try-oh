import Database from 'better-sqlite3'
import type { PostgresPool } from '../storage/postgres.js'
import type { MaybePromise } from '../storage/maybe-promise.js'
import { isFeatureKey, type FeatureKey } from './types.js'

/** Giá trị admin đã đặt. Cờ chưa có dòng nào dùng giá trị mặc định trong code/env. */
export type FeatureFlagRow = { key: FeatureKey; enabled: boolean; updatedAt: string; updatedBy: string | null }

export interface FeatureFlagStore {
  list(): MaybePromise<FeatureFlagRow[]>
  set(key: FeatureKey, enabled: boolean, actorId: string): MaybePromise<FeatureFlagRow>
  close?(): MaybePromise<void>
}

export class MemoryFeatureFlagStore implements FeatureFlagStore {
  private readonly rows = new Map<FeatureKey, FeatureFlagRow>()
  list() { return [...this.rows.values()] }
  set(key: FeatureKey, enabled: boolean, actorId: string) {
    const row = { key, enabled, updatedAt: new Date().toISOString(), updatedBy: actorId }
    this.rows.set(key, row)
    return row
  }
}

export class SqliteFeatureFlagStore implements FeatureFlagStore {
  private readonly database: Database.Database
  constructor(databasePath: string) {
    this.database = new Database(databasePath)
    this.database.pragma('journal_mode = WAL')
    this.database.exec('CREATE TABLE IF NOT EXISTS feature_flags (key TEXT PRIMARY KEY, enabled INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT)')
  }
  list(): FeatureFlagRow[] {
    const rows = this.database.prepare('SELECT key, enabled, updated_at, updated_by FROM feature_flags').all() as Array<{ key: string; enabled: number; updated_at: string; updated_by: string | null }>
    return rows.filter(row => isFeatureKey(row.key)).map(row => ({ key: row.key as FeatureKey, enabled: row.enabled === 1, updatedAt: row.updated_at, updatedBy: row.updated_by }))
  }
  set(key: FeatureKey, enabled: boolean, actorId: string): FeatureFlagRow {
    const updatedAt = new Date().toISOString()
    this.database.prepare('INSERT INTO feature_flags (key, enabled, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at, updated_by = excluded.updated_by')
      .run(key, enabled ? 1 : 0, updatedAt, actorId)
    return { key, enabled, updatedAt, updatedBy: actorId }
  }
  close() { this.database.close() }
}

export class PostgresFeatureFlagStore implements FeatureFlagStore {
  constructor(private readonly pool: PostgresPool) {}
  async list(): Promise<FeatureFlagRow[]> {
    const result = await this.pool.query<{ key: string; enabled: boolean; updated_at: Date | string; updated_by: string | null }>('SELECT key, enabled, updated_at, updated_by FROM public.feature_flags')
    return result.rows.filter(row => isFeatureKey(row.key)).map(row => ({ key: row.key as FeatureKey, enabled: row.enabled, updatedAt: new Date(row.updated_at).toISOString(), updatedBy: row.updated_by }))
  }
  async set(key: FeatureKey, enabled: boolean, actorId: string): Promise<FeatureFlagRow> {
    const result = await this.pool.query<{ updated_at: Date | string }>(
      `INSERT INTO public.feature_flags (key, enabled, updated_at, updated_by) VALUES ($1, $2, now(), $3)
       ON CONFLICT (key) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at, updated_by = excluded.updated_by
       RETURNING updated_at`,
      [key, enabled, actorId])
    return { key, enabled, updatedAt: new Date(result.rows[0]!.updated_at).toISOString(), updatedBy: actorId }
  }
}

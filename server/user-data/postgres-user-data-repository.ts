import { SharedPollStore } from '../social/shared-poll-store.js'
import type pg from 'pg'
import {
  historyImageKeys,
  MAX_PERSON_IMAGE_HISTORY,
  parseHistoryResults,
  type PersonImageHistoryRecord,
  type PersonImageRecord,
} from './person-image.js'
import type { FeedbackEventRecord, FeedbackKind } from './outfit-feedback.js'
import { parseStoredStyleProfile } from '../recommendations/style-profile.js'
import type { StyleProfile } from '../recommendations/types.js'
import { isInspirationPostId, parseOutfitKocItems, type OutfitInspirationSource, type SavedOutfitRecord } from './saved-outfit.js'
import { lookKey, lookTimestamp, type SavedLookRecord, type WornDayRecord } from './saved-look.js'
import type { TryOnResultRecord } from './try-on-result.js'
import type { TryOnAngle } from '../providers/image-provider.js'
import type { PostgresPool } from '../storage/postgres.js'
import type { ListOptions } from '../http/pagination.js'
import { MAX_IMPRESSIONS_PER_USER, type DeletedUserData, type OnboardingStatus, type RecommendationImpression, type UserDataRepository } from './user-data-repository.js'

const iso = (value: Date | string): string => new Date(value).toISOString()

type PoolClient = pg.PoolClient
type PersonImageRow = { image_key: string; width: number; height: number; warnings: string[]; created_at: Date | string }
type TryOnRow = { angle: TryOnAngle; image_url: string; image_key: string | null; created_at: Date | string }
type HistoryRow = PersonImageRow & { id: string; results: unknown; last_used_at: Date | string; active: boolean }

const toTryOnResult = (row: TryOnRow): TryOnResultRecord => ({
  angle: row.angle, imageUrl: row.image_url, imageKey: row.image_key, createdAt: iso(row.created_at),
})
const toHistoryRecord = (row: HistoryRow): PersonImageHistoryRecord => ({
  id: row.id, imageKey: row.image_key, width: row.width, height: row.height, warnings: row.warnings ?? [],
  createdAt: iso(row.created_at), lastUsedAt: iso(row.last_used_at), active: row.active,
  results: parseHistoryResults(row.results),
})

type SavedLookRow = { id: string; title: string | null; garment_ids: string[]; created_at: Date | string }
const SAVED_LOOKS_SELECT = 'SELECT id, garment_ids, created_at FROM saved_looks WHERE user_id = $1 ORDER BY created_at DESC, id DESC'
const toSavedLook = (row: SavedLookRow): SavedLookRecord => ({
  id: row.id, ...(row.title === null ? {} : { title: row.title }), garmentIds: row.garment_ids ?? [], createdAt: iso(row.created_at),
})

type SavedOutfitRow = {
  id: string; front_image_url: string; front_image_key: string | null
  back_image_url: string | null; back_image_key: string | null
  title: string | null; garment_ids: string[]; created_at: Date | string
  koc_items: unknown; inspiration_post_id: string | null; inspiration_credit: boolean | null
}
const SAVED_OUTFIT_COLUMNS = `id, front_image_url, front_image_key, back_image_url, back_image_key,
  garment_ids, created_at, title, koc_items, inspiration_post_id, inspiration_credit`
const toSavedOutfit = (row: SavedOutfitRow): SavedOutfitRecord => ({
  id: row.id, frontImageUrl: row.front_image_url, frontImageKey: row.front_image_key,
  backImageUrl: row.back_image_url, backImageKey: row.back_image_key,
  ...(row.title == null ? {} : { title: row.title }), garmentIds: row.garment_ids ?? [], createdAt: iso(row.created_at),
  kocItems: parseOutfitKocItems(row.koc_items),
  inspirationPostId: row.inspiration_post_id ?? null,
  inspirationCredit: Boolean(row.inspiration_post_id) && Boolean(row.inspiration_credit),
})
/*
 * Ghi bộ đồ. Cột KOC không có trong record (undefined) thì giữ giá trị cũ khi cập nhật, để lần lưu
 * góc sau không xoá ảnh chụp món KOC / nguồn cảm hứng. Bài nguồn đã bị xoá thì ghi null (tránh lỗi khoá ngoại).
 */
const SAVE_OUTFIT_SQL = `
  INSERT INTO saved_outfits (
    id,user_id,front_image_url,front_image_key,back_image_url,back_image_key,garment_ids,created_at,
    koc_items,inspiration_post_id,inspiration_credit
  ) VALUES (
    $1,$2,$3,$4,$5,$6,$7,$8,
    COALESCE($9::jsonb,'[]'::jsonb),
    (SELECT k.id FROM koc_posts k WHERE k.id = $10::uuid),
    COALESCE($11::boolean,false)
  )
  ON CONFLICT (id) DO UPDATE SET
    front_image_url=EXCLUDED.front_image_url, front_image_key=EXCLUDED.front_image_key,
    back_image_url=EXCLUDED.back_image_url, back_image_key=EXCLUDED.back_image_key,
    garment_ids=EXCLUDED.garment_ids,
    koc_items=COALESCE($9::jsonb, saved_outfits.koc_items),
    inspiration_post_id=CASE WHEN $12::boolean THEN EXCLUDED.inspiration_post_id ELSE saved_outfits.inspiration_post_id END,
    inspiration_credit=COALESCE($11::boolean, saved_outfits.inspiration_credit)
  WHERE saved_outfits.user_id = EXCLUDED.user_id
`
const saveOutfitValues = (userId: string, record: SavedOutfitRecord) => {
  const postId = record.inspirationPostId === undefined ? undefined
    : isInspirationPostId(record.inspirationPostId) ? record.inspirationPostId : null
  return [record.id, userId, record.frontImageUrl, record.frontImageKey, record.backImageUrl,
    record.backImageKey, record.garmentIds, record.createdAt,
    record.kocItems === undefined ? null : JSON.stringify(record.kocItems),
    postId ?? null,
    record.inspirationCredit === undefined ? null : record.inspirationCredit,
    postId !== undefined]
}

export class PostgresUserDataRepository implements UserDataRepository {
  readonly publicPolls: SharedPollStore

  constructor(private readonly pool: PostgresPool) {
    const sql = (query: string) => {
      let index = 0
      return query.replace(/\?/g, () => '$' + (++index))
    }
    this.publicPolls = new SharedPollStore({
      rows: async (query, args) => (await pool.query(sql(query), args)).rows,
      change: async (query, args) => (await pool.query(sql(query), args)).rowCount ?? 0,
    })
  }

  async getPersonImage(userId: string): Promise<PersonImageRecord | null> {
    const result = await this.pool.query<{
      image_key: string; width: number; height: number; warnings: string[]; created_at: Date | string
    }>('SELECT image_key, width, height, warnings, created_at FROM person_images WHERE user_id = $1', [userId])
    const row = result.rows[0]
    return row ? {
      id: 'current', imageKey: row.image_key, width: row.width, height: row.height,
      warnings: row.warnings ?? [], createdAt: iso(row.created_at),
    } : null
  }

  /** Runs `work` in a transaction that holds this user's person-image lock. */
  private async withPersonImageLock<T>(userId: string, work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      // Upload, chọn lại và xoá ảnh cùng lúc không được làm lệch ảnh đang dùng với lịch sử.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,22))', [userId])
      const result = await work(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }

  /**
   * Moves the current try-on results into the history entry of the photo in use, so
   * they come back when that photo is picked again. Leaves try_on_images empty.
   */
  private async shelveCurrentPhoto(client: PoolClient, userId: string): Promise<void> {
    const current = await client.query<PersonImageRow>(
      'SELECT image_key, width, height, warnings, created_at FROM person_images WHERE user_id = $1', [userId],
    )
    const row = current.rows[0]
    if (row) {
      const results = (await client.query<TryOnRow>(
        'SELECT angle, image_url, image_key, created_at FROM try_on_images WHERE user_id = $1', [userId],
      )).rows.map(toTryOnResult)
      await client.query(`
        INSERT INTO person_image_history (user_id, image_key, width, height, warnings, results, created_at, last_used_at)
        VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,now())
        ON CONFLICT (user_id, image_key) DO UPDATE SET results = EXCLUDED.results, last_used_at = now()
      `, [userId, row.image_key, row.width, row.height, row.warnings ?? [], JSON.stringify(results), row.created_at])
    }
    await client.query('DELETE FROM try_on_images WHERE user_id = $1', [userId])
  }

  /** Keeps the photo in use plus the most recently used others; returns what was dropped. */
  private async pruneHistory(client: PoolClient, userId: string, activeKey: string): Promise<string[]> {
    const pruned = await client.query<{ image_key: string; results: unknown }>(`
      DELETE FROM person_image_history WHERE user_id = $1 AND image_key <> $2 AND id NOT IN (
        SELECT id FROM person_image_history WHERE user_id = $1 AND image_key <> $2
        ORDER BY last_used_at DESC, created_at DESC LIMIT $3
      ) RETURNING image_key, results
    `, [userId, activeKey, MAX_PERSON_IMAGE_HISTORY - 1])
    return historyImageKeys(pruned.rows.map((row) => ({ imageKey: row.image_key, results: parseHistoryResults(row.results) })))
  }

  async upsertPersonImage(userId: string, record: PersonImageRecord): Promise<string[]> {
    return this.withPersonImageLock(userId, async (client) => {
      await this.shelveCurrentPhoto(client, userId)
      await client.query(`
        INSERT INTO person_images (user_id, image_key, width, height, warnings, created_at)
        VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (user_id) DO UPDATE SET
          image_key=EXCLUDED.image_key, width=EXCLUDED.width, height=EXCLUDED.height,
          warnings=EXCLUDED.warnings, created_at=EXCLUDED.created_at
      `, [userId, record.imageKey, record.width, record.height, record.warnings, record.createdAt])
      await client.query(`
        INSERT INTO person_image_history (user_id, image_key, width, height, warnings, results, created_at, last_used_at)
        VALUES ($1,$2,$3,$4,$5,'[]'::jsonb,$6,now())
        ON CONFLICT (user_id, image_key) DO UPDATE SET results = '[]'::jsonb, last_used_at = now()
      `, [userId, record.imageKey, record.width, record.height, record.warnings, record.createdAt])
      return this.pruneHistory(client, userId, record.imageKey)
    })
  }

  async addPersonImageWarning(userId: string, imageKey: string, warning: string): Promise<void> {
    await this.withPersonImageLock(userId, async (client) => {
      for (const table of ['person_images', 'person_image_history']) {
        await client.query(
          `UPDATE ${table} SET warnings = array_append(warnings, $3::text) WHERE user_id = $1 AND image_key = $2`,
          [userId, imageKey, warning],
        )
      }
    })
  }

  async deletePersonImage(userId: string): Promise<string | null> {
    return this.withPersonImageLock(userId, async (client) => {
      const result = await client.query<{ image_key: string }>(
        'DELETE FROM person_images WHERE user_id = $1 RETURNING image_key', [userId],
      )
      const imageKey = result.rows[0]?.image_key ?? null
      if (imageKey) await client.query('DELETE FROM person_image_history WHERE user_id = $1 AND image_key = $2', [userId, imageKey])
      return imageKey
    })
  }

  async listPersonImageHistory(userId: string): Promise<PersonImageHistoryRecord[]> {
    const result = await this.pool.query<HistoryRow>(`
      SELECT h.id, h.image_key, h.width, h.height, h.warnings, h.results, h.created_at, h.last_used_at,
        (h.image_key = p.image_key) IS TRUE AS active
      FROM person_image_history h LEFT JOIN person_images p ON p.user_id = h.user_id
      WHERE h.user_id = $1
      ORDER BY active DESC, h.last_used_at DESC, h.created_at DESC
    `, [userId])
    return result.rows.map(toHistoryRecord)
  }

  async activatePersonImage(userId: string, historyId: string): Promise<PersonImageRecord | null> {
    return this.withPersonImageLock(userId, async (client) => {
      const target = (await client.query<HistoryRow>(`
        SELECT id, image_key, width, height, warnings, results, created_at, last_used_at, false AS active
        FROM person_image_history WHERE user_id = $1 AND id = $2
      `, [userId, historyId])).rows[0]
      if (!target) return null
      const record: PersonImageRecord = {
        id: 'current', imageKey: target.image_key, width: target.width, height: target.height,
        warnings: target.warnings ?? [], createdAt: iso(target.created_at),
      }
      const current = await client.query<{ image_key: string }>('SELECT image_key FROM person_images WHERE user_id = $1', [userId])
      if (current.rows[0]?.image_key === target.image_key) {
        await client.query('UPDATE person_image_history SET last_used_at = now() WHERE id = $1', [target.id])
        return record
      }
      await this.shelveCurrentPhoto(client, userId)
      await client.query(`
        INSERT INTO person_images (user_id, image_key, width, height, warnings, created_at)
        VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (user_id) DO UPDATE SET
          image_key=EXCLUDED.image_key, width=EXCLUDED.width, height=EXCLUDED.height,
          warnings=EXCLUDED.warnings, created_at=EXCLUDED.created_at
      `, [userId, record.imageKey, record.width, record.height, record.warnings, target.created_at])
      for (const result of parseHistoryResults(target.results)) {
        await client.query(
          'INSERT INTO try_on_images (user_id, angle, image_url, image_key, created_at) VALUES ($1,$2,$3,$4,$5)',
          [userId, result.angle, result.imageUrl, result.imageKey, result.createdAt],
        )
      }
      // The results now live in try_on_images again: keep each key in exactly one place.
      await client.query(`UPDATE person_image_history SET results = '[]'::jsonb, last_used_at = now() WHERE id = $1`, [target.id])
      return record
    })
  }

  async deletePersonImageHistory(userId: string, historyId: string): Promise<string[] | null> {
    return this.withPersonImageLock(userId, async (client) => {
      const removed = (await client.query<{ image_key: string; results: unknown }>(
        'DELETE FROM person_image_history WHERE user_id = $1 AND id = $2 RETURNING image_key, results', [userId, historyId],
      )).rows[0]
      if (!removed) return null
      await client.query('DELETE FROM person_images WHERE user_id = $1 AND image_key = $2', [userId, removed.image_key])
      return historyImageKeys([{ imageKey: removed.image_key, results: parseHistoryResults(removed.results) }])
    })
  }

  async listTryOnResults(userId: string): Promise<TryOnResultRecord[]> {
    const result = await this.pool.query<{
      angle: TryOnAngle; image_url: string; image_key: string | null; created_at: Date | string
    }>('SELECT angle, image_url, image_key, created_at FROM try_on_images WHERE user_id = $1', [userId])
    return result.rows.map((row) => ({
      angle: row.angle, imageUrl: row.image_url, imageKey: row.image_key, createdAt: iso(row.created_at),
    }))
  }

  async upsertTryOnResult(userId: string, record: TryOnResultRecord): Promise<void> {
    await this.pool.query(`
      INSERT INTO try_on_images (user_id, angle, image_url, image_key, created_at)
      VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (user_id, angle) DO UPDATE SET
        image_url=EXCLUDED.image_url, image_key=EXCLUDED.image_key, created_at=EXCLUDED.created_at
    `, [userId, record.angle, record.imageUrl, record.imageKey, record.createdAt])
  }

  async deleteTryOnResult(userId: string, angle: TryOnResultRecord['angle']): Promise<string | null> {
    const result = await this.pool.query<{ image_key: string | null }>(
      'DELETE FROM try_on_images WHERE user_id = $1 AND angle = $2 RETURNING image_key',
      [userId, angle],
    )
    return result.rows[0]?.image_key ?? null
  }

  async listSavedOutfits(userId: string, options?: ListOptions): Promise<SavedOutfitRecord[]> {
    const values: Array<string | number> = [userId]
    const pagination = options?.limit !== undefined
      ? ` LIMIT $${values.push(options.limit)} OFFSET $${values.push(options.offset ?? 0)}`
      : ''
    const result = await this.pool.query<SavedOutfitRow>(`SELECT ${SAVED_OUTFIT_COLUMNS}
      FROM saved_outfits WHERE user_id = $1 ORDER BY created_at DESC, id DESC${pagination}`, values)
    return result.rows.map(toSavedOutfit)
  }

  async renameOutfit(userId: string, id: string, title: string, onlyIfUnset = false) {
    const result = await this.pool.query('UPDATE saved_outfits SET title=$3 WHERE user_id=$1 AND id::text=$2' + (onlyIfUnset ? ' AND title IS NULL' : ''), [userId, id, title])
    return result.rowCount === 1
  }

  async countSavedOutfits(userId: string): Promise<number> {
    const result = await this.pool.query<{ count: string }>('SELECT count(*)::text AS count FROM saved_outfits WHERE user_id=$1', [userId])
    return Number(result.rows[0]?.count ?? 0)
  }

  async findPendingOutfit(userId: string, frontImageUrl: string): Promise<SavedOutfitRecord | null> {
    const result = await this.pool.query<SavedOutfitRow>(`SELECT ${SAVED_OUTFIT_COLUMNS}
        FROM saved_outfits WHERE user_id=$1 AND front_image_url=$2 AND back_image_url IS NULL LIMIT 1`, [userId, frontImageUrl])
    const row = result.rows[0]
    return row ? toSavedOutfit(row) : null
  }

  async saveOutfit(userId: string, record: SavedOutfitRecord): Promise<void> {
    await this.pool.query(SAVE_OUTFIT_SQL, saveOutfitValues(userId, record))
  }

  async saveOutfitIfBelowLimit(userId: string, record: SavedOutfitRecord, maxItems: number): Promise<boolean> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))', [userId])
      const existing = await client.query('SELECT 1 FROM saved_outfits WHERE user_id=$1 AND id=$2', [userId, record.id])
      if ((existing.rowCount ?? 0) === 0) {
        const countResult = await client.query<{ count: string }>(
          'SELECT count(*)::text AS count FROM saved_outfits WHERE user_id=$1',
          [userId],
        )
        if (Number(countResult.rows[0]?.count ?? 0) >= maxItems) {
          await client.query('ROLLBACK')
          return false
        }
      }
      await client.query(SAVE_OUTFIT_SQL, saveOutfitValues(userId, record))
      await client.query('COMMIT')
      return true
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }

  async deleteSavedOutfit(userId: string, id: string): Promise<SavedOutfitRecord | null> {
    const result = await this.pool.query<SavedOutfitRow>(`DELETE FROM saved_outfits WHERE user_id=$1 AND id=$2 RETURNING
        ${SAVED_OUTFIT_COLUMNS}`, [userId, id])
    const row = result.rows[0]
    return row ? toSavedOutfit(row) : null
  }

  async setInspirationCredit(userId: string, id: string, credit: boolean): Promise<boolean> {
    const result = await this.pool.query(
      'UPDATE saved_outfits SET inspiration_credit=$3 WHERE user_id=$1 AND id::text=$2 AND inspiration_post_id IS NOT NULL',
      [userId, id, credit],
    )
    return result.rowCount === 1
  }

  async inspirationSources(postIds: string[]): Promise<Record<string, OutfitInspirationSource>> {
    const ids = [...new Set(postIds.filter(isInspirationPostId))]
    if (!ids.length) return {}
    const result = await this.pool.query<{ id: string; owner_id: string; status: string; display_name: string | null }>(
      `SELECT k.id, k.owner_id, k.status, p.display_name FROM koc_posts k
        LEFT JOIN profiles p ON p.id = k.owner_id WHERE k.id = ANY($1::uuid[])`, [ids])
    return Object.fromEntries(result.rows.map((row) => [row.id, {
      kocId: row.owner_id, kocName: row.display_name?.trim() || null, published: row.status === 'published',
    }]))
  }

  async isImageKeySaved(userId: string, key: string): Promise<boolean> {
    const result = await this.pool.query<{ used: boolean }>(`
      SELECT EXISTS (SELECT 1 FROM saved_outfits WHERE user_id=$1 AND (front_image_key=$2 OR back_image_key=$2))
          OR EXISTS (SELECT 1 FROM person_image_history WHERE user_id=$1 AND (
            image_key=$2 OR results @> jsonb_build_array(jsonb_build_object('imageKey', $2::text))
          )) AS used
    `, [userId, key])
    return Boolean(result.rows[0]?.used)
  }

  async listSavedLooks(userId: string): Promise<SavedLookRecord[]> {
    const result = await this.pool.query<SavedLookRow>(SAVED_LOOKS_SELECT, [userId])
    return result.rows.map(toSavedLook)
  }

  async addSavedLook(userId: string, garmentIds: string[], maxItems: number, savedAt?: string): Promise<SavedLookRecord[]> {
    const ids = [...new Set(garmentIds)]
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      // Hai lần lưu cùng lúc không được tạo bản trùng hay vượt giới hạn.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,16))', [userId])
      const looks = (await client.query<SavedLookRow>(SAVED_LOOKS_SELECT, [userId])).rows.map(toSavedLook)
      const key = lookKey(ids)
      const existing = looks.find((look) => lookKey(look.garmentIds) === key)
      const createdAt = lookTimestamp({ newest: looks[0]?.createdAt, existing: existing?.createdAt, savedAt })
      if (existing) {
        await client.query('UPDATE saved_looks SET garment_ids=$3, created_at=$4 WHERE user_id=$1 AND id=$2', [userId, existing.id, ids, createdAt])
      } else {
        await client.query('INSERT INTO saved_looks (user_id, garment_ids, created_at) VALUES ($1,$2,$3)', [userId, ids, createdAt])
      }
      await client.query(`DELETE FROM saved_looks WHERE user_id=$1 AND id NOT IN (
        SELECT id FROM saved_looks WHERE user_id=$1 ORDER BY created_at DESC, id DESC LIMIT $2
      )`, [userId, maxItems])
      const result = await client.query<SavedLookRow>(SAVED_LOOKS_SELECT, [userId])
      await client.query('COMMIT')
      return result.rows.map(toSavedLook)
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }

  async deleteSavedLook(userId: string, id: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM saved_looks WHERE user_id=$1 AND id=$2', [userId, id])
    return (result.rowCount ?? 0) > 0
  }

  async listWornLog(userId: string, sinceDate: string): Promise<WornDayRecord[]> {
    // Đọc ngày dạng chữ: driver đổi kiểu date sang Date theo múi giờ máy chủ, dễ lệch một ngày.
    const result = await this.pool.query<{ worn_on: string; garment_ids: string[]; updated_at: Date | string }>(
      `SELECT worn_on::text AS worn_on, garment_ids, updated_at FROM outfit_worn_log
        WHERE user_id=$1 AND worn_on >= $2::date ORDER BY worn_on DESC`,
      [userId, sinceDate],
    )
    return result.rows.map((row) => ({ date: row.worn_on, garmentIds: row.garment_ids ?? [], updatedAt: iso(row.updated_at) }))
  }

  async setWornDay(userId: string, date: string, garmentIds: string[], keepSince: string): Promise<void> {
    await this.pool.query(`
      WITH pruned AS (DELETE FROM outfit_worn_log WHERE user_id=$1 AND worn_on < $4::date)
      INSERT INTO outfit_worn_log (user_id, worn_on, garment_ids, updated_at) VALUES ($1, $2::date, $3, now())
      ON CONFLICT (user_id, worn_on) DO UPDATE SET garment_ids=EXCLUDED.garment_ids, updated_at=EXCLUDED.updated_at
    `, [userId, date, [...new Set(garmentIds)], keepSince])
  }

  async addFeedbackEvent(userId: string, event: Omit<FeedbackEventRecord, 'createdAt'>, keepSince: string, maxEvents: number): Promise<void> {
    await this.pool.query(`
      WITH inserted AS (
        INSERT INTO outfit_feedback (user_id, kind, garment_ids, removed_id) VALUES ($1, $2, $3, $4)
      ), expired AS (
        DELETE FROM outfit_feedback WHERE user_id=$1 AND created_at < $5::timestamptz
      )
      DELETE FROM outfit_feedback WHERE user_id=$1 AND id IN (
        SELECT id FROM outfit_feedback WHERE user_id=$1 ORDER BY created_at DESC, id DESC OFFSET $6
      )
    `, [userId, event.kind, [...new Set(event.garmentIds)], event.removedId, keepSince, Math.max(0, maxEvents - 1)])
  }

  async addRecommendationImpression(userId: string, impression: RecommendationImpression, keepSince: string): Promise<void> {
    await this.pool.query(`
      WITH inserted AS (
        INSERT INTO recommendation_impressions (user_id, vibe, shown, outfit_ids, excluded) VALUES ($1, $2, $3, $4, $5)
      )
      DELETE FROM recommendation_impressions WHERE user_id=$1 AND (created_at < $6::timestamptz OR id IN (
        SELECT id FROM recommendation_impressions WHERE user_id=$1 ORDER BY created_at DESC, id DESC OFFSET $7
      ))
    `, [userId, impression.vibe, impression.shown, impression.outfitIds, impression.excluded, keepSince, MAX_IMPRESSIONS_PER_USER - 1])
  }

  async listFeedbackSince(userId: string, since: string, limit: number): Promise<FeedbackEventRecord[]> {
    const result = await this.pool.query<{ kind: FeedbackKind; garment_ids: string[]; removed_id: string | null; created_at: Date | string }>(`
      SELECT kind, garment_ids, removed_id, created_at FROM outfit_feedback
      WHERE user_id=$1 AND created_at >= $2::timestamptz ORDER BY created_at DESC, id DESC LIMIT $3
    `, [userId, since, limit])
    return result.rows.map((row) => ({
      kind: row.kind,
      garmentIds: row.garment_ids,
      removedId: row.removed_id,
      createdAt: new Date(row.created_at).toISOString(),
    }))
  }

  async clearWornDay(userId: string, date: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM outfit_worn_log WHERE user_id=$1 AND worn_on=$2::date', [userId, date])
    return (result.rowCount ?? 0) > 0
  }

  async getStyleProfile(userId: string): Promise<StyleProfile | null> {
    const result = await this.pool.query<{ profile: unknown }>('SELECT profile FROM style_profiles WHERE user_id=$1', [userId])
    return result.rows[0] ? parseStoredStyleProfile(result.rows[0].profile) : null
  }

  async saveStyleProfile(userId: string, profile: StyleProfile): Promise<StyleProfile> {
    await this.pool.query(`
      INSERT INTO style_profiles (user_id, profile, updated_at) VALUES ($1, $2::jsonb, now())
      ON CONFLICT (user_id) DO UPDATE SET profile=EXCLUDED.profile, updated_at=EXCLUDED.updated_at
    `, [userId, JSON.stringify(profile)])
    return profile
  }

  async getWardrobeAnalysisConsent(userId: string): Promise<boolean | null> {
    const result = await this.pool.query<{ allowed: boolean }>('SELECT allowed FROM wardrobe_analysis_consents WHERE user_id=$1', [userId])
    return result.rows[0] ? result.rows[0].allowed : null
  }

  async setWardrobeAnalysisConsent(userId: string, allowed: boolean): Promise<boolean> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      await client.query(`
        INSERT INTO wardrobe_analysis_consents (user_id, allowed, decided_at) VALUES ($1, $2, now())
        ON CONFLICT (user_id) DO UPDATE SET allowed=EXCLUDED.allowed, decided_at=EXCLUDED.decided_at
      `, [userId, allowed])
      if (!allowed) {
        await client.query('DELETE FROM outfit_feedback WHERE user_id=$1', [userId])
        await client.query('UPDATE recommendation_impressions SET outfit_ids=NULL WHERE user_id=$1 AND outfit_ids IS NOT NULL', [userId])
      }
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
    return allowed
  }

  async getOnboardingStatus(userId: string): Promise<OnboardingStatus | null> {
    const result = await this.pool.query<{ status: OnboardingStatus }>('SELECT status FROM onboarding_states WHERE user_id=$1', [userId])
    return result.rows[0]?.status ?? null
  }

  async setOnboardingStatus(userId: string, status: OnboardingStatus): Promise<OnboardingStatus> {
    await this.pool.query(`
      INSERT INTO onboarding_states (user_id, status, decided_at) VALUES ($1, $2, now())
      ON CONFLICT (user_id) DO UPDATE SET status=EXCLUDED.status, decided_at=EXCLUDED.decided_at
    `, [userId, status])
    return status
  }

  async clearAllUserData(userId: string): Promise<DeletedUserData> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      const person = await client.query<{ image_key: string }>('SELECT image_key FROM person_images WHERE user_id=$1', [userId])
      const results = await client.query<{ image_key: string | null }>('SELECT image_key FROM try_on_images WHERE user_id=$1', [userId])
      const outfits = await client.query<{ front_image_key: string | null; back_image_key: string | null }>(
        'SELECT front_image_key, back_image_key FROM saved_outfits WHERE user_id=$1', [userId],
      )
      const history = await client.query<{ image_key: string; results: unknown }>(
        'SELECT image_key, results FROM person_image_history WHERE user_id=$1', [userId],
      )
      await client.query('DELETE FROM person_image_history WHERE user_id=$1', [userId])
      await client.query('DELETE FROM person_images WHERE user_id=$1', [userId])
      await client.query('DELETE FROM try_on_images WHERE user_id=$1', [userId])
      await client.query('DELETE FROM starter_closets WHERE user_id=$1', [userId])
      await client.query('DELETE FROM saved_outfits WHERE user_id=$1', [userId])
      await client.query('DELETE FROM saved_looks WHERE user_id=$1', [userId])
      await client.query('DELETE FROM outfit_worn_log WHERE user_id=$1', [userId])
      await client.query('DELETE FROM outfit_feedback WHERE user_id=$1', [userId])
      await client.query('DELETE FROM recommendation_impressions WHERE user_id=$1', [userId])
      await client.query('DELETE FROM style_profiles WHERE user_id=$1', [userId])
      await client.query('DELETE FROM wardrobe_analysis_consents WHERE user_id=$1', [userId])
      await client.query('COMMIT')
      return {
        personImageKey: person.rows[0]?.image_key ?? null,
        resultImageKeys: [...new Set([
          ...results.rows.map((row) => row.image_key),
          ...outfits.rows.flatMap((row) => [row.front_image_key, row.back_image_key]),
        ].filter((key): key is string => Boolean(key)))],
        historyImageKeys: historyImageKeys(history.rows.map((row) => ({ imageKey: row.image_key, results: parseHistoryResults(row.results) }))),
      }
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }

  async close(): Promise<void> {}
}

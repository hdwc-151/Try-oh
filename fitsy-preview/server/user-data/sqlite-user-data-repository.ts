import { SharedPollStore } from '../social/shared-poll-store.js'
import { randomUUID } from 'node:crypto'
import Database from 'better-sqlite3'
import {
  historyImageKeys,
  MAX_PERSON_IMAGE_HISTORY,
  parseHistoryResults,
  type PersonImageHistoryRecord,
  type PersonImageRecord,
} from './person-image.js'
import type { SavedOutfitRecord } from './saved-outfit.js'
import { lookKey, lookTimestamp, type SavedLookRecord, type WornDayRecord } from './saved-look.js'
import type { FeedbackEventRecord, FeedbackKind } from './outfit-feedback.js'
import type { TryOnResultRecord } from './try-on-result.js'
import type { TryOnAngle } from '../providers/image-provider.js'
import type { DeletedUserData, UserDataRepository } from './user-data-repository.js'
import type { ListOptions } from '../http/pagination.js'

type PersonImageRow = {
  user_id: string
  image_key: string
  width: number
  height: number
  warnings_json: string
  created_at: string
}

type HistoryRow = {
  id: string
  user_id: string
  image_key: string
  width: number
  height: number
  warnings_json: string
  results_json: string
  created_at: string
  last_used_at: string
}

const toHistoryRecord = (row: HistoryRow, active: boolean): PersonImageHistoryRecord => ({
  id: row.id,
  imageKey: row.image_key,
  width: row.width,
  height: row.height,
  warnings: JSON.parse(row.warnings_json) as string[],
  createdAt: row.created_at,
  lastUsedAt: row.last_used_at,
  active,
  results: parseHistoryResults(row.results_json),
})

export class SqliteUserDataRepository implements UserDataRepository {
  readonly publicPolls: SharedPollStore
  private readonly database: Database.Database

  constructor(databasePath: string) {
    this.database = new Database(databasePath)
    this.database.pragma('journal_mode = WAL')
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS starter_closets (
        user_id TEXT PRIMARY KEY, item_ids TEXT NOT NULL, revision INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS person_image (
        user_id TEXT PRIMARY KEY,
        image_key TEXT NOT NULL,
        width INTEGER NOT NULL,
        height INTEGER NOT NULL,
        warnings_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS try_on_results (
        id TEXT PRIMARY KEY,
        image_key TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS try_on_images (
        user_id TEXT NOT NULL,
        angle TEXT NOT NULL CHECK (angle IN ('front', 'back')),
        image_url TEXT NOT NULL,
        image_key TEXT,
        created_at TEXT NOT NULL,
        PRIMARY KEY (user_id, angle)
      );

      CREATE TABLE IF NOT EXISTS saved_outfits (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        front_image_url TEXT NOT NULL,
        front_image_key TEXT,
        back_image_url TEXT,
        back_image_key TEXT,
        garment_ids_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS saved_looks (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        garment_ids_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_saved_looks_user_created ON saved_looks(user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS outfit_worn_log (
        user_id TEXT NOT NULL,
        worn_on TEXT NOT NULL,
        garment_ids_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, worn_on)
      );

      CREATE TABLE IF NOT EXISTS outfit_feedback (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        garment_ids_json TEXT NOT NULL,
        removed_id TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_outfit_feedback_user_created ON outfit_feedback(user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS person_image_history (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        image_key TEXT NOT NULL,
        width INTEGER NOT NULL,
        height INTEGER NOT NULL,
        warnings_json TEXT NOT NULL,
        results_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        last_used_at TEXT NOT NULL,
        UNIQUE (user_id, image_key)
      );
      CREATE INDEX IF NOT EXISTS idx_person_image_history_user_used ON person_image_history(user_id, last_used_at DESC);
    `)
    this.database.exec(`CREATE TABLE IF NOT EXISTS public_poll_links (
  slug TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  option_a TEXT NOT NULL REFERENCES saved_outfits(id) ON DELETE CASCADE,
  option_b TEXT NOT NULL REFERENCES saved_outfits(id) ON DELETE CASCADE,
  expires BIGINT NOT NULL, blind INTEGER NOT NULL CHECK (blind IN (0,1)), CHECK (option_a <> option_b)
);
CREATE INDEX IF NOT EXISTS public_poll_owner ON public_poll_links(owner,expires);
CREATE TABLE IF NOT EXISTS public_poll_ballots (
  slug TEXT NOT NULL REFERENCES public_poll_links(slug) ON DELETE CASCADE,
  voter TEXT NOT NULL, choice TEXT NOT NULL CHECK (choice IN ('A','B')),
  reaction TEXT CHECK (reaction IN ('fire','fit','swap_shoes','too_hot','need_link')),
  PRIMARY KEY (slug,voter)
);
`)
    this.publicPolls = new SharedPollStore({
      rows: async (sql, args) => this.database.prepare(sql).all(...args) as Record<string, unknown>[],
      change: async (sql, args) => this.database.prepare(sql).run(...args).changes,
    })
    const personColumns = this.database.pragma('table_info(person_image)') as Array<{ name: string }>
    if (!personColumns.some((column) => column.name === 'user_id')) {
      this.database.exec(`
        BEGIN;
        ALTER TABLE person_image RENAME TO person_image_legacy;
        CREATE TABLE person_image (
          user_id TEXT PRIMARY KEY,
          image_key TEXT NOT NULL,
          width INTEGER NOT NULL,
          height INTEGER NOT NULL,
          warnings_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        INSERT INTO person_image (user_id, image_key, width, height, warnings_json, created_at)
          SELECT 'legacy', image_key, width, height, warnings_json, created_at FROM person_image_legacy;
        DROP TABLE person_image_legacy;
        COMMIT;
      `)
    }
    const resultColumns = this.database.pragma('table_info(try_on_images)') as Array<{ name: string }>
    if (!resultColumns.some((column) => column.name === 'image_key')) {
      this.database.exec('ALTER TABLE try_on_images ADD COLUMN image_key TEXT')
    }
    if (!resultColumns.some((column) => column.name === 'user_id')) {
      this.database.exec(`
        BEGIN;
        ALTER TABLE try_on_images RENAME TO try_on_images_legacy;
        CREATE TABLE try_on_images (
          user_id TEXT NOT NULL,
          angle TEXT NOT NULL CHECK (angle IN ('front', 'back')),
          image_url TEXT NOT NULL,
          image_key TEXT,
          created_at TEXT NOT NULL,
          PRIMARY KEY (user_id, angle)
        );
        INSERT INTO try_on_images (user_id, angle, image_url, image_key, created_at)
          SELECT 'legacy', angle, image_url, image_key, created_at FROM try_on_images_legacy;
        DROP TABLE try_on_images_legacy;
        COMMIT;
      `)
    }
    const savedOutfitColumns = this.database.pragma('table_info(saved_outfits)') as Array<{ name: string; notnull: number }>
    const backImageUrlColumn = savedOutfitColumns.find((column) => column.name === 'back_image_url')
    if (backImageUrlColumn?.notnull === 1) {
      this.database.exec(`
        BEGIN;
        CREATE TABLE saved_outfits_next (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL DEFAULT 'legacy',
          front_image_url TEXT NOT NULL,
          front_image_key TEXT,
          back_image_url TEXT,
          back_image_key TEXT,
          garment_ids_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        INSERT INTO saved_outfits_next
          SELECT id, 'legacy', front_image_url, front_image_key, back_image_url, back_image_key,
            garment_ids_json, created_at
          FROM saved_outfits;
        DROP TABLE saved_outfits;
        ALTER TABLE saved_outfits_next RENAME TO saved_outfits;
        COMMIT;
      `)
    }
    const refreshedSavedColumns = this.database.pragma('table_info(saved_outfits)') as Array<{ name: string }>
    if (!refreshedSavedColumns.some((column) => column.name === 'user_id')) {
      this.database.exec("ALTER TABLE saved_outfits ADD COLUMN user_id TEXT NOT NULL DEFAULT 'legacy'")
    }
    this.database.exec('CREATE INDEX IF NOT EXISTS idx_saved_outfits_user_created ON saved_outfits(user_id, created_at DESC)')
    if (!refreshedSavedColumns.some(c => c.name === 'title')) this.database.exec('ALTER TABLE saved_outfits ADD COLUMN title TEXT')
    // Ảnh đang dùng từ trước khi có lịch sử trở thành mục đầu tiên của lịch sử.
    const missingHistory = this.database.prepare(`
      SELECT p.* FROM person_image p WHERE NOT EXISTS (
        SELECT 1 FROM person_image_history h WHERE h.user_id = p.user_id AND h.image_key = p.image_key
      )
    `).all() as PersonImageRow[]
    for (const row of missingHistory) {
      this.database.prepare(`
        INSERT INTO person_image_history (id, user_id, image_key, width, height, warnings_json, results_json, created_at, last_used_at)
        VALUES (?, ?, ?, ?, ?, ?, '[]', ?, ?)
      `).run(randomUUID(), row.user_id, row.image_key, row.width, row.height, row.warnings_json, row.created_at, row.created_at)
    }
    if (this.listSavedOutfits('legacy').length === 0) {
      const currentResults = this.listTryOnResults('legacy')
      const front = currentResults.find((result) => result.angle === 'front')
      const back = currentResults.find((result) => result.angle === 'back')
      if (front && back) {
        this.saveOutfit('legacy', {
          id: `imported-${Date.now()}`,
          frontImageUrl: front.imageUrl,
          frontImageKey: front.imageKey,
          backImageUrl: back.imageUrl,
          backImageKey: back.imageKey,
          garmentIds: [],
          createdAt: front.createdAt > back.createdAt ? front.createdAt : back.createdAt,
        })
      }
    }
  }

  getPersonImage(userId: string): PersonImageRecord | null {
    const row = this.database.prepare('SELECT * FROM person_image WHERE user_id = ?').get(userId) as PersonImageRow | undefined
    if (!row) return null
    return {
      id: 'current',
      imageKey: row.image_key,
      width: row.width,
      height: row.height,
      warnings: JSON.parse(row.warnings_json) as string[],
      createdAt: row.created_at,
    }
  }

  /**
   * Timestamps for last_used_at must keep their order even inside one millisecond:
   * an upload right after a switch would otherwise tie with the photo it replaced.
   */
  private lastUsedClock = 0
  private nextUsedAt(): string {
    this.lastUsedClock = Math.max(Date.now(), this.lastUsedClock + 1)
    return new Date(this.lastUsedClock).toISOString()
  }

  private writePersonImage(userId: string, record: PersonImageRecord): void {
    this.database.prepare(`
      INSERT INTO person_image (user_id, image_key, width, height, warnings_json, created_at)
      VALUES (@userId, @imageKey, @width, @height, @warningsJson, @createdAt)
      ON CONFLICT(user_id) DO UPDATE SET
        image_key = excluded.image_key,
        width = excluded.width,
        height = excluded.height,
        warnings_json = excluded.warnings_json,
        created_at = excluded.created_at
    `).run({ userId, ...record, warningsJson: JSON.stringify(record.warnings) })
  }

  private upsertHistory(userId: string, record: Omit<PersonImageRecord, 'id'>, results: TryOnResultRecord[]): void {
    this.database.prepare(`
      INSERT INTO person_image_history (id, user_id, image_key, width, height, warnings_json, results_json, created_at, last_used_at)
      VALUES (@id, @userId, @imageKey, @width, @height, @warningsJson, @resultsJson, @createdAt, @lastUsedAt)
      ON CONFLICT(user_id, image_key) DO UPDATE SET
        results_json = excluded.results_json,
        last_used_at = excluded.last_used_at
    `).run({
      id: randomUUID(), userId, imageKey: record.imageKey, width: record.width, height: record.height,
      warningsJson: JSON.stringify(record.warnings), resultsJson: JSON.stringify(results),
      createdAt: record.createdAt, lastUsedAt: this.nextUsedAt(),
    })
  }

  /** Moves the current try-on results into the history entry of the photo in use. */
  private shelveCurrentPhoto(userId: string): void {
    const current = this.getPersonImage(userId)
    if (current) this.upsertHistory(userId, current, this.listTryOnResults(userId))
    this.database.prepare('DELETE FROM try_on_images WHERE user_id = ?').run(userId)
  }

  private pruneHistory(userId: string, activeKey: string): string[] {
    const rows = this.database.prepare(`
      SELECT id, image_key, results_json FROM person_image_history
      WHERE user_id = ? AND image_key <> ?
      ORDER BY last_used_at DESC, created_at DESC
    `).all(userId, activeKey) as Array<{ id: string; image_key: string; results_json: string }>
    const dropped = rows.slice(MAX_PERSON_IMAGE_HISTORY - 1)
    for (const row of dropped) this.database.prepare('DELETE FROM person_image_history WHERE id = ?').run(row.id)
    return historyImageKeys(dropped.map((row) => ({ imageKey: row.image_key, results: parseHistoryResults(row.results_json) })))
  }

  upsertPersonImage(userId: string, record: PersonImageRecord): string[] {
    return this.database.transaction(() => {
      this.shelveCurrentPhoto(userId)
      this.writePersonImage(userId, record)
      this.upsertHistory(userId, record, [])
      return this.pruneHistory(userId, record.imageKey)
    })()
  }

  deletePersonImage(userId: string): string | null {
    return this.database.transaction(() => {
      const imageKey = this.getPersonImage(userId)?.imageKey ?? null
      this.database.prepare('DELETE FROM person_image WHERE user_id = ?').run(userId)
      if (imageKey) this.database.prepare('DELETE FROM person_image_history WHERE user_id = ? AND image_key = ?').run(userId, imageKey)
      return imageKey
    })()
  }

  listPersonImageHistory(userId: string): PersonImageHistoryRecord[] {
    const activeKey = this.getPersonImage(userId)?.imageKey
    const rows = this.database.prepare(`
      SELECT * FROM person_image_history WHERE user_id = ? ORDER BY last_used_at DESC, created_at DESC
    `).all(userId) as HistoryRow[]
    const records = rows.map((row) => toHistoryRecord(row, row.image_key === activeKey))
    return [...records.filter((record) => record.active), ...records.filter((record) => !record.active)]
  }

  activatePersonImage(userId: string, historyId: string): PersonImageRecord | null {
    return this.database.transaction(() => {
      const target = this.database.prepare('SELECT * FROM person_image_history WHERE user_id = ? AND id = ?')
        .get(userId, historyId) as HistoryRow | undefined
      if (!target) return null
      const record: PersonImageRecord = {
        id: 'current', imageKey: target.image_key, width: target.width, height: target.height,
        warnings: JSON.parse(target.warnings_json) as string[], createdAt: target.created_at,
      }
      if (this.getPersonImage(userId)?.imageKey !== target.image_key) {
        this.shelveCurrentPhoto(userId)
        this.writePersonImage(userId, record)
        for (const result of parseHistoryResults(target.results_json)) this.upsertTryOnResult(userId, result)
      }
      // The results now live in try_on_images again: keep each key in exactly one place.
      this.database.prepare("UPDATE person_image_history SET results_json = '[]', last_used_at = ? WHERE id = ?")
        .run(this.nextUsedAt(), target.id)
      return record
    })()
  }

  deletePersonImageHistory(userId: string, historyId: string): string[] | null {
    return this.database.transaction(() => {
      const row = this.database.prepare('SELECT image_key, results_json FROM person_image_history WHERE user_id = ? AND id = ?')
        .get(userId, historyId) as { image_key: string; results_json: string } | undefined
      if (!row) return null
      this.database.prepare('DELETE FROM person_image_history WHERE user_id = ? AND id = ?').run(userId, historyId)
      this.database.prepare('DELETE FROM person_image WHERE user_id = ? AND image_key = ?').run(userId, row.image_key)
      return historyImageKeys([{ imageKey: row.image_key, results: parseHistoryResults(row.results_json) }])
    })()
  }

  listTryOnResults(userId: string): TryOnResultRecord[] {
    const rows = this.database.prepare(
      'SELECT angle, image_url, image_key, created_at FROM try_on_images WHERE user_id = ?',
    ).all(userId) as Array<{ angle: TryOnAngle; image_url: string; image_key: string | null; created_at: string }>
    return rows.map((row) => ({
      angle: row.angle,
      imageUrl: row.image_url,
      imageKey: row.image_key,
      createdAt: row.created_at,
    }))
  }

  upsertTryOnResult(userId: string, record: TryOnResultRecord): void {
    this.database.prepare(`
      INSERT INTO try_on_images (user_id, angle, image_url, image_key, created_at)
      VALUES (@userId, @angle, @imageUrl, @imageKey, @createdAt)
      ON CONFLICT(user_id, angle) DO UPDATE SET
        image_url = excluded.image_url,
        image_key = excluded.image_key,
        created_at = excluded.created_at
    `).run({ userId, ...record })
  }

  deleteTryOnResult(userId: string, angle: TryOnResultRecord['angle']): string | null {
    const row = this.database.prepare(
      'SELECT image_key FROM try_on_images WHERE user_id = ? AND angle = ?',
    ).get(userId, angle) as { image_key: string | null } | undefined
    this.database.prepare('DELETE FROM try_on_images WHERE user_id = ? AND angle = ?').run(userId, angle)
    return row?.image_key ?? null
  }

  listSavedOutfits(userId: string, options?: ListOptions): SavedOutfitRecord[] {
    const paginated = options?.limit !== undefined
    const rows = this.database.prepare(`
      SELECT id, front_image_url, front_image_key, back_image_url, back_image_key,
        garment_ids_json, created_at, title
      FROM saved_outfits
      WHERE user_id = ?
      ORDER BY created_at DESC
      ${paginated ? 'LIMIT ? OFFSET ?' : ''}
    `).all(...(paginated ? [userId, options.limit!, options.offset ?? 0] : [userId])) as Array<{
      id: string
      front_image_url: string
      front_image_key: string | null
      back_image_url: string | null
      back_image_key: string | null
      title: string | null
      garment_ids_json: string
      created_at: string
    }>
    return rows.map((row) => ({
      id: row.id,
      frontImageUrl: row.front_image_url,
      frontImageKey: row.front_image_key,
      backImageUrl: row.back_image_url,
      backImageKey: row.back_image_key,
      ...(row.title === null ? {} : { title:row.title }),
      garmentIds: JSON.parse(row.garment_ids_json) as string[],
      createdAt: row.created_at,
    }))
  }

  renameOutfit(userId: string, id: string, title: string, onlyIfUnset = false) {
    return this.database.prepare('UPDATE saved_outfits SET title=? WHERE user_id=? AND id=?' + (onlyIfUnset ? ' AND title IS NULL' : '')).run(title,userId,id).changes === 1
  }

  countSavedOutfits(userId: string): number {
    const row = this.database.prepare('SELECT count(*) AS count FROM saved_outfits WHERE user_id = ?').get(userId) as { count: number }
    return row.count
  }

  findPendingOutfit(userId: string, frontImageUrl: string): SavedOutfitRecord | null {
    return this.listSavedOutfits(userId).find((outfit) => (
      outfit.frontImageUrl === frontImageUrl && outfit.backImageUrl === null
    )) ?? null
  }

  saveOutfit(userId: string, record: SavedOutfitRecord): void {
    this.database.prepare(`
      INSERT INTO saved_outfits (
        id, user_id, front_image_url, front_image_key, back_image_url, back_image_key,
        garment_ids_json, created_at
      ) VALUES (
        @id, @userId, @frontImageUrl, @frontImageKey, @backImageUrl, @backImageKey,
        @garmentIdsJson, @createdAt
      )
      ON CONFLICT(id) DO UPDATE SET
        front_image_url = excluded.front_image_url,
        front_image_key = excluded.front_image_key,
        back_image_url = excluded.back_image_url,
        back_image_key = excluded.back_image_key,
        garment_ids_json = excluded.garment_ids_json,
        created_at = excluded.created_at
    `).run({ userId, ...record, garmentIdsJson: JSON.stringify(record.garmentIds) })
  }

  saveOutfitIfBelowLimit(userId: string, record: SavedOutfitRecord, maxItems: number): boolean {
    const saveWithinLimit = this.database.transaction(() => {
      const existing = this.database
        .prepare('SELECT 1 FROM saved_outfits WHERE user_id = ? AND id = ?')
        .get(userId, record.id)
      if (!existing) {
        const row = this.database
          .prepare('SELECT count(*) AS count FROM saved_outfits WHERE user_id = ?')
          .get(userId) as { count: number }
        if (row.count >= maxItems) return false
      }
      this.saveOutfit(userId, record)
      return true
    })
    return saveWithinLimit()
  }

  deleteSavedOutfit(userId: string, id: string): SavedOutfitRecord | null {
    const outfit = this.listSavedOutfits(userId).find((item) => item.id === id) ?? null
    if (outfit) this.database.prepare('DELETE FROM saved_outfits WHERE user_id = ? AND id = ?').run(userId, id)
    return outfit
  }

  isImageKeySaved(userId: string, key: string): boolean {
    const inOutfit = this.database.prepare(`
      SELECT 1 FROM saved_outfits
      WHERE user_id = ? AND (front_image_key = ? OR back_image_key = ?)
      LIMIT 1
    `).get(userId, key, key)
    if (inOutfit) return true
    const history = this.database.prepare('SELECT image_key, results_json FROM person_image_history WHERE user_id = ?')
      .all(userId) as Array<{ image_key: string; results_json: string }>
    return historyImageKeys(history.map((row) => ({ imageKey: row.image_key, results: parseHistoryResults(row.results_json) })))
      .includes(key)
  }

  listSavedLooks(userId: string): SavedLookRecord[] {
    const rows = this.database.prepare(`
      SELECT id, garment_ids_json, created_at FROM saved_looks
      WHERE user_id = ? ORDER BY created_at DESC, id DESC
    `).all(userId) as Array<{ id: string; garment_ids_json: string; created_at: string }>
    return rows.map((row) => ({
      id: row.id,
      garmentIds: JSON.parse(row.garment_ids_json) as string[],
      createdAt: row.created_at,
    }))
  }

  addSavedLook(userId: string, garmentIds: string[], maxItems: number, savedAt?: string): SavedLookRecord[] {
    const add = this.database.transaction(() => {
      const ids = [...new Set(garmentIds)]
      const looks = this.listSavedLooks(userId)
      const key = lookKey(ids)
      const existing = looks.find((look) => lookKey(look.garmentIds) === key)
      const createdAt = lookTimestamp({ newest: looks[0]?.createdAt, existing: existing?.createdAt, savedAt })
      if (existing) {
        this.database.prepare('UPDATE saved_looks SET garment_ids_json = ?, created_at = ? WHERE user_id = ? AND id = ?')
          .run(JSON.stringify(ids), createdAt, userId, existing.id)
      } else {
        this.database.prepare('INSERT INTO saved_looks (id, user_id, garment_ids_json, created_at) VALUES (?, ?, ?, ?)')
          .run(randomUUID(), userId, JSON.stringify(ids), createdAt)
      }
      this.database.prepare(`
        DELETE FROM saved_looks WHERE user_id = ? AND id NOT IN (
          SELECT id FROM saved_looks WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?
        )
      `).run(userId, userId, maxItems)
      return this.listSavedLooks(userId)
    })
    return add()
  }

  deleteSavedLook(userId: string, id: string): boolean {
    return this.database.prepare('DELETE FROM saved_looks WHERE user_id = ? AND id = ?').run(userId, id).changes > 0
  }

  listWornLog(userId: string, sinceDate: string): WornDayRecord[] {
    const rows = this.database.prepare(`
      SELECT worn_on, garment_ids_json, updated_at FROM outfit_worn_log
      WHERE user_id = ? AND worn_on >= ? ORDER BY worn_on DESC
    `).all(userId, sinceDate) as Array<{ worn_on: string; garment_ids_json: string; updated_at: string }>
    return rows.map((row) => ({
      date: row.worn_on,
      garmentIds: JSON.parse(row.garment_ids_json) as string[],
      updatedAt: row.updated_at,
    }))
  }

  setWornDay(userId: string, date: string, garmentIds: string[], keepSince: string): void {
    const write = this.database.transaction(() => {
      this.database.prepare(`
        INSERT INTO outfit_worn_log (user_id, worn_on, garment_ids_json, updated_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id, worn_on) DO UPDATE SET
          garment_ids_json = excluded.garment_ids_json,
          updated_at = excluded.updated_at
      `).run(userId, date, JSON.stringify([...new Set(garmentIds)]), new Date().toISOString())
      this.database.prepare('DELETE FROM outfit_worn_log WHERE user_id = ? AND worn_on < ?').run(userId, keepSince)
    })
    write()
  }

  addFeedbackEvent(userId: string, event: Omit<FeedbackEventRecord, 'createdAt'>, keepSince: string, maxEvents: number): void {
    const insert = this.database.transaction(() => {
      this.database.prepare('INSERT INTO outfit_feedback (user_id, kind, garment_ids_json, removed_id, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(userId, event.kind, JSON.stringify([...new Set(event.garmentIds)]), event.removedId, new Date().toISOString())
      this.database.prepare('DELETE FROM outfit_feedback WHERE user_id = ? AND created_at < ?').run(userId, keepSince)
      this.database.prepare(`
        DELETE FROM outfit_feedback WHERE user_id = ? AND id NOT IN (
          SELECT id FROM outfit_feedback WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?
        )
      `).run(userId, userId, maxEvents)
    })
    insert()
  }

  listFeedbackSince(userId: string, since: string, limit: number): FeedbackEventRecord[] {
    const rows = this.database.prepare(`
      SELECT kind, garment_ids_json, removed_id, created_at FROM outfit_feedback
      WHERE user_id = ? AND created_at >= ? ORDER BY created_at DESC, id DESC LIMIT ?
    `).all(userId, since, limit) as Array<{ kind: FeedbackKind; garment_ids_json: string; removed_id: string | null; created_at: string }>
    return rows.map((row) => ({
      kind: row.kind,
      garmentIds: JSON.parse(row.garment_ids_json) as string[],
      removedId: row.removed_id,
      createdAt: row.created_at,
    }))
  }

  clearWornDay(userId: string, date: string): boolean {
    return this.database.prepare('DELETE FROM outfit_worn_log WHERE user_id = ? AND worn_on = ?').run(userId, date).changes > 0
  }

  getStarterCloset(userId: string) {
    const row = this.database.prepare('SELECT item_ids, revision FROM starter_closets WHERE user_id=?').get(userId) as { item_ids: string; revision: number } | undefined
    return row ? { itemIds: JSON.parse(row.item_ids) as string[], revision: row.revision } : { itemIds: [], revision: 0 }
  }

  saveStarterCloset(userId: string, ids: string[], revision: number) {
    const values = JSON.stringify(ids)
    const result = revision === 0
      ? this.database.prepare('INSERT OR IGNORE INTO starter_closets VALUES (?, ?, 1)').run(userId, values)
      : this.database.prepare('UPDATE starter_closets SET item_ids=?, revision=revision+1 WHERE user_id=? AND revision=?').run(values, userId, revision)
    return result.changes === 1
  }

  clearAllUserData(userId: string): DeletedUserData {
    const clear = this.database.transaction(() => {
      const personImageKey = this.getPersonImage(userId)?.imageKey ?? null
      const resultRows = this.database.prepare(
        'SELECT image_key FROM try_on_images WHERE user_id = ? AND image_key IS NOT NULL',
      ).all(userId) as Array<{ image_key: string }>
      const savedRows = this.database.prepare(`
        SELECT front_image_key, back_image_key FROM saved_outfits WHERE user_id = ?
      `).all(userId) as Array<{ front_image_key: string | null; back_image_key: string | null }>
      const history = this.listPersonImageHistory(userId)
      this.database.prepare('DELETE FROM person_image_history WHERE user_id = ?').run(userId)
      this.database.prepare('DELETE FROM person_image WHERE user_id = ?').run(userId)
      this.database.prepare('DELETE FROM try_on_images WHERE user_id = ?').run(userId)
      this.database.prepare('DELETE FROM starter_closets WHERE user_id = ?').run(userId)
      this.database.prepare('DELETE FROM saved_outfits WHERE user_id = ?').run(userId)
      this.database.prepare('DELETE FROM saved_looks WHERE user_id = ?').run(userId)
      this.database.prepare('DELETE FROM outfit_worn_log WHERE user_id = ?').run(userId)
      this.database.prepare('DELETE FROM outfit_feedback WHERE user_id = ?').run(userId)
      return {
        personImageKey,
        resultImageKeys: [...new Set([
          ...resultRows.map((row) => row.image_key),
          ...savedRows.flatMap((row) => [row.front_image_key, row.back_image_key]),
        ].filter((key): key is string => Boolean(key)))],
        historyImageKeys: historyImageKeys(history),
      }
    })
    return clear()
  }

  close(): void {
    this.database.close()
  }
}

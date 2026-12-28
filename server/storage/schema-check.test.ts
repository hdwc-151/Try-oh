import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { findMissingMigrations } from './schema-check.js'

describe('findMissingMigrations', () => {
  let database: TestDatabase
  beforeAll(async () => { database = await createTestDatabase() })
  afterAll(async () => { await database.close() })

  it('reports nothing when every migration ran', async () => {
    expect(await findMissingMigrations(database.pool)).toEqual([])
  })

  it('names the migration when a required column is missing', async () => {
    await database.db.exec('alter table social_polls drop column audience')
    expect(await findMissingMigrations(database.pool)).toEqual(['026_poll_audience.sql'])
  })

  it('names a migration once when one of its tables is missing', async () => {
    await database.db.exec('drop table outfit_worn_log')
    expect(await findMissingMigrations(database.pool)).toEqual(['026_poll_audience.sql', '029_saved_looks_worn_log.sql'])
  })

  it('names the KOC review migration when its profile column is missing', async () => {
    await database.db.exec('alter table profiles drop column koc_trusted')
    expect(await findMissingMigrations(database.pool)).toEqual(['026_poll_audience.sql', '029_saved_looks_worn_log.sql', '034_koc_review.sql'])
  })
})

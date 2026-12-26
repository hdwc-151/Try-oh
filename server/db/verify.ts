import 'dotenv/config'
import { createPostgresPool } from '../storage/postgres.js'
import { verifyReleaseSchema } from './release-schema.js'

const pool = createPostgresPool(process.env.DATABASE_URL ?? '')
try {
  await verifyReleaseSchema(pool)
  console.info('Verified Try-oh poll, receipt and database access requirements.')
} finally { await pool.end() }

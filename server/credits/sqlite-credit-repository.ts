import Database from 'better-sqlite3'
import type { CreditHold, CreditRepository } from './credit-repository.js'

export class SqliteCreditRepository implements CreditRepository {
  private readonly database: Database.Database

  constructor(databasePath: string) {
    this.database = new Database(databasePath)
    this.database.pragma('journal_mode = WAL')
    const columns = this.database.pragma('table_info(users)') as Array<{ name: string }>
    if (!columns.some((column) => column.name === 'credit_balance')) {
      this.database.exec('ALTER TABLE users ADD COLUMN credit_balance INTEGER NOT NULL DEFAULT 5')
    }
    this.database.exec("CREATE TABLE IF NOT EXISTS credit_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL,delta INTEGER NOT NULL,balance_after INTEGER NOT NULL,event_type TEXT NOT NULL,payment_order_id TEXT,created_at TEXT NOT NULL)")
    const ledgerColumns = this.database.pragma('table_info(credit_ledger)') as Array<{ name: string }>
    if (!ledgerColumns.some((column) => column.name === 'generation_key')) {
      this.database.exec('ALTER TABLE credit_ledger ADD COLUMN generation_key TEXT')
    }
    this.database.exec('CREATE TABLE IF NOT EXISTS extraction_reservations (credit_key TEXT PRIMARY KEY,user_id TEXT NOT NULL,amount INTEGER NOT NULL,touched_at INTEGER NOT NULL)')
  }

  getBalance(userId: string): number | null {
    const row = this.database.prepare('SELECT credit_balance FROM users WHERE id = ?').get(userId) as
      | { credit_balance: number }
      | undefined
    return row?.credit_balance ?? null
  }

  tryConsume(userId: string, amount: number, key?: string, hold = false): number | null {
    return this.database.transaction(() => {
      const result = this.database.prepare(
        'UPDATE users SET credit_balance = credit_balance - ? WHERE id = ? AND credit_balance >= ?',
      ).run(amount, userId, amount)
      if (result.changes !== 1) return null
      const balance = this.getBalance(userId)!
      this.database.prepare("INSERT INTO credit_ledger(user_id,delta,balance_after,event_type,created_at,generation_key) VALUES(?,?,?,'generation_reserved',?,?)")
        .run(userId, -amount, balance, new Date().toISOString(), key ?? null)
      if (hold && key) {
        this.database.prepare('INSERT INTO extraction_reservations(credit_key,user_id,amount,touched_at) VALUES(?,?,?,?)').run(key, userId, amount, Date.now())
      }
      return balance
    })()
  }

  refund(userId: string, amount: number, key?: string): number | null {
    return this.database.transaction(() => {
      if (key) {
        // Không hoàn quá số đã trừ của lượt này (T6).
        const totals = this.database.prepare(
          "SELECT coalesce(sum(CASE WHEN event_type='generation_reserved' THEN -delta ELSE 0 END),0) AS reserved, coalesce(sum(CASE WHEN event_type='generation_refunded' THEN delta ELSE 0 END),0) AS refunded FROM credit_ledger WHERE user_id=? AND generation_key=?",
        ).get(userId, key) as { reserved: number; refunded: number }
        if (amount > totals.reserved - totals.refunded) return null
      }
      const result = this.database.prepare(
        'UPDATE users SET credit_balance = MIN(1000000, credit_balance + ?) WHERE id = ?',
      ).run(amount, userId)
      if (result.changes !== 1) return null
      const balance = this.getBalance(userId)!
      this.database.prepare("INSERT INTO credit_ledger(user_id,delta,balance_after,event_type,created_at,generation_key) VALUES(?,?,?,'generation_refunded',?,?)")
        .run(userId, amount, balance, new Date().toISOString(), key ?? null)
      return balance
    })()
  }

  settleHold(userId: string, key: string, refundAmount: number): boolean {
    return this.database.transaction(() => {
      const closed = this.database.prepare('DELETE FROM extraction_reservations WHERE credit_key = ? AND user_id = ?').run(key, userId)
      if (closed.changes !== 1) return false
      if (refundAmount > 0) this.refund(userId, refundAmount, key)
      return true
    })()
  }

  touchHolds(keys: string[]): void {
    const touch = this.database.prepare('UPDATE extraction_reservations SET touched_at = ? WHERE credit_key = ?')
    for (const key of keys) touch.run(Date.now(), key)
  }

  listStaleHolds(olderThanMs: number): CreditHold[] {
    const rows = this.database.prepare('SELECT user_id,credit_key,amount FROM extraction_reservations WHERE touched_at < ? ORDER BY touched_at LIMIT 200')
      .all(Date.now() - olderThanMs) as Array<{ user_id: string; credit_key: string; amount: number }>
    return rows.map((row) => ({ userId: row.user_id, key: row.credit_key, amount: row.amount }))
  }

  close(): void {
    this.database.close()
  }
}

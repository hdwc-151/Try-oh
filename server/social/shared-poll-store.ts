import { randomUUID } from 'node:crypto'
import { AuthError } from '../auth/auth-service.js'
import type { reactions } from './poll-reactions.js'
import { UserQueue } from './user-queue.js'
import {
  DAILY_POLL_LINK_LIMIT_MESSAGE, LIVE_POLL_LINK_LIMIT_MESSAGE, MAX_BALLOTS_PER_LINK, MAX_DAILY_POLL_LINKS, MAX_LIVE_POLL_LINKS,
  MAX_WAITING_ACTIONS, POLL_LINK_RETENTION_MS,
} from './limits.js'

type SqlValue = string | number
type Row = Record<string, unknown>
type PollPhoto = { kind: 'stored'; key: string } | { kind: 'demo'; seed: string }

function photo(key: unknown, url: unknown): PollPhoto | null {
  if (typeof key === 'string' && key) return { kind: 'stored', key }
  const seed = typeof url === 'string' && /^\/api\/mock-images\/front\.svg\?seed=([a-f0-9]{12})$/.exec(url)?.[1]
  return seed ? { kind: 'demo', seed } : null
}
const DAY_MS = 24 * 3600000

export interface PollSql {
  rows(query: string, args: SqlValue[]): Promise<Row[]>
  change(query: string, args: SqlValue[]): Promise<number>
}

export class SharedPollStore {
  /** Ảnh và link chỉ đọc được khi chủ link không bị khoá; mở khoá thì link còn hạn dùng lại được. */
  private readonly linkedImages: string
  /** Tạo lần lượt theo từng người để các lượt song song không cùng lọt qua phép đếm. */
  private readonly queue = new UserQueue(MAX_WAITING_ACTIONS)

  constructor(private db: PollSql, accountsTable: 'profiles' | 'users' = 'profiles') {
    this.linkedImages = `FROM public_poll_links p
  JOIN saved_outfits a ON a.id=p.option_a AND a.user_id=p.owner
  JOIN saved_outfits b ON b.id=p.option_b AND b.user_id=p.owner
  JOIN ${accountsTable} u ON u.id=p.owner AND u.status<>'suspended'`
  }

  create(owner: string, a: string, b: string, hours: number, blind: boolean) {
    return this.queue.run(owner, () => this.insert(owner, a, b, hours, blind))
  }
  private async insert(owner: string, a: string, b: string, hours: number, blind: boolean) {
    const rows = await this.db.rows(
      'SELECT CAST(id AS TEXT) AS id,front_image_key AS key,front_image_url AS url FROM saved_outfits WHERE user_id=? AND CAST(id AS TEXT) IN (?,?)',
      [owner, a, b],
    )
    const first = rows.find(row => row.id === a)
    const second = rows.find(row => row.id === b)
    if (a === b || !first || !second || !photo(first.key, first.url) || !photo(second.key, second.url)) return null
    const now = Date.now()
    // Dọn link đã hết hạn lâu của chính người này (kèm phiếu, xoá theo cascade).
    await this.db.change('DELETE FROM public_poll_links WHERE owner=? AND expires<?', [owner, now - POLL_LINK_RETENTION_MS])
    const slug = randomUUID()
    const expires = now + hours * 3600000
    const count = await this.db.change(`INSERT INTO public_poll_links(slug,owner,option_a,option_b,expires,blind)
      SELECT ?,a.user_id,a.id,b.id,?,? FROM saved_outfits a JOIN saved_outfits b ON b.user_id=a.user_id
      WHERE a.user_id=? AND CAST(a.id AS TEXT)=? AND CAST(b.id AS TEXT)=? AND a.id<>b.id
        AND a.front_image_url=? AND b.front_image_url=?
        AND COALESCE(a.front_image_key,'')=? AND COALESCE(b.front_image_key,'')=?
        AND (SELECT COUNT(*) FROM public_poll_links WHERE owner=a.user_id AND expires>?) < ${MAX_LIVE_POLL_LINKS}
        AND (SELECT COUNT(*) FROM public_poll_links WHERE owner=a.user_id AND expires>?) < ${MAX_DAILY_POLL_LINKS}`,
      [slug,expires,Number(blind),owner,a,b,String(first.url),String(second.url),String(first.key ?? ''),String(second.key ?? ''),now,now - DAY_MS])
    if (count === 1) return {slug,expires}
    const recent = (await this.db.rows('SELECT expires FROM public_poll_links WHERE owner=? AND expires>?', [owner, now - DAY_MS])).map(row => Number(row.expires))
    if (recent.filter(value => value > now).length >= MAX_LIVE_POLL_LINKS) throw new AuthError(409, LIVE_POLL_LINK_LIMIT_MESSAGE)
    if (recent.length >= MAX_DAILY_POLL_LINKS) throw new AuthError(429, DAILY_POLL_LINK_LIMIT_MESSAGE)
    return null
  }
  async list(owner: string) {
    // Kết quả chỉ chủ bình chọn xem được (người khác không thấy khi đã kết thúc).
    return (await this.db.rows(`SELECT p.slug,p.expires,
      (SELECT COUNT(*) FROM public_poll_ballots WHERE slug=p.slug AND choice='A') AS a,
      (SELECT COUNT(*) FROM public_poll_ballots WHERE slug=p.slug AND choice='B') AS b
      `+this.linkedImages+' WHERE p.owner=? ORDER BY p.expires DESC LIMIT 100',[owner]))
      .map(row=>({slug: String(row.slug), expires:Number(row.expires), totals:{A:Number(row.a), B:Number(row.b)}}))
  }
  async revoke(owner: string, slug: string) {
    return (await this.db.change('DELETE FROM public_poll_links WHERE owner=? AND slug=?',[owner,slug])) === 1
  }
  async get(slug: string, voter: string) {
    const [r] = await this.db.rows(`SELECT p.expires,p.blind,
      (SELECT choice FROM public_poll_ballots WHERE slug=p.slug AND voter=?) AS mine,
      (SELECT reaction FROM public_poll_ballots WHERE slug=p.slug AND voter=?) AS my_reaction,
      (SELECT COUNT(*) FROM public_poll_ballots WHERE slug=p.slug AND choice='A') AS a,
      (SELECT COUNT(*) FROM public_poll_ballots WHERE slug=p.slug AND choice='B') AS b
      ` + this.linkedImages + ' WHERE p.slug=?', [voter,voter,slug])
    if (!r) return null
    const expired = Number(r.expires) <= Date.now()
    // Bình chọn đã kết thúc thì ẩn với người khác: không còn ảnh, phiếu hay kết quả; chủ xem kết quả trong danh sách của mình.
    if (expired) return {expires:Number(r.expires), expired, choice:null, reaction:null, reactions:{}, totals:null}
    const show = !Number(r.blind) || !!r.mine
    const counts = show ? await this.db.rows('SELECT reaction,COUNT(*) AS n FROM public_poll_ballots WHERE slug=? AND reaction IS NOT NULL GROUP BY reaction',[slug]) : []
    return {expires:Number(r.expires), expired, choice:r.mine ?? null, reaction:r.my_reaction ?? null,
      reactions: Object.fromEntries(counts.map(row => [String(row.reaction),Number(row.n)])), totals:show ? {A:Number(r.a), B:Number(r.b)} : null}
  }
  async hasVoted(slug: string, voter: string) {
    return (await this.db.rows('SELECT choice FROM public_poll_ballots WHERE slug=? AND voter=?', [slug, voter])).length > 0
  }
  /** false: link đã hết hạn, bị thu hồi hoặc đủ phiếu; người đã bỏ phiếu vẫn đổi lựa chọn được khi link đủ phiếu. */
  async vote(slug: string, voter: string, choice: 'A'|'B', reaction: keyof typeof reactions | '' = '') {
    return (await this.db.change(`INSERT INTO public_poll_ballots(slug,voter,choice,reaction)
      SELECT p.slug,?,?,NULLIF(?,'') ` + this.linkedImages + ` WHERE p.slug=? AND p.expires>?
        AND ((SELECT COUNT(*) FROM public_poll_ballots WHERE slug=p.slug) < ${MAX_BALLOTS_PER_LINK}
          OR EXISTS (SELECT 1 FROM public_poll_ballots WHERE slug=p.slug AND voter=?))
      ON CONFLICT(slug,voter) DO UPDATE SET choice=excluded.choice, reaction=excluded.reaction`,[voter,choice,reaction,slug,Date.now(),voter])) === 1
  }
  async image(slug: string, choice: 'A'|'B') {
    const [row] = await this.db.rows('SELECT a.front_image_key AS ka,a.front_image_url AS ua,b.front_image_key AS kb,b.front_image_url AS ub '+this.linkedImages+' WHERE p.slug=? AND p.expires>?',[slug,Date.now()])
    if (!row) return null
    return choice === 'A' ? photo(row.ka, row.ua) : photo(row.kb, row.ub)
  }
}

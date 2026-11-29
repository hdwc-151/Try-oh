import { randomUUID } from 'node:crypto'
import type { reactions } from './poll-reactions.js'

type SqlValue = string | number
type Row = Record<string, unknown>
type PollPhoto = { kind: 'stored'; key: string } | { kind: 'demo'; seed: string }

function photo(key: unknown, url: unknown): PollPhoto | null {
  if (typeof key === 'string' && key) return { kind: 'stored', key }
  const seed = typeof url === 'string' && /^\/api\/mock-images\/front\.svg\?seed=([a-f0-9]{12})$/.exec(url)?.[1]
  return seed ? { kind: 'demo', seed } : null
}
export interface PollSql {
  rows(query: string, args: SqlValue[]): Promise<Row[]>
  change(query: string, args: SqlValue[]): Promise<number>
}

const linkedImages = `FROM public_poll_links p
  JOIN saved_outfits a ON a.id=p.option_a AND a.user_id=p.owner
  JOIN saved_outfits b ON b.id=p.option_b AND b.user_id=p.owner`

export class SharedPollStore {
  constructor(private db: PollSql) {}

  async create(owner: string, a: string, b: string, hours: number, blind: boolean) {
    const rows = await this.db.rows(
      'SELECT CAST(id AS TEXT) AS id,front_image_key AS key,front_image_url AS url FROM saved_outfits WHERE user_id=? AND CAST(id AS TEXT) IN (?,?)',
      [owner, a, b],
    )
    const first = rows.find(row => row.id === a)
    const second = rows.find(row => row.id === b)
    if (a === b || !first || !second || !photo(first.key, first.url) || !photo(second.key, second.url)) return null
    const slug = randomUUID()
    const expires = Date.now() + hours * 3600000
    const count = await this.db.change(`INSERT INTO public_poll_links(slug,owner,option_a,option_b,expires,blind)
      SELECT ?,a.user_id,a.id,b.id,?,? FROM saved_outfits a JOIN saved_outfits b ON b.user_id=a.user_id
      WHERE a.user_id=? AND CAST(a.id AS TEXT)=? AND CAST(b.id AS TEXT)=? AND a.id<>b.id
        AND a.front_image_url=? AND b.front_image_url=?
        AND COALESCE(a.front_image_key,'')=? AND COALESCE(b.front_image_key,'')=?`,
      [slug,expires,Number(blind),owner,a,b,String(first.url),String(second.url),String(first.key ?? ''),String(second.key ?? '')])
    return count === 1 ? {slug,expires} : null
  }
  async list(owner: string) {
    return (await this.db.rows('SELECT p.slug,p.expires '+linkedImages+' WHERE p.owner=? ORDER BY p.expires DESC',[owner]))
      .map(row=>({slug: String(row.slug), expires:Number(row.expires)}))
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
      ` + linkedImages + ' WHERE p.slug=?', [voter,voter,slug])
    if (!r) return null
    const expired = Number(r.expires) <= Date.now()
    const show = !Number(r.blind) || !!r.mine || expired
    const counts = show ? await this.db.rows('SELECT reaction,COUNT(*) AS n FROM public_poll_ballots WHERE slug=? AND reaction IS NOT NULL GROUP BY reaction',[slug]) : []
    return {expires:Number(r.expires), expired, choice:r.mine ?? null, reaction:r.my_reaction ?? null,
      reactions: Object.fromEntries(counts.map(row => [String(row.reaction),Number(row.n)])), totals:show ? {A:Number(r.a), B:Number(r.b)} : null}
  }
  async vote(slug: string, voter: string, choice: 'A'|'B', reaction: keyof typeof reactions | '' = '') {
    return (await this.db.change(`INSERT INTO public_poll_ballots(slug,voter,choice,reaction)
      SELECT p.slug,?,?,NULLIF(?,'') ` + linkedImages + ` WHERE p.slug=? AND p.expires>?
      ON CONFLICT(slug,voter) DO UPDATE SET choice=excluded.choice, reaction=excluded.reaction`,[voter,choice,reaction,slug,Date.now()])) === 1
  }
  async image(slug: string, choice: 'A'|'B') {
    const [row] = await this.db.rows('SELECT a.front_image_key AS ka,a.front_image_url AS ua,b.front_image_key AS kb,b.front_image_url AS ub '+linkedImages+' WHERE p.slug=? AND p.expires>?',[slug,Date.now()])
    if (!row) return null
    return choice === 'A' ? photo(row.ka, row.ua) : photo(row.kb, row.ub)
  }
}

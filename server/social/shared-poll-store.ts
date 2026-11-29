import { randomUUID } from 'node:crypto'

type SqlValue = string | number
type Row = Record<string, unknown>
import type { reactions } from './poll-reactions.js'
export interface PollSql {
  rows(query: string, args: SqlValue[]): Promise<Row[]>
  change(query: string, args: SqlValue[]): Promise<number>
}

const linkedImages = `FROM public_poll_links p
  JOIN saved_outfits a ON a.id=p.option_a AND a.user_id=p.owner AND a.front_image_key IS NOT NULL
  JOIN saved_outfits b ON b.id=p.option_b AND b.user_id=p.owner AND b.front_image_key IS NOT NULL`

export class SharedPollStore {
  constructor(private db: PollSql) {}

  async create(owner: string, a: string, b: string, hours: number, blind: boolean) {
    const slug = randomUUID()
    const expires = Date.now() + hours * 3600000
    const count = await this.db.change(`INSERT INTO public_poll_links(slug,owner,option_a,option_b,expires,blind)
      SELECT ?,a.user_id,a.id,b.id,?,? FROM saved_outfits a JOIN saved_outfits b ON b.user_id=a.user_id
      WHERE a.user_id=? AND CAST(a.id AS TEXT)=? AND CAST(b.id AS TEXT)=? AND a.id<>b.id AND a.front_image_key IS NOT NULL AND b.front_image_key IS NOT NULL`,
      [slug,expires,Number(blind),owner,a,b])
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
    const [r] = await this.db.rows('SELECT a.front_image_key AS a,b.front_image_key AS b '+linkedImages+' WHERE p.slug=? AND p.expires>?',[slug,Date.now()])
    return r ? String(choice==='A' ? r.a : r.b) : null
  }
}

// @vitest-environment node
// Mirrors social-store.test.ts against the normalized PostgreSQL implementation.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { PostgresUserDataRepository } from '../user-data/postgres-user-data-repository.js'
import { DAILY_POLL_LIMIT_MESSAGE, GROUP_LIMIT_MESSAGE, GROUP_MEMBER_LIMIT_MESSAGE, MAX_DAILY_POLLS_PER_OWNER, MAX_GROUP_MEMBERS, MAX_GROUPS_PER_OWNER, MAX_OPEN_POLLS_PER_OWNER, OPEN_POLL_LIMIT_MESSAGE } from './limits.js'
import { PostgresSocialStore } from './postgres-social-store.js'

const names = ['alice', 'bob', 'carol', 'outsider', 'creator', 'viet', 'boss'] as const
type Name = typeof names[number]
const uid = (index: number) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`
const U = Object.fromEntries(names.map((name, index) => [name, uid(index)])) as Record<Name, string>
const OUTFIT = { one: 'aaaaaaaa-0000-4000-8000-000000000001', two: 'aaaaaaaa-0000-4000-8000-000000000002' }
const KOC_POST = (n: number) => `dddddddd-0000-4000-8000-${String(n).padStart(12, '0')}`

describe('PostgresSocialStore', () => {
  let test: TestDatabase
  let social: PostgresSocialStore

  beforeEach(async () => {
    test = await createTestDatabase()
    for (const name of names.filter(item => item !== 'viet')) await test.createUser(U[name], `${name}@test.local`, name)
    await test.db.query("update profiles set role='koc' where id=$1", [U.creator])
    await test.db.query("update profiles set role='admin' where id=$1", [U.boss])
    social = new PostgresSocialStore(test.pool)
    await social.snapshot(U.alice)
    for (const [key, id] of Object.entries(OUTFIT)) {
      await test.db.query('insert into saved_outfits(id,user_id,front_image_url,front_image_key) values($1,$2,$3,$4)', [id, U.alice, `/uploads/${key}.png`, `${key}.png`])
    }
  })
  afterEach(async () => { vi.useRealTimers(); await social.close(); await test.close() })

  const connect = async (a: Name, b: Name) => {
    const code = (await social.snapshot(U[b])).me.inviteCode
    await social.act(U[a], 'request', { targetId: U[b], inviteCode: code })
    const request = (await social.snapshot(U[b])).incoming.find(row => row.from.id === U[a])!
    await social.act(U[b], 'request-response', { id: request.id, decision: 'accept' })
  }
  const poll = async () => {
    await connect('alice', 'bob'); await connect('alice', 'carol')
    return (await social.act(U.alice, 'poll-create', { outfitIds: [OUTFIT.one, OUTFIT.two], recipientIds: [U.bob, U.carol], hours: 1, title: 'Chọn giúp mình' })).polls[0]!
  }

    it('applies directional history to feeds, profiles and media of a new friend',async()=>{
    const alice=U.alice,bob=U.bob
    const now=Date.now(), day=86400000
    const clock=vi.spyOn(Date,'now')
    try {
      const post=(user:string,key:string)=>social.act(user,'post-create',{visibility:'friends',caption:key,imageUrls:['/uploads/'+key]})
      clock.mockReturnValue(now-16*day)
      await post(alice,'old.png')
      clock.mockReturnValue(now-15*day)
      await post(alice,'edge.png');await post(bob,'other.png')
      clock.mockReturnValue(now)
      const code=(await social.snapshot(bob)).me.inviteCode
      await social.act(alice,'request',{targetId:bob,inviteCode:code,sharePast15d:true})
      const req=(await social.snapshot(bob)).incoming[0]!
      await social.act(bob,'request-response',{id:req.id,decision:'accept'})
      expect((await social.snapshot(bob)).posts.map(p=>p.caption)).toContain('edge.png')
      expect((await social.profile(bob,alice)).posts.map(p=>p.caption)).not.toContain('old.png')
      expect(await social.canReadImage(bob,'old.png')).toBe(false)
      expect(await social.canReadImage(bob,'edge.png')).toBe(true)
      expect(await social.canReadImage(alice,'other.png')).toBe(false)
      await social.act(bob,'unfriend',{targetId:alice})
      expect(await social.canReadImage(bob,'edge.png')).toBe(false)
    } finally {clock.mockRestore()}
  })
it('requires invite codes for unknown ages and protects private profile data', async () => {
    expect((await social.snapshot(U.alice)).me.defaultVisibility).toBe('private')
    await expect(social.act(U.bob, 'request', { targetId: U.alice })).rejects.toThrow()
    await connect('alice', 'bob')
    const person = (await social.profile(U.bob, U.alice)).person
    expect(person).not.toHaveProperty('birthDate'); expect(person).not.toHaveProperty('inviteCode')
    expect((await social.profile(U.bob, U.alice)).outfits).toHaveLength(0)
    expect((await social.profile(U.outsider, U.alice)).locked).toBe(true)
  })

  it('applies a new default visibility only to outfits saved afterwards', async () => {
    await connect('alice', 'bob')
    const settings = (defaultVisibility: 'private' | 'friends') => social.act(U.alice, 'settings', { username: 'alice_style', invitePolicy: 'known', defaultVisibility })
    const shared = async () => (await social.profile(U.bob, U.alice)).outfits.map(outfit => outfit.id)
    await social.act(U.alice, 'outfit-policy', { outfitId: OUTFIT.two, visibility: 'friends', groupIds: [] })
    const changed = await settings('friends')
    expect(changed.policies.find(policy => policy.outfitId === OUTFIT.one)?.visibility).toBe('private')
    expect(await shared()).toEqual([OUTFIT.two])
    expect(await social.canReadImage(U.bob, 'one.png')).toBe(false)
    const later = 'aaaaaaaa-0000-4000-8000-000000000003'
    await test.db.query("insert into saved_outfits(id,user_id,front_image_url,front_image_key) values($1,$2,'/uploads/three.png','three.png')", [later, U.alice])
    expect((await shared()).sort()).toEqual([OUTFIT.two, later].sort())
    await settings('private')
    expect((await shared()).sort()).toEqual([OUTFIT.two, later].sort())
  })

  it('keeps friends and group posts of admins and promoted KOCs away from strangers', async () => {
    await connect('alice', 'bob')
    await social.act(U.boss, 'post-create', { imageUrls: ['/uploads/boss.webp'], caption: 'Của admin', visibility: 'friends', groupIds: [] })
    await social.act(U.alice, 'post-create', { imageUrls: ['/uploads/before.webp'], caption: 'Trước khi thành KOC', visibility: 'friends', groupIds: [] })
    await test.db.query("update profiles set role='koc' where id=$1", [U.alice])
    expect((await social.profile(U.outsider, U.boss)).posts).toEqual([])
    expect((await social.profile(U.outsider, U.alice)).posts).toEqual([])
    expect(await social.canReadImage(U.outsider, 'boss.webp')).toBe(false)
    expect(await social.canReadImage(U.outsider, 'before.webp')).toBe(false)
    expect(await social.canReadImage(U.bob, 'before.webp')).toBe(true)
  })

  it('shows group posts only from after both people joined, and starts over on a re-join', async () => {
    await connect('alice', 'carol'); await connect('bob', 'carol'); await connect('carol', 'outsider')
    const start = Date.now()
    const clock = vi.spyOn(Date, 'now')
    try {
      clock.mockReturnValue(start)
      const group = (await social.act(U.carol, 'group-save', { name: 'Nhóm', memberIds: [U.alice, U.bob] })).groups[0]!
      expect(group).not.toHaveProperty('joinedAt')
      const post = (key: string) => social.act(U.alice, 'post-create', { imageUrls: [`/uploads/${key}`], caption: key, visibility: 'groups', groupIds: [group.id] })
      const captions = async (viewer: Name) => (await social.snapshot(U[viewer])).posts.map(item => item.caption).sort()
      const save = (memberIds: string[]) => social.act(U.carol, 'group-save', { id: group.id, name: 'Nhóm', memberIds })
      await post('first.webp')
      expect(await captions('bob')).toEqual(['first.webp'])

      clock.mockReturnValue(start + 1000)
      await save([U.alice, U.bob, U.outsider])
      expect(await captions('bob')).toEqual(['first.webp'])
      expect(await captions('outsider')).toEqual([])
      expect(await social.canReadImage(U.outsider, 'first.webp')).toBe(false)
      await post('second.webp')
      expect(await captions('outsider')).toEqual(['second.webp'])

      await social.act(U.alice, 'group-leave', { id: group.id })
      expect(await captions('bob')).toEqual([])
      clock.mockReturnValue(start + 2000)
      await save([U.alice, U.bob, U.outsider])
      expect(await captions('bob')).toEqual([])
      await post('third.webp')
      expect(await captions('bob')).toEqual(['third.webp'])
      // Thành viên có từ trước migration (mốc 1970) vẫn thấy mọi bài của nhóm.
      await test.db.query("update friend_group_members set joined_at = timestamptz '1970-01-01 00:00:00+00' where group_id = $1", [group.id])
      expect(await captions('bob')).toEqual(['first.webp', 'second.webp', 'third.webp'])
    } finally { clock.mockRestore() }
  })

  it('stops a group poll for someone who is no longer in the group', async () => {
    await connect('alice', 'bob'); await connect('alice', 'carol')
    const group = (await social.act(U.alice, 'group-save', { name: 'Nhóm', memberIds: [U.bob, U.carol] })).groups[0]!
    const created = (await social.act(U.alice, 'image-poll-create', { imageUrls: ['/uploads/a.webp', '/uploads/b.webp'], title: 'Nhóm chọn', hours: 1, visibility: 'groups', groupIds: [group.id] })).polls[0]!
    expect(await social.canReadImage(U.bob, 'a.webp')).toBe(true)
    await social.act(U.alice, 'group-save', { id: group.id, name: 'Nhóm', memberIds: [U.carol] })
    expect((await social.snapshot(U.bob)).polls).toEqual([])
    expect(await social.canReadImage(U.bob, 'a.webp')).toBe(false)
    await expect(social.act(U.bob, 'vote', { id: created.id, outfitId: created.outfits[0]!.id })).rejects.toThrow()
    expect((await social.snapshot(U.carol)).polls.map(item => item.id)).toEqual([created.id])
  })

  it('hides everything of a suspended account from others and brings it back when unlocked', async () => {
    await connect('alice', 'bob')
    await social.act(U.alice, 'settings', { username: 'alice_style', avatar: '/uploads/avatar.webp', invitePolicy: 'known', profileVisibility: 'friends' })
    await social.act(U.alice, 'post-create', { imageUrls: ['/uploads/post.webp'], caption: 'Bài', visibility: 'friends', groupIds: [] })
    await social.act(U.alice, 'image-poll-create', { imageUrls: ['/uploads/a.webp', '/uploads/b.webp'], title: 'Ảnh', hours: 1, visibility: 'friends' })
    await social.act(U.alice, 'outfit-policy', { outfitId: OUTFIT.one, visibility: 'friends', groupIds: [] })
    await social.publishCreatorPost({ id: KOC_POST(40), ownerId: U.alice, caption: 'Công khai', imageUrls: ['/uploads/public.webp'], createdAt: Date.now() })
    const links = new PostgresUserDataRepository(test.pool).publicPolls
    const { slug } = (await links.create(U.alice, OUTFIT.one, OUTFIT.two, 1, false))!
    const keys = ['avatar.webp', 'post.webp', 'a.webp', 'one.png', 'public.webp']
    const readable = async () => Promise.all(keys.map(key => social.canReadImage(U.bob, key)))
    expect(await readable()).toEqual(keys.map(() => true))

    await test.db.query("update profiles set status='suspended' where id=$1", [U.alice])
    expect(await readable()).toEqual(keys.map(() => false))
    const snapshot = await social.snapshot(U.bob)
    expect(snapshot.posts).toEqual([]); expect(snapshot.polls).toEqual([])
    expect(snapshot.friends[0]?.avatar).toBe('')
    expect(await social.profile(U.bob, U.alice)).toMatchObject({ posts: [], polls: [], outfits: [] })
    expect((await social.publicPeople([U.alice]))[U.alice]?.avatar).toBe('')
    expect(await social.visibleCreatorPostIds([KOC_POST(40)])).toEqual([])
    expect(await links.get(slug, 'guest')).toBeNull()
    expect(await links.image(slug, 'A')).toBeNull()
    expect(await links.vote(slug, 'guest', 'A')).toBe(false)

    await test.db.query("update profiles set status='active' where id=$1", [U.alice])
    expect(await readable()).toEqual(keys.map(() => true))
    expect((await social.snapshot(U.bob)).polls).toHaveLength(1)
    expect(await links.image(slug, 'A')).not.toBeNull()
  })

  it('takes down the reported poll or avatar together with posts and public links', async () => {
    const p = await poll()
    await social.act(U.alice, 'settings', { username: 'alice_style', avatar: '/uploads/avatar.webp', invitePolicy: 'known' })
    await social.act(U.alice, 'post-create', { imageUrls: ['/uploads/post.webp'], caption: 'Bài', visibility: 'friends', groupIds: [] })
    const links = new PostgresUserDataRepository(test.pool).publicPolls
    await links.create(U.alice, OUTFIT.one, OUTFIT.two, 1, false)
    await social.act(U.bob, 'report', { targetId: U.alice, reason: `[Bình chọn ${p.id}] Không phù hợp` })
    await social.act(U.carol, 'report', { targetId: U.alice, reason: '[Trang cá nhân] Ảnh đại diện không phù hợp' })
    const reports = await social.moderationReports()
    const pollReport = reports.find(report => report.from === U.bob)!
    const profileReport = reports.find(report => report.from === U.carol)!

    expect(await social.takeDownReported(pollReport.id)).toEqual({ postsHidden: 1, pollEnded: true, avatarCleared: false, linksRevoked: 1 })
    expect((await social.snapshot(U.carol)).polls).toEqual([])
    expect((await social.snapshot(U.carol)).posts).toEqual([])
    expect(await links.list(U.alice)).toEqual([])
    expect(await social.avatarOf(U.alice)).toBe('/uploads/avatar.webp')

    expect(await social.takeDownReported(profileReport.id)).toEqual({ postsHidden: 0, pollEnded: false, avatarCleared: true, linksRevoked: 0 })
    expect(await social.avatarOf(U.alice)).toBe('')
    expect((await test.db.query("select 1 from storage_cleanup_queue where image_key = 'avatar.webp'")).rows).toHaveLength(1)
    await social.resolveModerationReport(pollReport.id)
    expect(await social.takeDownReported(pollReport.id)).toBeNull()
  })

  it('revokes public poll links when one of their outfits becomes private', async () => {
    const links = new PostgresUserDataRepository(test.pool).publicPolls
    const { slug } = (await links.create(U.alice, OUTFIT.one, OUTFIT.two, 24, true))!
    await social.act(U.alice, 'outfit-policy', { outfitId: OUTFIT.two, visibility: 'friends', groupIds: [] })
    expect(await links.image(slug, 'A')).not.toBeNull()
    await social.act(U.alice, 'outfit-policy', { outfitId: OUTFIT.two, visibility: 'private', groupIds: [] })
    expect(await links.image(slug, 'A')).toBeNull()
    expect(await links.list(U.alice)).toEqual([])
  })

  it('removes public poll links a week after they expire, for every owner', async () => {
    const links = new PostgresUserDataRepository(test.pool).publicPolls
    const old = (await links.create(U.alice, OUTFIT.one, OUTFIT.two, 1, true))!
    const recent = (await links.create(U.alice, OUTFIT.one, OUTFIT.two, 1, true))!
    await test.db.query('update public_poll_links set expires=$2 where slug=$1', [old.slug, Date.now() - 8 * 86400000])
    await test.db.query('update public_poll_links set expires=$2 where slug=$1', [recent.slug, Date.now() - 6 * 86400000])
    await social.runMaintenance(true)
    expect((await links.list(U.alice)).map(link => link.slug)).toEqual([recent.slug])
  })

  it('caps groups per owner, members per group and open polls', async () => {
    await connect('alice', 'bob')
    await test.db.query("insert into friend_groups(id, owner_id, name) select gen_random_uuid(), $1, 'Nhóm' from generate_series(1, $2::int)", [U.alice, MAX_GROUPS_PER_OWNER])
    await test.db.query('insert into friend_group_members(group_id, user_id) select id, owner_id from friend_groups where owner_id = $1', [U.alice])
    await expect(social.act(U.alice, 'group-save', { name: 'Thừa', memberIds: [] })).rejects.toMatchObject({ statusCode: 400, publicMessage: GROUP_LIMIT_MESSAGE })
    const own = (await social.snapshot(U.alice)).groups[0]!
    expect((await social.act(U.alice, 'group-save', { id: own.id, name: 'Đổi tên', memberIds: [U.bob] })).groups).toHaveLength(MAX_GROUPS_PER_OWNER)
    const tooMany = Array.from({ length: MAX_GROUP_MEMBERS }, (_, index) => uid(100 + index))
    await expect(social.act(U.alice, 'group-save', { id: own.id, name: 'Đông', memberIds: tooMany })).rejects.toMatchObject({ publicMessage: GROUP_MEMBER_LIMIT_MESSAGE })

    await test.db.query("insert into social_polls(id, owner_id, title, visibility, created_at, expires_at) select gen_random_uuid(), $1, 'Cũ', 'friends', now(), now() + interval '1 hour' from generate_series(1, $2::int)", [U.alice, MAX_OPEN_POLLS_PER_OWNER])
    const create = () => social.act(U.alice, 'poll-create', { outfitIds: [OUTFIT.one, OUTFIT.two], audience: 'friends', hours: 1 })
    await expect(create()).rejects.toMatchObject({ publicMessage: OPEN_POLL_LIMIT_MESSAGE })
    await test.db.query("update social_polls set closed = true where title = 'Cũ'")
    const clientId = '00000000-0000-4000-8000-0000000000d9'
    const once = () => social.act(U.alice, 'poll-create', { clientId, outfitIds: [OUTFIT.one, OUTFIT.two], audience: 'friends', hours: 1 })
    await expect(once()).resolves.toBeTruthy()

    await test.db.query("insert into social_polls(id, owner_id, title, visibility, created_at, expires_at, closed) select gen_random_uuid(), $1, 'Đã đóng', 'friends', now() - interval '2 hours', now() - interval '1 hour', true from generate_series(1, $2::int)", [U.alice, MAX_DAILY_POLLS_PER_OWNER])
    await expect(create()).rejects.toMatchObject({ statusCode: 429, publicMessage: DAILY_POLL_LIMIT_MESSAGE })
    await expect(once()).resolves.toBeTruthy()
    await test.db.query("update social_polls set created_at = now() - interval '25 hours' where title in ('Cũ', 'Đã đóng')")
    await expect(create()).resolves.toBeTruthy()
  })

  it('rejects an unknown action before taking a database connection', async () => {
    const connection = vi.spyOn(test.pool, 'connect')
    await expect(social.act(U.alice, 'anything', {})).rejects.toMatchObject({ statusCode: 400, publicMessage: 'Thao tác không hợp lệ.' })
    expect(connection).not.toHaveBeenCalled()
  })

  it('only recipients vote; vote changes replace rather than accumulate', async () => {
    const p = await poll()
    expect((await social.snapshot(U.outsider)).polls).toHaveLength(0)
    await expect(social.act(U.outsider, 'vote', { id: p.id, outfitId: OUTFIT.one })).rejects.toThrow()
    await social.act(U.bob, 'vote', { id: p.id, outfitId: OUTFIT.one })
    expect((await social.snapshot(U.carol)).polls[0]!.votes).toHaveLength(0)
    await social.act(U.bob, 'vote', { id: p.id, outfitId: OUTFIT.two })
    await social.act(U.carol, 'vote', { id: p.id, outfitId: OUTFIT.one })
    expect((await social.snapshot(U.bob)).polls[0]!.votes).toHaveLength(2)
    expect((await social.snapshot(U.alice)).polls[0]!.votes.find(v => v.user.id === U.bob)?.outfitId).toBe(OUTFIT.two)
  })

  it('revokes poll and media access on unfriend, even after reconnect', async () => {
    const p = await poll()
    expect(await social.canReadImage(U.bob, 'one.png')).toBe(true)
    expect(await social.canReadImage(U.outsider, 'one.png')).toBe(false)
    await social.act(U.alice, 'unfriend', { targetId: U.bob })
    expect((await social.snapshot(U.bob)).polls).toHaveLength(0)
    expect(await social.canReadImage(U.bob, 'one.png')).toBe(false)
    await connect('alice', 'bob')
    await expect(social.act(U.bob, 'vote', { id: p.id, outfitId: OUTFIT.one })).rejects.toThrow()
  })

  it('notifications() trả đúng danh sách như snapshot, kể cả kết quả bình chọn vừa hết hạn', async () => {
    const p = await poll()
    for (const name of ['alice', 'bob', 'carol'] as const) expect(await social.notifications(U[name])).toEqual((await social.snapshot(U[name])).notifications)
    await test.db.query("update social_polls set expires_at = now() - interval '1 second' where id = $1", [p.id])
    const fresh = await social.notifications(U.alice)
    expect(fresh.some(item => item.kind === 'result')).toBe(true)
    expect(fresh).toEqual((await social.snapshot(U.alice)).notifications)
    // Bình chọn đã kết thúc thì ẩn với người nhận, kể cả thông báo cũ của nó.
    expect(await social.notifications(U.bob)).toEqual([])
    expect((await social.snapshot(U.bob)).polls).toEqual([])
    await social.act(U.alice, 'block', { targetId: U.bob })
    expect(await social.notifications(U.bob)).toEqual([])
  })

  it('blocks requests and removes notifications without notifying blocked user', async () => {
    await poll(); await social.act(U.alice, 'block', { targetId: U.bob })
    expect((await social.snapshot(U.bob)).notifications).toHaveLength(0)
    expect(await social.search(U.bob, `user_${U.alice.replace(/-/g, '')}`)).toHaveLength(0)
    const code = (await social.snapshot(U.alice)).me.inviteCode
    await expect(social.act(U.bob, 'request', { targetId: U.alice, inviteCode: code })).rejects.toThrow()
  })

  it('searches by display name or username and ranks exact usernames first', async () => {
    await test.createUser(U.viet, 'viet@test.local', 'Nguyễn Nam')
    await social.act(U.alice, 'settings', { username: 'alice_style', invitePolicy: 'known' })
    await social.act(U.carol, 'settings', { username: 'alice_style_daily', invitePolicy: 'known' })
    // Chỉ tìm trong bạn bè: người lạ không hiện.
    expect(await social.search(U.bob, '@ALICE_STYLE')).toEqual([])
    await connect('bob', 'alice'); await connect('bob', 'carol'); await connect('bob', 'viet'); await connect('alice', 'carol')
    expect((await social.search(U.bob, '@ALICE_STYLE')).map(person => person.id)).toEqual([U.alice, U.carol])
    expect((await social.search(U.bob, 'ice')).map(person => person.id)).toContain(U.alice)
    expect((await social.search(U.bob, 'nguyen nam')).map(person => person.id)).toContain(U.viet)
    expect(await social.search(U.alice, 'alice')).not.toContainEqual(expect.objectContaining({ id: U.alice }))
    expect(await social.search(U.bob, 'a')).toEqual([])
    await expect(social.act(U.bob, 'settings', { username: 'alice_style', invitePolicy: 'known' })).rejects.toMatchObject({ statusCode: 409 })
  })

  it('group membership gates media; leaving revokes access', async () => {
    await connect('alice', 'bob'); await connect('alice', 'carol')
    const group = (await social.act(U.alice, 'group-save', { name: 'Close', memberIds: [U.bob] })).groups[0]!
    await social.act(U.alice, 'outfit-policy', { outfitId: OUTFIT.one, visibility: 'groups', groupIds: [group.id] })
    expect(await social.canReadImage(U.bob, 'one.png')).toBe(true)
    expect(await social.canReadImage(U.carol, 'one.png')).toBe(false)
    await expect(social.act(U.bob, 'group-save', { id: group.id, name: 'Steal', memberIds: [] })).rejects.toThrow()
    await social.act(U.bob, 'group-leave', { id: group.id })
    expect(await social.canReadImage(U.bob, 'one.png')).toBe(false)
  })

  it('expiration prevents votes and emits results once; owner saves winning outfit', async () => {
    const p = await poll(); await social.act(U.bob, 'vote', { id: p.id, outfitId: OUTFIT.two })
    await expect(social.act(U.alice, 'poll-winner', { id: p.id, outfitId: OUTFIT.two })).rejects.toThrow()
    await test.db.query("update social_polls set expires_at = now() - interval '1 second' where id = $1", [p.id])
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(p.expiresAt + 1)
    await expect(social.act(U.bob, 'vote', { id: p.id, outfitId: OUTFIT.one })).rejects.toThrow()
    const count = (await social.snapshot(U.bob)).notifications.length
    expect((await social.snapshot(U.bob)).notifications).toHaveLength(count)
    await social.runMaintenance()
    expect((await social.snapshot(U.bob)).notifications).toHaveLength(count)
    await expect(social.act(U.alice, 'poll-winner', { id: p.id, outfitId: OUTFIT.one })).rejects.toThrow()
    expect((await social.act(U.alice, 'poll-winner', { id: p.id, outfitId: OUTFIT.two })).policies.find(o => o.outfitId === OUTFIT.two)?.official).toBe(true)
  })

  it('private reset and deletion revoke prior poll media access', async () => {
    await poll()
    await social.act(U.alice, 'outfit-policy', { outfitId: OUTFIT.one, visibility: 'private' })
    expect((await social.snapshot(U.bob)).polls).toHaveLength(0)
    expect(await social.canReadImage(U.bob, 'one.png')).toBe(false)
  })

  it('rejects more than 3 outfits, invalid audience and changes to others polls', async () => {
    const p = await poll()
    await expect(social.act(U.alice, 'poll-create', { outfitIds: [OUTFIT.one, OUTFIT.two, 'three', 'four'], recipientIds: [U.bob], hours: 24 })).rejects.toThrow()
    await expect(social.act(U.alice, 'poll-create', { outfitIds: [OUTFIT.one], recipientIds: [U.outsider], hours: 24 })).rejects.toThrow()
    await expect(social.act(U.bob, 'poll-delete', { id: p.id })).rejects.toThrow()
  })

  it('stores reports and limits minor invitation settings', async () => {
    const result = await social.act(U.alice, 'settings', { username: 'alice_1', birthDate: '2015-01-01', invitePolicy: 'everyone' })
    expect(result.me.invitePolicy).toBe('known')
    await expect(social.act(U.bob, 'report', { targetId: U.alice, reason: 'Unsafe content' })).resolves.toBeTruthy()
    expect((await social.moderationReports()).map(report => report.reason)).toEqual(['Unsafe content'])
    const code = result.me.inviteCode; await social.act(U.alice, 'rotate-invite', {})
    await expect(social.resolveInvite(U.bob, code)).rejects.toThrow()
  })

  it('accepts only stored image URLs for avatars and grants authenticated image access', async () => {
    await expect(social.act(U.alice, 'settings', { username: 'alice_style', avatar: '🌿', invitePolicy: 'known' })).rejects.toThrow()
    await social.act(U.alice, 'settings', { username: 'alice_style', avatar: '/uploads/avatar.webp', invitePolicy: 'known' })
    expect(await social.canReadImage(U.bob, 'avatar.webp')).toBe(true)
  })

  it('applies post privacy to both the feed and protected image route', async () => {
    await connect('alice', 'bob')
    await social.act(U.alice, 'post-create', { imageUrls: ['/uploads/private.webp'], caption: 'Riêng tư', visibility: 'private', groupIds: [] })
    expect((await social.snapshot(U.bob)).posts).toHaveLength(0)
    expect(await social.canReadImage(U.bob, 'private.webp')).toBe(false)
    await social.act(U.alice, 'post-create', { imageUrls: ['/uploads/friends.webp'], caption: 'Bạn bè', visibility: 'friends', groupIds: [] })
    expect((await social.snapshot(U.bob)).posts.map(post => post.caption)).toContain('Bạn bè')
    expect(await social.canReadImage(U.bob, 'friends.webp')).toBe(true)
    expect((await social.snapshot(U.outsider)).posts).toHaveLength(0)
  })

  it('báo cáo bài hoặc bình chọn thì ẩn nó với chính người báo cáo, người khác vẫn thấy', async () => {
    const p = await poll()
    await social.act(U.alice, 'post-create', { imageUrls: ['/uploads/report.webp'], caption: 'Báo cáo thử', visibility: 'friends', groupIds: [] })
    const post = (await social.snapshot(U.bob)).posts[0]!
    expect((await social.act(U.bob, 'report', { targetId: U.alice, reason: 'Spam quảng cáo', postId: post.id })).posts).toHaveLength(0)
    const after = await social.act(U.bob, 'report', { targetId: U.alice, reason: 'Spam quảng cáo', pollId: p.id })
    expect(after.polls).toHaveLength(0)
    expect(after.notifications.some(item => item.targetId === p.id)).toBe(false)
    expect((await social.snapshot(U.carol)).posts).toHaveLength(1)
    expect((await social.snapshot(U.carol)).polls).toHaveLength(1)
    expect((await social.snapshot(U.alice)).polls).toHaveLength(1)
    // Không ẩn được bài của chính mình qua báo cáo.
    await social.act(U.alice, 'report', { targetId: U.alice, reason: 'Spam thử', postId: post.id }).catch(() => null)
    expect((await social.snapshot(U.alice)).posts).toHaveLength(1)
  })

  it('xoá thông báo: từng cái hoặc tất cả, chỉ của chính mình', async () => {
    const p = await poll()
    const bobNotice = (await social.snapshot(U.bob)).notifications.find(item => item.targetId === p.id)!
    await expect(social.act(U.carol, 'notification-delete', { id: bobNotice.id })).resolves.toBeTruthy()
    expect((await social.snapshot(U.bob)).notifications.map(item => item.id)).toContain(bobNotice.id)
    expect((await social.act(U.bob, 'notification-delete', { id: bobNotice.id })).notifications.map(item => item.id)).not.toContain(bobNotice.id)
    expect((await social.snapshot(U.carol)).notifications.length).toBeGreaterThan(0)
    expect((await social.act(U.carol, 'notification-delete', {})).notifications).toEqual([])
    await expect(social.act(U.bob, 'notification-delete', { id: 'not-a-uuid' })).rejects.toThrow()
  })

  it('đánh dấu đã đọc và xoá thông báo không dựng snapshot, chỉ của chính mình', async () => {
    const p = await poll()
    const notice = (await social.notifications(U.bob)).find(item => item.targetId === p.id)!
    await social.updateNotifications(U.carol, 'read', notice.id)
    await social.updateNotifications(U.carol, 'delete', notice.id)
    expect((await social.notifications(U.bob)).find(item => item.id === notice.id)?.read).toBe(false)
    await social.updateNotifications(U.bob, 'read')
    expect((await social.notifications(U.bob)).find(item => item.id === notice.id)?.read).toBe(true)
    await social.updateNotifications(U.bob, 'delete', notice.id)
    expect((await social.notifications(U.bob)).map(item => item.id)).not.toContain(notice.id)
    await expect(social.updateNotifications(U.bob, 'delete', 'not-a-uuid')).rejects.toThrow()
  })

  it('bình chọn kết thúc sớm thì chỉ chủ còn thấy', async () => {
    const p = await poll()
    await social.act(U.alice, 'poll-close', { id: p.id })
    expect((await social.snapshot(U.bob)).polls).toEqual([])
    expect((await social.snapshot(U.alice)).polls.map(item => item.id)).toEqual([p.id])
  })

  it('ẩn bài chỉ khỏi bảng tin người ẩn và hoàn tác được', async () => {
    await connect('alice', 'bob')
    await social.act(U.alice, 'post-create', { imageUrls: ['/uploads/hide.webp'], caption: 'Ẩn thử', visibility: 'friends', groupIds: [] })
    const post = (await social.snapshot(U.bob)).posts[0]!
    expect((await social.act(U.bob, 'post-hide', { id: post.id })).posts).toHaveLength(0)
    expect((await social.snapshot(U.alice)).posts).toHaveLength(1)
    await expect(social.act(U.alice, 'post-hide', { id: post.id })).rejects.toThrow()
    expect((await social.act(U.bob, 'post-unhide', { id: post.id })).posts).toHaveLength(1)
  })

  it('shows creator posts only after following', async () => {
    await social.publishCreatorPost({ id: KOC_POST(1), ownerId: U.creator, caption: 'Look mới', imageUrls: ['/uploads/creator.webp'], createdAt: Date.now() })
    expect((await social.snapshot(U.alice)).creatorFeed).toHaveLength(0)
    const followed = await social.act(U.alice, 'follow', { targetId: U.creator })
    expect(followed.creatorFeed[0]?.caption).toBe('Look mới')
    expect(followed.creators.find(item => item.person.id === U.creator)).not.toHaveProperty('followerCount')
    expect(await social.canReadImage(U.alice, 'creator.webp')).toBe(true)
    await social.act(U.carol, 'block', { targetId: U.creator })
    expect(await social.canReadImage(U.carol, 'creator.webp')).toBe(false)
    await social.act(U.alice, 'follow', { targetId: U.boss })
    await connect('alice', 'boss')
    const created = (await social.act(U.boss, 'image-poll-create', { imageUrls: ['/uploads/koc-a.webp', '/uploads/koc-b.webp'], title: 'Chọn look', hours: 24, visibility: 'friends' })).polls[0]!
    expect((await social.snapshot(U.alice)).polls.some(item => item.id === created.id)).toBe(true)
    await expect(social.act(U.alice, 'vote', { id: created.id, outfitId: created.outfits[0]!.id })).resolves.toBeTruthy()
  })

  it('creates a post or poll once when the app sends the same client id again', async () => {
    await connect('alice', 'bob')
    const clientId = '0b9c1f4e-6a55-4d0e-9f0b-2f4a7c1d8e90'
    const send = (user: string, caption: string) => social.act(user, 'post-create', { clientId, imageUrls: ['/uploads/a.webp'], caption, visibility: 'friends' })
    await send(U.alice, 'Một lần')
    expect((await send(U.alice, 'Một lần')).posts.filter(item => item.caption === 'Một lần').map(item => item.id)).toEqual([clientId])
    const poll = () => social.act(U.alice, 'image-poll-create', { clientId, imageUrls: ['/uploads/a.webp', '/uploads/b.webp'], recipientIds: [U.bob], title: 'Một lần', hours: 24, visibility: 'friends' })
    await poll()
    expect((await poll()).polls.filter(item => item.title === 'Một lần')).toHaveLength(1)
    await expect(send(U.bob, 'Mã của người khác')).rejects.toThrow()
  })

  it('creates a poll directly from uploaded images', async () => {
    await connect('alice', 'bob')
    const result = await social.act(U.alice, 'image-poll-create', { imageUrls: ['/uploads/a.webp', '/uploads/b.webp'], recipientIds: [U.bob], title: 'Chọn ảnh', hours: 24, visibility: 'friends' })
    const created = result.polls.find(item => item.title === 'Chọn ảnh')!
    expect(created.outfits.map(item => item.frontImageUrl)).toEqual(['/uploads/a.webp', '/uploads/b.webp'])
    expect(await social.canReadImage(U.bob, 'a.webp')).toBe(true)
    expect(await social.canReadImage(U.outsider, 'a.webp')).toBe(false)
  })

  it('shows follower totals only to their owner, with no follower list or removal', async () => {
    await social.act(U.alice, 'follow', { targetId: U.creator })
    await social.act(U.bob, 'follow', { targetId: U.creator })
    expect((await social.snapshot(U.alice)).following.map(person => person.id)).toEqual([U.creator])
    expect((await social.snapshot(U.alice)).followerCount).toBe(0)
    const own = await social.snapshot(U.creator)
    expect(own.followerCount).toBe(2)
    expect(own.creators.find(item => item.person.id === U.creator)?.followerCount).toBe(2)
    expect(own.creators.find(item => item.person.id === U.boss)).not.toHaveProperty('followerCount')
    expect((await social.snapshot(U.alice)).creators.find(item => item.person.id === U.creator)).not.toHaveProperty('followerCount')
    expect((await social.profile(U.creator, U.creator)).followerCount).toBe(2)
    expect(await social.profile(U.alice, U.creator)).not.toHaveProperty('followerCount')
    expect(await social.profile(U.outsider, U.creator)).not.toHaveProperty('followerCount')
    expect('followers' in social).toBe(false)
    await expect(social.act(U.creator, 'remove-follower', { targetId: U.bob })).rejects.toThrow('Thao tác không hợp lệ.')
    expect((await social.snapshot(U.creator)).followerCount).toBe(2)
    expect((await social.snapshot(U.bob)).following.map(person => person.id)).toEqual([U.creator])
  })

  it('blocks KOL/KOC from friends, follows, groups, polls and votes on the server, but not admins', async () => {
    const denied = { statusCode: 403, publicMessage: 'Tài khoản KOL/KOC không dùng được tính năng này.' }
    await social.act(U.alice, 'follow', { targetId: U.boss })
    await connect('carol', 'boss')
    const bossPoll = (await social.act(U.boss, 'image-poll-create', { imageUrls: ['/uploads/a.webp', '/uploads/b.webp'], title: 'Admin hỏi', hours: 24, visibility: 'friends' })).polls[0]!
    await expect(social.act(U.creator, 'request', { targetId: U.alice, inviteCode: (await social.snapshot(U.alice)).me.inviteCode })).rejects.toMatchObject(denied)
    await expect(social.act(U.creator, 'group-save', { name: 'Nhóm', memberIds: [] })).rejects.toMatchObject(denied)
    await expect(social.act(U.creator, 'follow', { targetId: U.boss })).rejects.toMatchObject(denied)
    await expect(social.act(U.creator, 'poll-create', { outfitIds: [OUTFIT.one, OUTFIT.two], audience: 'friends', hours: 1 })).rejects.toMatchObject(denied)
    await expect(social.act(U.creator, 'image-poll-create', { imageUrls: ['/uploads/c.webp', '/uploads/d.webp'], hours: 1, visibility: 'friends' })).rejects.toMatchObject(denied)
    await expect(social.act(U.creator, 'vote', { id: bossPoll.id, outfitId: bossPoll.outfits[0]!.id })).rejects.toMatchObject(denied)
    await expect(social.act(U.creator, 'poll-audience', { id: bossPoll.id, audience: 'friends' })).rejects.toMatchObject(denied)
    // Lời mời gửi trước khi tài khoản thành KOC: KOC chỉ từ chối được.
    await test.db.query("update profiles set role='user' where id=$1", [U.creator])
    await social.act(U.alice, 'request', { targetId: U.creator, inviteCode: (await social.snapshot(U.creator)).me.inviteCode })
    await test.db.query("update profiles set role='koc' where id=$1", [U.creator])
    const incoming = (await social.snapshot(U.creator)).incoming[0]!
    await expect(social.act(U.creator, 'request-response', { id: incoming.id, decision: 'accept' })).rejects.toMatchObject(denied)
    const declined = await social.act(U.creator, 'request-response', { id: incoming.id, decision: 'decline' })
    expect(declined.incoming).toEqual([]); expect(declined.friends).toEqual([])
    expect(declined.following).toEqual([]); expect(declined.groups).toEqual([])
    // Admin vẫn dùng đủ tính năng.
    await social.act(U.boss, 'follow', { targetId: U.creator })
    await social.act(U.boss, 'request', { targetId: U.bob, inviteCode: (await social.snapshot(U.bob)).me.inviteCode })
    await social.act(U.alice, 'request', { targetId: U.boss, inviteCode: (await social.snapshot(U.boss)).me.inviteCode })
    await social.act(U.boss, 'request-response', { id: (await social.snapshot(U.boss)).incoming[0]!.id, decision: 'accept' })
    expect((await social.snapshot(U.boss)).friends.map(person => person.id).sort()).toEqual([U.alice, U.carol].sort())
    expect((await social.act(U.boss, 'group-save', { name: 'Admin', memberIds: [U.alice] })).groups).toHaveLength(1)
    const alicePoll = (await social.act(U.alice, 'image-poll-create', { imageUrls: ['/uploads/e.webp', '/uploads/f.webp'], recipientIds: [U.boss], title: 'Hỏi admin', hours: 1, visibility: 'friends' })).polls.find(item => item.title === 'Hỏi admin')!
    const voted = await social.act(U.boss, 'vote', { id: alicePoll.id, outfitId: alicePoll.outfits[0]!.id })
    expect(voted.polls.find(item => item.id === alicePoll.id)?.myVote).toBe(alicePoll.outfits[0]!.id)
  })

  it('keeps KOL/KOC out of friendships and polls, including ones made before the role change', async () => {
    const notFriendable = { statusCode: 403, publicMessage: 'Tài khoản KOL/KOC không nhận lời mời kết bạn.' }
    const setRole = (name: Name, role: string) => test.db.query('update profiles set role=$1 where id=$2', [role, U[name]])
    await expect(social.act(U.alice, 'request', { targetId: U.creator, inviteCode: (await social.snapshot(U.creator)).me.inviteCode })).rejects.toMatchObject(notFriendable)
    // Lời mời KOC gửi khi còn là người dùng thường: người nhận không chấp nhận được nữa.
    await setRole('creator', 'user')
    await social.act(U.creator, 'request', { targetId: U.carol, inviteCode: (await social.snapshot(U.carol)).me.inviteCode })
    await connect('alice', 'creator')
    const oldPoll = (await social.act(U.alice, 'poll-create', { outfitIds: [OUTFIT.one, OUTFIT.two], audience: 'friends', hours: 1, title: 'Trước khi thành KOC' })).polls[0]!
    await setRole('creator', 'koc')
    await expect(social.act(U.carol, 'request-response', { id: (await social.snapshot(U.carol)).incoming[0]!.id, decision: 'accept' })).rejects.toMatchObject(notFriendable)
    expect((await social.snapshot(U.creator)).polls.map(item => item.id)).not.toContain(oldPoll.id)
    expect((await social.snapshot(U.alice)).polls.find(item => item.id === oldPoll.id)?.recipients.map(person => person.id)).toEqual([])
    await connect('alice', 'bob')
    const fresh = (await social.act(U.alice, 'poll-create', { outfitIds: [OUTFIT.one, OUTFIT.two], audience: 'friends', hours: 1, title: 'Sau khi thành KOC' })).polls.find(item => item.title === 'Sau khi thành KOC')!
    expect(fresh.recipients.map(person => person.id)).toEqual([U.bob])
    const image = (await social.act(U.alice, 'image-poll-create', { imageUrls: ['/uploads/g.webp', '/uploads/h.webp'], hours: 1, visibility: 'friends', recipientIds: [U.bob, U.creator], title: 'Ảnh' })).polls.find(item => item.title === 'Ảnh')!
    expect(image.recipients.map(person => person.id)).toEqual([U.bob])
    expect((await social.snapshot(U.creator)).notifications.filter(item => item.kind === 'poll')).toHaveLength(0)
  })

  it('opens creator profiles publicly while keeping regular profiles friends-only', async () => {
    await social.publishCreatorPost({ id: KOC_POST(2), ownerId: U.creator, caption: 'Look mới', imageUrls: ['/uploads/look.webp'], createdAt: Date.now() })
    await social.act(U.alice, 'follow', { targetId: U.creator })
    const view = await social.profile(U.outsider, U.creator)
    expect(view.person.creator).toBe(true)
    expect(view).not.toHaveProperty('followerCount')
    expect(view).not.toHaveProperty('followingCount')
    expect(view.following).toBe(false)
    expect(view.posts.map(post => post.caption)).toEqual(['Look mới'])
    expect((await social.profile(U.alice, U.creator)).following).toBe(true)
    expect((await social.profile(U.outsider, U.alice)).locked).toBe(true)
    await social.act(U.outsider, 'block', { targetId: U.creator })
    await expect(social.profile(U.outsider, U.creator)).rejects.toThrow()
  })

  it('gates regular profiles by the owner setting and returns a locked view instead of 404', async () => {
    const locked = await social.profile(U.outsider, U.alice)
    expect(locked.locked).toBe(true)
    expect(locked.outfits).toEqual([]); expect(locked.polls).toEqual([])
    await social.act(U.alice, 'settings', { username: 'alice_style', invitePolicy: 'known', profileVisibility: 'everyone' })
    expect((await social.snapshot(U.alice)).me.profileVisibility).toBe('everyone')
    expect((await social.profile(U.outsider, U.alice)).locked).toBe(false)
    await social.act(U.alice, 'settings', { username: 'alice_style', invitePolicy: 'known', profileVisibility: 'private' })
    await connect('alice', 'bob')
    expect((await social.profile(U.bob, U.alice)).locked).toBe(true)
    expect((await social.profile(U.alice, U.alice)).locked).toBe(false)
    await expect(social.act(U.alice, 'settings', { username: 'alice_style', invitePolicy: 'known', profileVisibility: 'world' })).rejects.toThrow()
  })

  it('creates outfit polls for an audience with 1–24 hour limits and shows them on the profile', async () => {
    await connect('alice', 'bob'); await connect('alice', 'carol')
    const base = { outfitIds: [OUTFIT.one, OUTFIT.two], title: 'Ghi chú' }
    const except = await social.act(U.alice, 'poll-create', { ...base, audience: 'friends_except', excludedIds: [U.carol], hours: 3 })
    const poll = except.polls.find(item => item.title === 'Ghi chú')!
    expect(poll.recipients.map(person => person.id)).toEqual([U.bob])
    expect(poll.expiresAt - poll.createdAt).toBeGreaterThan(3 * 3600000 - 5000)
    expect((await social.profile(U.bob, U.alice)).polls.map(item => item.id)).toEqual([poll.id])
    expect((await social.profile(U.carol, U.alice)).polls).toEqual([])
    const defaulted = await social.act(U.alice, 'poll-create', { ...base, title: 'Mặc định', audience: 'friends' })
    const day = defaulted.polls.find(item => item.title === 'Mặc định')!
    expect(Math.round((day.expiresAt - day.createdAt) / 3600000)).toBe(24)
    expect(day.recipients.map(person => person.id).sort()).toEqual([U.bob, U.carol].sort())
    await expect(social.act(U.alice, 'poll-create', { ...base, audience: 'friends', hours: 72 })).rejects.toThrow()
    await expect(social.act(U.alice, 'poll-create', { ...base, audience: 'specific', recipientIds: [U.outsider] })).rejects.toThrow()
    await expect(social.act(U.alice, 'poll-create', { outfitIds: [OUTFIT.one], audience: 'friends' })).rejects.toThrow()
    expect(poll.audience).toBe('friends_except')
    expect((await social.profile(U.bob, U.alice)).polls[0]!.audience).toBeUndefined()
    const changed = (await social.act(U.alice, 'poll-audience', { id: poll.id, audience: 'specific', recipientIds: [U.carol] })).polls.find(item => item.id === poll.id)!
    expect(changed.audience).toBe('specific')
    expect(changed.recipients.map(person => person.id)).toEqual([U.carol])
    expect((await social.profile(U.bob, U.alice)).polls.map(item => item.id)).not.toContain(poll.id)
    await expect(social.act(U.bob, 'poll-audience', { id: poll.id, audience: 'friends' })).rejects.toThrow()
  })

  it('sends outfit polls to friends, who can vote and see the outfits', async () => {
    // KOL/KOC không tạo bình chọn; admin (cũng là nhà sáng tạo) thì vẫn được.
    for (const [key, id] of Object.entries({ c1: 'aaaaaaaa-0000-4000-8000-0000000000c1', c2: 'aaaaaaaa-0000-4000-8000-0000000000c2' })) {
      await test.db.query('insert into saved_outfits(id,user_id,front_image_url,front_image_key) values($1,$2,$3,$4)', [id, U.boss, `/uploads/${key}.png`, `${key}.png`])
    }
    await connect('outsider', 'boss')
    const created = await social.act(U.boss, 'poll-create', { outfitIds: ['aaaaaaaa-0000-4000-8000-0000000000c1', 'aaaaaaaa-0000-4000-8000-0000000000c2'], audience: 'friends', hours: 2 })
    const poll = created.polls[0]!
    expect(poll.recipients.map(person => person.id)).toEqual([U.outsider])
    expect(await social.canReadImage(U.outsider, 'c1.png')).toBe(true)
    await social.act(U.outsider, 'vote', { id: poll.id, outfitId: 'aaaaaaaa-0000-4000-8000-0000000000c1' })
    expect((await social.profile(U.outsider, U.boss)).polls[0]?.myVote).toBe('aaaaaaaa-0000-4000-8000-0000000000c1')
    expect(await social.canReadImage(U.bob, 'c1.png')).toBe(false)
  })

  it('removes orphaned social data when an account is deleted', async () => {
    await social.publishCreatorPost({ id: KOC_POST(3), ownerId: U.creator, caption: 'Tài khoản cũ', imageUrls: ['/uploads/deleted.webp'], createdAt: Date.now() })
    await social.act(U.alice, 'follow', { targetId: U.creator })
    expect(await social.listUserImageKeys(U.creator)).toEqual(['deleted.webp'])
    await test.db.query('delete from auth.users where id = $1', [U.creator])
    const snapshot = await social.snapshot(U.alice)
    expect(snapshot.creatorFeed).toEqual([])
    expect(snapshot.creators.some(item => item.person.id === U.creator)).toBe(false)
    expect(snapshot.followingIds).not.toContain(U.creator)
  })

  it('sends KOC posts through review: post-create is blocked, publish and remove go through the service', async () => {
    await expect(social.act(U.creator, 'post-create', { imageUrls: ['/uploads/direct.webp'], caption: 'Đăng thẳng', visibility: 'friends', groupIds: [] })).rejects.toMatchObject({ statusCode: 403 })
    await social.act(U.boss, 'post-create', { imageUrls: ['/uploads/admin.webp'], caption: 'Admin vẫn đăng được', visibility: 'friends', groupIds: [] })
    const createdAt = Date.now() - 1000
    await social.publishCreatorPost({ id: KOC_POST(4), ownerId: U.creator, caption: 'Đã duyệt', imageUrls: ['/uploads/approved.webp'], createdAt })
    // Gọi lại không tạo bản trùng.
    await social.publishCreatorPost({ id: KOC_POST(4), ownerId: U.creator, caption: 'Đã duyệt', imageUrls: ['/uploads/approved.webp'], createdAt })
    const row = (await test.db.query<{ visibility: string; group_ids: string[]; caption: string }>('select visibility, group_ids::text[] as group_ids, caption from social_posts where id = $1', [KOC_POST(4)])).rows
    expect(row).toEqual([{ visibility: 'public', group_ids: [], caption: 'Đã duyệt' }])
    await social.act(U.alice, 'follow', { targetId: U.creator })
    const feed = (await social.snapshot(U.alice)).creatorFeed
    expect(feed.find(post => post.id === KOC_POST(4))).toMatchObject({ caption: 'Đã duyệt', visibility: 'public', createdAt })
    expect(await social.canReadImage(U.outsider, 'approved.webp')).toBe(true)
    expect((await social.profile(U.outsider, U.creator)).posts.map(post => post.id)).toEqual([KOC_POST(4)])

    await social.removeCreatorPost(KOC_POST(4))
    await social.removeCreatorPost(KOC_POST(4))
    expect((await social.snapshot(U.alice)).creatorFeed.some(post => post.id === KOC_POST(4))).toBe(false)
    expect(await social.canReadImage(U.outsider, 'approved.webp')).toBe(false)
    // Gỡ bài không đưa ảnh vào hàng dọn dẹp: bài KOC vẫn giữ ảnh.
    expect((await test.db.query("select 1 from storage_cleanup_queue where image_key = 'approved.webp'")).rows).toHaveLength(0)
  })

  it('delivers review notifications to the recipient regardless of requests, polls or blocks', async () => {
    await social.act(U.creator, 'block', { targetId: U.boss })
    await social.notify(U.creator, U.boss, 'koc-post-approved', KOC_POST(5))
    await social.notify(U.creator, U.boss, 'koc-post-rejected', KOC_POST(6))
    await social.notify(U.creator, U.boss, 'product-approved', KOC_POST(7))
    await social.notify(U.creator, U.boss, 'product-rejected', KOC_POST(8))
    // Người nhận không tồn tại: bỏ qua, không lỗi.
    await social.notify(U.viet, U.boss, 'product-approved', KOC_POST(9))
    const notifications = (await social.snapshot(U.creator)).notifications
    expect(notifications.map(item => [item.kind, item.targetId, item.text])).toEqual([
      ['product-rejected', KOC_POST(8), 'Sản phẩm bạn đề xuất bị từ chối.'],
      ['product-approved', KOC_POST(7), 'Sản phẩm bạn đề xuất đã được duyệt.'],
      ['koc-post-rejected', KOC_POST(6), 'Bài đăng KOC của bạn bị từ chối. Xem lý do trong KOC Studio.'],
      ['koc-post-approved', KOC_POST(5), 'Bài đăng KOC của bạn đã được duyệt.'],
    ])
    expect(notifications.every(item => !item.read)).toBe(true)
    const read = await social.act(U.creator, 'notification-read', { id: notifications[0]!.id })
    expect(read.notifications.find(item => item.id === notifications[0]!.id)?.read).toBe(true)
    expect((await social.snapshot(U.boss)).notifications).toEqual([])
  })

  it('backfills the legacy JSON document into normalized tables', async () => {
    const fresh = await createTestDatabase()
    try {
      await fresh.createUser(U.alice, 'alice@test.local', 'alice')
      await fresh.createUser(U.bob, 'bob@test.local', 'bob')
      const legacy = {
        profiles: [U.alice, U.bob].map((id, index) => ({ id, username: `legacy_${index}`, avatar: '', birthDate: null, invitePolicy: 'known', inviteCode: `code-${index}`, defaultVisibility: 'private' })),
        friends: [[U.alice, U.bob], [U.bob, U.alice]],
        requests: [], groups: [{ id: 'bbbbbbbb-0000-4000-8000-000000000001', ownerId: U.alice, name: 'Nhóm', members: [U.alice, U.bob, U.carol] }],
        polls: [], posts: [{ id: 'cccccccc-0000-4000-8000-000000000001', ownerId: U.bob, caption: 'Hi', imageUrls: ['/uploads/x.webp'], visibility: 'friends', groupIds: [], createdAt: Date.now() }],
        follows: [], blocks: [], reports: [], notices: [], policies: [], temporaryImages: [],
      }
      // Migration 047 đã bỏ bảng cũ; dựng lại để chạy riêng phần chép dữ liệu của 009.
      await fresh.db.exec('create table social_state (id smallint primary key, data jsonb not null)')
      await fresh.db.query('insert into social_state(id, data) values (1, $1)', [JSON.stringify(legacy)])
      const { readFileSync } = await import('node:fs')
      const path = await import('node:path')
      await fresh.db.exec(readFileSync(path.resolve(import.meta.dirname, '../../supabase/migrations/009_social_normalized.sql'), 'utf8'))
      const migrated = new PostgresSocialStore(fresh.pool)
      const snapshot = await migrated.snapshot(U.alice)
      expect(snapshot.me.username).toBe('legacy_0')
      expect(snapshot.friends.map(friend => friend.id)).toEqual([U.bob])
      expect(snapshot.groups[0]?.members.map(member => member.id)).toEqual([U.alice, U.bob])
      expect(snapshot.posts.map(post => post.caption)).toEqual(['Hi'])
    } finally {
      await fresh.close()
    }
  })
  it('shows "Lấy cảm hứng từ" on shared outfits only when credited, published and nobody is blocked with the KOC', async () => {
    const post = KOC_POST(30)
    await test.db.query("insert into koc_posts(id, owner_id, image_urls, status, published_at) values($1, $2, array['/uploads/k.webp'], 'published', now())", [post, U.creator])
    await test.db.query('update saved_outfits set inspiration_post_id=$1, inspiration_credit=true where id=$2', [post, OUTFIT.one])
    const created = await poll()
    const optionOne = async (viewer: Name) => (await social.snapshot(U[viewer])).polls.find(item => item.id === created.id)?.outfits.find(item => item.id === OUTFIT.one)
    const creatorName = (await social.snapshot(U.creator)).me.username
    expect((await optionOne('bob'))?.inspiration).toEqual({ postId: post, koc: { id: U.creator, name: 'creator', username: creatorName } })
    expect(created.outfits.find(item => item.id === OUTFIT.two)?.inspiration).toBeUndefined()
    expect((await social.profile(U.bob, U.alice)).outfits.find(item => item.id === OUTFIT.one)?.inspiration?.postId).toBe(post)

    await test.db.query('update saved_outfits set inspiration_credit=false where id=$1', [OUTFIT.one])
    expect((await optionOne('bob'))?.inspiration).toBeUndefined()
    await test.db.query('update saved_outfits set inspiration_credit=true where id=$1', [OUTFIT.one])
    await test.db.query("update koc_posts set status='pending' where id=$1", [post])
    expect((await optionOne('bob'))?.inspiration).toBeUndefined()
    await test.db.query("update koc_posts set status='published' where id=$1", [post])

    // Người xem chặn KOC: chỉ người đó không thấy. KOC chặn chủ bộ đồ: không ai thấy.
    await social.act(U.bob, 'block', { targetId: U.creator })
    expect((await optionOne('bob'))?.inspiration).toBeUndefined()
    expect((await optionOne('carol'))?.inspiration?.koc.id).toBe(U.creator)
    await social.act(U.creator, 'block', { targetId: U.alice })
    expect((await optionOne('carol'))?.inspiration).toBeUndefined()
    expect((await optionOne('alice'))?.inspiration).toBeUndefined()
  })

  it('exposes follows and two-way blocks for the inspiration feed, plus public people without emails', async () => {
    await social.act(U.alice, 'follow', { targetId: U.creator })
    await social.act(U.bob, 'block', { targetId: U.alice })
    await social.act(U.alice, 'block', { targetId: U.carol })
    const relations = await social.relations(U.alice)
    expect(relations.followingIds).toEqual([U.creator])
    expect([...relations.blockedIds].sort()).toEqual([U.bob, U.carol].sort())
    expect(await social.relations('not-a-uuid')).toEqual({ followingIds: [], blockedIds: [] })
    const people = await social.publicPeople([U.creator, U.viet, 'bad'])
    expect(Object.keys(people)).toEqual([U.creator])
    expect(people[U.creator]).toMatchObject({ id: U.creator, name: 'creator', koc: true, creator: true })
    expect(JSON.stringify(people)).not.toContain('@test.local')
  })
})

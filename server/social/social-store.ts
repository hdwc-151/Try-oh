import { acceptHistory, historyKey, withinHistory, type FriendHistory } from './friend-history.js'
import Database from 'better-sqlite3'
import { randomBytes, randomUUID } from 'node:crypto'
import { AuthError } from '../auth/auth-service.js'
import type { SqliteUserDataRepository } from '../user-data/sqlite-user-data-repository.js'
import type { SavedOutfitRecord } from '../user-data/saved-outfit.js'
import type { PollAudience, ReviewNotificationKind, SharedOutfit, SocialPerson, SocialProfile, SocialProfileView, SocialPoll, SocialSnapshot, OutfitPolicy, SocialPost, SocialVisibility } from './types.js'
import type { CreatorPostPublication, ModerationReport, ReportedContent, ReportTakeDown, SocialRelations } from './social-service.js'
import { parseReportSubject } from './report-subject.js'
import { isReviewNotification, reviewNotificationText } from './review-notifications.js'
import { prepareSocialSearch, socialSearchScore } from './search.js'
import { canViewProfile, DEFAULT_PROFILE_VISIBILITY, parsePollHours, parseProfileVisibility, pollAudienceOf, resolvePollAudience } from './poll-audience.js'
import { KOC_DENIED, KOC_NOT_FRIENDABLE, kocBlocked } from './koc-policy.js'
import { CREATE_ACTIONS, readClientId } from './client-id.js'
import { DAILY_POLL_LIMIT_MESSAGE, GROUP_LIMIT_MESSAGE, GROUP_MEMBER_LIMIT_MESSAGE, MAX_DAILY_POLLS_PER_OWNER, MAX_GROUP_MEMBERS, MAX_GROUPS_PER_OWNER, MAX_OPEN_POLLS_PER_OWNER, OPEN_POLL_LIMIT_MESSAGE } from './limits.js'

type Profile = Omit<SocialProfile, 'name'>
type RequestRow = { sharePast15d?: boolean; id: string; from: string; to: string; createdAt: number }
/** `joinedAt`: lần vào nhóm hiện tại của từng thành viên (epoch ms); dữ liệu cũ không có thì coi như vào từ đầu. */
type Group = { id: string; ownerId: string; name: string; members: string[]; joinedAt?: Record<string, number> }
type Poll = { id: string; ownerId: string; title: string; outfitIds: string[]; imageOptions?: { id: string; imageUrl: string }[]; visibility?: SocialVisibility; audience?: PollAudience; groupIds?: string[]; recipients: string[]; votes: Record<string, string>; createdAt: number; expiresAt: number; closed: boolean; winnerId: string | null; notified: boolean }
type Post = { id: string; ownerId: string; caption: string; imageUrls: string[]; visibility: SocialVisibility; groupIds: string[]; createdAt: number }
type Notice = { id: string; userId: string; actor: string; kind: 'request' | 'poll' | 'result' | ReviewNotificationKind; targetId: string; read: boolean; createdAt: number }
type State = { history: FriendHistory; profiles: Profile[]; friends: [string, string][]; requests: RequestRow[]; groups: Group[]; polls: Poll[]; posts: Post[]; follows: [string, string][]; blocks: [string, string][]; hiddenPosts?: [string, string][]; hiddenPolls?: [string, string][]; reports: { id: string; from: string; target: string; reason: string; createdAt: number }[]; notices: Notice[]; policies: (OutfitPolicy & { ownerId: string })[]; temporaryImages: { key: string; ownerId: string; createdAt?: number }[] }
const fresh = (): State => ({ history: {}, profiles: [], friends: [], requests: [], groups: [], polls: [], posts: [], follows: [], blocks: [], reports: [], notices: [], policies: [], temporaryImages: [] })
const fail = (message: string, code = 400): never => { throw new AuthError(code, message) }
const str = (v: unknown, max = 120): string => typeof v === 'string' && v.trim().length <= max ? v.trim() : fail('Dữ liệu văn bản không hợp lệ.')
const ids = (v: unknown, max = 100): string[] => Array.isArray(v) && v.length <= max && v.every(x => typeof x === 'string' && x.length < 150) ? [...new Set(v as string[])] : fail('Danh sách không hợp lệ.')
const imageKeyFromUrl = (value: string): string | null => {
  if (!value.startsWith('/uploads/')) return null
  try { return decodeURIComponent(value.slice('/uploads/'.length)) } catch { return null }
}

/** Local SQLite implementation. All mutations use a transaction; no content or images in logs. */
export class SocialStore {
  private db: Database.Database
  constructor(databasePath: string, private outfits: SqliteUserDataRepository) {
    this.db = new Database(databasePath)
    this.db.pragma('journal_mode = WAL')
    this.db.exec('CREATE TABLE IF NOT EXISTS social_state (id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL)')
    this.db.prepare('INSERT OR IGNORE INTO social_state VALUES (1, ?)').run(JSON.stringify(fresh()))
  }
  close() { this.db.close() }
  private load(): State {
    const state = JSON.parse((this.db.prepare('SELECT data FROM social_state WHERE id = 1').get() as { data: string }).data) as State
    state.history ??= {}
    state.posts ??= []
    state.follows ??= []
    for (const profile of state.profiles ?? []) profile.profileVisibility ??= DEFAULT_PROFILE_VISIBILITY
    const now = Date.now()
    state.temporaryImages = (state.temporaryImages ?? [])
      .map(image => ({ ...image, createdAt: image.createdAt ?? now }))
      .filter(image => image.createdAt >= now - 24 * 60 * 60 * 1000)
    return state
  }
  private write(s: State) { this.db.prepare('UPDATE social_state SET data = ? WHERE id = 1').run(JSON.stringify(s)) }
  private change<T>(f: (s: State) => T): T { return this.db.transaction(() => { const s = this.load(); const result = f(s); this.write(s); return result })() }
  private users() { return this.db.prepare('SELECT id, display_name AS name, role, status FROM users').all() as { id: string; name: string; role: string; status: string }[] }
  private suspended(id: string) { return this.users().some(u => u.id === id && u.status === 'suspended') }
  private seed(s: State) {
    const users = this.users()
    this.removeDeletedUsers(s, new Set(users.map(user => user.id)))
    for (const u of users) if (!s.profiles.some(p => p.id === u.id)) s.profiles.push({ id: u.id, username: `user_${u.id.replace(/-/g, '')}`, avatar: '', birthDate: null, invitePolicy: 'known', inviteCode: randomBytes(24).toString('base64url'), defaultVisibility: 'private', profileVisibility: DEFAULT_PROFILE_VISIBILITY })
    for (const profile of s.profiles) if (profile.defaultVisibility !== 'friends') profile.defaultVisibility = 'private'
  }
  private removeDeletedUsers(s: State, live: Set<string>) {
    const pairIsLive = ([first, second]: [string, string]) => live.has(first) && live.has(second)
    s.profiles = s.profiles.filter(profile => live.has(profile.id))
    s.friends = s.friends.filter(pairIsLive)
    for (const key of Object.keys(s.history)) {
      const [owner, viewer] = key.split(':')
      if (!owner || !viewer || !live.has(owner) || !live.has(viewer)) delete s.history[key]
    }
    s.requests = s.requests.filter(request => live.has(request.from) && live.has(request.to))
    s.groups = s.groups
      .filter(group => live.has(group.ownerId))
      .map(group => ({ ...group, members: [group.ownerId, ...group.members.filter(id => id !== group.ownerId && live.has(id))] }))
    s.polls = s.polls
      .filter(poll => live.has(poll.ownerId))
      .map(poll => ({
        ...poll,
        recipients: poll.recipients.filter(id => live.has(id)),
        votes: Object.fromEntries(Object.entries(poll.votes).filter(([id]) => live.has(id))),
      }))
    s.posts = s.posts.filter(post => live.has(post.ownerId))
    s.follows = s.follows.filter(pairIsLive)
    s.blocks = s.blocks.filter(pairIsLive)
    s.reports = s.reports.filter(report => live.has(report.from) && live.has(report.target))
    s.notices = s.notices.filter(notice => live.has(notice.userId) && live.has(notice.actor))
    s.policies = s.policies.filter(policy => live.has(policy.ownerId))
    s.temporaryImages = s.temporaryImages.filter(image => live.has(image.ownerId))
  }
  private person(s: State, id: string): SocialPerson {
    const p = s.profiles.find(p => p.id === id)
    const u = this.users().find(u => u.id === id)
    if (!p || !u) return fail('Không tìm thấy người dùng.', 404)
    return { id, username: p.username, avatar: u.status === 'suspended' ? '' : p.avatar, name: u.name, creator: u.role === 'koc' || u.role === 'admin', ...(u.role === 'koc' ? { koc: true } : {}) }
  }
  private blocked(s: State, a: string, b: string) { return s.blocks.some(([x,y]) => (x === a && y === b) || (y === a && x === b)) }
  private friend(s: State, a: string, b: string) { return !this.blocked(s,a,b) && s.friends.some(([x,y]) => (x === a && y === b) || (y === a && x === b)) }
  private friends(s: State, id: string) { return s.profiles.filter(p => this.friend(s,id,p.id)).map(p => p.id) }
  private restricted(p: Profile) {
    if (!p.birthDate) return true
    const date = new Date(p.birthDate + 'T00:00:00Z'); const today = new Date()
    const age = today.getUTCFullYear() - date.getUTCFullYear() - (today.getUTCMonth() < date.getUTCMonth() || (today.getUTCMonth() === date.getUTCMonth() && today.getUTCDate() < date.getUTCDate()) ? 1 : 0)
    return age < 18
  }
  private notice(s: State, userId: string, actor: string, kind: Notice['kind'], targetId: string) { s.notices.push({ id: randomUUID(), userId, actor, kind, targetId, read: false, createdAt: Date.now() }) }
  /** id các tài khoản KOC: KOC không tham gia xin ý kiến (không nhận, không thấy bình chọn). */
  private kocIds() { return new Set(this.users().filter(u => u.role === 'koc').map(u => u.id)) }
  private activeRecipients(s: State, p: Poll) { const koc = this.kocIds(); return p.recipients.filter(id => !koc.has(id) && !this.blocked(s,p.ownerId,id) && (this.friend(s,p.ownerId,id) || Boolean(p.visibility === 'public' && s.follows.some(([follower,creator])=>follower===id&&creator===p.ownerId)))) }
  /** Hai người đang cùng một trong các nhóm này, và nội dung tạo sau khi cả hai vào nhóm (lần vào hiện tại). */
  private sharesGroup(s: State, groupIds: string[], a: string, b: string, createdAt: number) {
    return s.groups.some(group => groupIds.includes(group.id) && [a, b].every(id => group.members.includes(id) && createdAt >= (group.joinedAt?.[id] ?? 0)))
  }
  private checkPollLimits(s: State, owner: string) {
    const own = s.polls.filter(p => p.ownerId === owner)
    if (own.filter(p => !p.closed && p.expiresAt > Date.now()).length >= MAX_OPEN_POLLS_PER_OWNER) fail(OPEN_POLL_LIMIT_MESSAGE)
    if (own.filter(p => p.createdAt > Date.now() - 86400000).length >= MAX_DAILY_POLLS_PER_OWNER) fail(DAILY_POLL_LIMIT_MESSAGE, 429)
  }
  /** Bình chọn đã kết thúc (hết hạn hoặc chủ kết thúc sớm) chỉ còn chủ bình chọn thấy. */
  private visiblePoll(s: State, p: Poll, user: string) { if (p.ownerId !== user && (p.closed || p.expiresAt <= Date.now() || this.suspended(p.ownerId))) return false; if (p.ownerId !== user && p.visibility === 'groups' && !this.sharesGroup(s, p.groupIds ?? [], p.ownerId, user, p.createdAt)) return false; if (p.ownerId !== user && this.kocIds().has(user)) return false; const isCreator = this.users().some(u => u.id === p.ownerId && (u.role === 'koc' || u.role === 'admin')); return (p.ownerId === user || (isCreator && p.visibility === 'public') || this.activeRecipients(s,p).includes(user)) && (p.imageOptions?.length ? true : p.outfitIds.every(id => this.outfits.listSavedOutfits(p.ownerId).some(o => o.id === id))) }
  private endExpired(s: State) {
    for (const p of s.polls) if (!p.notified && (p.closed || p.expiresAt <= Date.now())) {
      p.notified = true
      this.notice(s,p.ownerId,p.ownerId,'result',p.id)
    }
  }
  private poll(s: State, p: Poll, viewer: string): SocialPoll {
    const recipients = this.activeRecipients(s,p)
    const showVotes = viewer === p.ownerId || Boolean(p.votes[viewer]) || p.closed || p.expiresAt <= Date.now()
    return { id: p.id, owner: this.person(s,p.ownerId), title: p.title, createdAt:p.createdAt, expiresAt:p.expiresAt, closed:p.closed || p.expiresAt <= Date.now(),
      outfits: p.imageOptions?.map(option => ({ id:option.id,frontImageUrl:option.imageUrl,backImageUrl:null,official:false })) ?? this.sharedOutfits(s, this.outfits.listSavedOutfits(p.ownerId).filter(o => p.outfitIds.includes(o.id)), p.ownerId, viewer),
      recipients: recipients.filter(id => !this.blocked(s,viewer,id)).map(id => this.person(s,id)),
      votes: showVotes ? Object.entries(p.votes).filter(([id]) => recipients.includes(id) && !this.blocked(s,viewer,id)).map(([id,outfitId]) => ({ user:this.person(s,id),outfitId })) : [],
      myVote: p.votes[viewer] ?? null, winnerId:p.winnerId, ...(viewer === p.ownerId ? { audience: pollAudienceOf(p) } : {}) }
  }
  /**
   * Bộ đồ chia sẻ (bình chọn, hồ sơ). "Lấy cảm hứng từ <KOC>" chỉ hiện khi chủ bộ đồ bật ghi nguồn, bài KOC
   * còn đăng, và cả người xem lẫn chủ bộ đồ không có chặn (hai chiều) với KOC.
   */
  private sharedOutfits(s: State, outfits: SavedOutfitRecord[], ownerId: string, viewer: string): SharedOutfit[] {
    const postIds = outfits.flatMap(o => o.inspirationCredit && o.inspirationPostId ? [o.inspirationPostId] : [])
    const sources = postIds.length ? this.outfits.inspirationSources(postIds) : {}
    return outfits.map(o => {
      const outfit: SharedOutfit = { id:o.id,frontImageUrl:o.frontImageUrl,backImageUrl:o.backImageUrl,official:s.policies.some(x => x.outfitId === o.id && x.official) }
      const source = o.inspirationCredit && o.inspirationPostId ? sources[o.inspirationPostId] : undefined
      if (!o.inspirationPostId || !source?.published || this.blocked(s,viewer,source.kocId) || this.blocked(s,ownerId,source.kocId)) return outfit
      const username = s.profiles.find(p => p.id === source.kocId)?.username ?? ''
      return { ...outfit, inspiration:{ postId:o.inspirationPostId, koc:{ id:source.kocId, name:source.kocName ?? '', username } } }
    })
  }
  private hidden(s: State, viewer: string, postId: string) { return Boolean(s.hiddenPosts?.some(([user,post]) => user === viewer && post === postId)) }
  private hiddenPoll(s: State, viewer: string, pollId: string) { return Boolean(s.hiddenPolls?.some(([user,poll]) => user === viewer && poll === pollId)) }
  /** Báo cáo một bài hoặc bình chọn: ẩn luôn nội dung đó với người báo cáo (không ảnh hưởng người khác). */
  private hideReported(s: State, user: string, target: string, body: Record<string, unknown>) {
    const post = s.posts.find(item => item.id === body.postId && item.ownerId === target)
    if (post && !this.hidden(s,user,post.id)) (s.hiddenPosts ??= []).push([user,post.id])
    const poll = s.polls.find(item => item.id === body.pollId && item.ownerId === target)
    if (poll && !this.hiddenPoll(s,user,poll.id)) (s.hiddenPolls ??= []).push([user,poll.id])
  }
  private visiblePost(s: State, post: Post, viewer: string) {
    if (post.ownerId === viewer) return true
    if (this.suspended(post.ownerId) || this.blocked(s, post.ownerId, viewer)) return false
    if (post.visibility === 'public') return true
    if (post.visibility === 'friends') return this.friend(s, post.ownerId, viewer) && withinHistory(s.history, post.ownerId, viewer, post.createdAt)
    if (post.visibility === 'groups') return this.sharesGroup(s, post.groupIds, post.ownerId, viewer, post.createdAt)
    return false
  }
  private socialPost(s: State, post: Post): SocialPost {
    const owner = this.person(s, post.ownerId)
    return { id:post.id,owner,caption:post.caption,imageUrls:post.imageUrls,visibility:post.visibility,groupIds:post.groupIds,createdAt:post.createdAt,creator:Boolean(owner.creator) }
  }
  snapshot(user: string): SocialSnapshot {
    return this.change(s => {
      this.seed(s); this.endExpired(s)
      const me = s.profiles.find(p => p.id === user)!
      const requests = s.requests.filter(r => !this.blocked(s,r.from,r.to)).map(r => ({ ...r, from:this.person(s,r.from),to:this.person(s,r.to) }))
      return { me:{ ...me,...this.person(s,user) }, friends:this.friends(s,user).map(id => this.person(s,id)), incoming:requests.filter(r => r.to.id === user), outgoing:requests.filter(r => r.from.id === user),
        groups:s.groups.filter(g => g.members.includes(user)).map(g => ({ id:g.id,ownerId:g.ownerId,name:g.name,members:g.members.filter(id => !this.blocked(s,user,id)).map(id => this.person(s,id)) })),
        polls:s.polls.filter(p => !this.hiddenPoll(s,user,p.id) && this.visiblePoll(s,p,user)).map(p => this.poll(s,p,user)).sort((a,b) => Number(!a.closed && !a.myVote && a.owner.id !== user) > Number(!b.closed && !b.myVote && b.owner.id !== user) ? -1 : Number(!a.closed && !a.myVote && a.owner.id !== user) < Number(!b.closed && !b.myVote && b.owner.id !== user) ? 1 : b.createdAt-a.createdAt),
        blocked:s.blocks.filter(([a]) => a === user).map(([,b]) => this.person(s,b)),
        notifications:s.notices.filter(n => n.userId === user && (isReviewNotification(n.kind) || (!this.blocked(s,user,n.actor) && (n.kind === 'request' ? s.requests.some(r => r.id === n.targetId) : s.polls.some(p => p.id === n.targetId && !this.hiddenPoll(s,user,p.id) && this.visiblePoll(s,p,user)))))).slice(-100).reverse().map(n => ({ id:n.id,kind:n.kind,targetId:n.targetId,read:n.read,createdAt:n.createdAt,text:isReviewNotification(n.kind) ? reviewNotificationText[n.kind] : n.kind === 'request' ? `${this.person(s,n.actor).name} gửi lời mời kết bạn` : n.kind === 'poll' ? `${this.person(s,n.actor).name} muốn xin ý kiến bạn` : 'Có kết quả bình chọn' })),
        policies:s.policies.filter(p => p.ownerId === user && this.outfits.listSavedOutfits(user).some(o => o.id === p.outfitId)),
        posts:s.posts.filter(post => !this.hidden(s,user,post.id) && (post.ownerId===user || this.friend(s,user,post.ownerId) || !this.person(s,post.ownerId).creator) && this.visiblePost(s,post,user)).map(post=>this.socialPost(s,post)).sort((a,b)=>b.createdAt-a.createdAt),
        creatorFeed:s.posts.filter(post => !this.hidden(s,user,post.id) && this.person(s,post.ownerId).creator && (post.ownerId===user || s.follows.some(([follower,creator])=>follower===user&&creator===post.ownerId)) && this.visiblePost(s,post,user)).map(post=>this.socialPost(s,post)).sort((a,b)=>b.createdAt-a.createdAt),
        creators:s.profiles.map(profile=>this.person(s,profile.id)).filter(person=>person.creator&&!this.blocked(s,user,person.id)).map(person=>({person,following:s.follows.some(([follower,creator])=>follower===user&&creator===person.id),...(person.id===user?{followerCount:s.follows.filter(([,creator])=>creator===person.id).length}:{})})),
        followingIds:s.follows.filter(([follower])=>follower===user).map(([,creator])=>creator),
        followerCount:s.follows.filter(([follower,creator])=>creator===user&&!this.blocked(s,user,follower)).length,
        following:s.follows.filter(([follower,creator])=>follower===user&&!this.blocked(s,user,creator)&&s.profiles.some(p=>p.id===creator)).map(([,creator])=>this.person(s,creator)) }
    })
  }
  /** Chỉ tìm trong bạn bè đã kết bạn (không tìm hồ sơ công khai của người lạ). */
  search(user: string, query: string) {
    const search = prepareSocialSearch(query)
    if (!search) return []
    return this.change(s => {
      this.seed(s)
      return s.profiles
        .filter(p => p.id !== user && this.friend(s,user,p.id))
        .map(p => {
          const person = this.person(s,p.id)
          return { person, score: socialSearchScore(person.username, person.name, search) }
        })
        .filter((result): result is { person: SocialPerson; score: number } => result.score !== null)
        .sort((a,b) => a.score-b.score || a.person.username.localeCompare(b.person.username, 'vi'))
        .slice(0,20)
        .map(result => result.person)
    })
  }
  resolveInvite(user: string, code: string) { const s = this.load(); const p = s.profiles.find(p => p.inviteCode === code && !this.blocked(s,user,p.id)); return p ? this.person(s,p.id) : fail('Mã mời không còn hiệu lực.',404) }
  private canViewOutfit(s: State, viewer: string, owner: string, outfitId: string) {
    if (viewer === owner) return true
    if (this.suspended(owner) || this.blocked(s, viewer, owner)) return false
    if (s.polls.some(p => p.ownerId === owner && !p.imageOptions?.length && p.outfitIds.includes(outfitId) && this.visiblePoll(s,p,viewer))) return true
    if (!this.friend(s,viewer,owner)) return false
    const policy = s.policies.find(p => p.ownerId === owner && p.outfitId === outfitId)
    const visibility = policy?.visibility ?? s.profiles.find(p => p.id === owner)?.defaultVisibility ?? 'private'
    if (visibility === 'friends') return true
    if (policy?.visibility === 'groups' && s.groups.some(g => policy.groupIds.includes(g.id) && g.members.includes(owner) && g.members.includes(viewer))) return true
    return s.polls.some(p => p.ownerId === owner && p.outfitIds.includes(outfitId) && p.recipients.includes(viewer) && this.visiblePoll(s,p,viewer))
  }
  profile(user: string, target: string): SocialProfileView {
    const s = this.load()
    const profile = s.profiles.find(p => p.id === target)
    if (!profile) return fail('Hồ sơ không khả dụng.',404)
    const person = this.person(s,target)
    const friend = this.friend(s,user,target)
    const blocked = user !== target && this.blocked(s,user,target)
    if (blocked) return fail('Hồ sơ không khả dụng.',404)
    const header = { person, friend,
      ...(user===target?{followerCount:s.follows.filter(([,creator])=>creator===target).length, followingCount:s.follows.filter(([follower])=>follower===target).length}:{}),
      following:s.follows.some(([follower,creator])=>follower===user&&creator===target) }
    if (!canViewProfile({ viewer:user, target, blocked, creator:Boolean(person.creator), friend, visibility:profile.profileVisibility })) return { ...header, posts:[], outfits:[], polls:[], locked:true }
    return { ...header, locked:false,
      posts:s.posts.filter(post=>post.ownerId===target&&!this.hidden(s,user,post.id)&&this.visiblePost(s,post,user)).map(post=>this.socialPost(s,post)).sort((a,b)=>b.createdAt-a.createdAt),
      outfits:this.sharedOutfits(s, this.outfits.listSavedOutfits(target).filter(o => this.canViewOutfit(s,user,target,o.id)), target, user),
      polls:s.polls.filter(p=>p.ownerId===target&&!this.hiddenPoll(s,user,p.id)&&this.visiblePoll(s,p,user)).map(p=>this.poll(s,p,user)).sort((a,b)=>b.createdAt-a.createdAt) }
  }
  trackTemporaryImage(user: string, key: string) { this.change(s => { s.temporaryImages=s.temporaryImages.filter(item=>item.key!==key);s.temporaryImages.push({ownerId:user,key,createdAt:Date.now()}) }) }
  private userImageKeys(s: State, user: string): string[] {
    const keys = new Set<string>()
    const addUrl = (url: string) => { const key = imageKeyFromUrl(url); if (key) keys.add(key) }
    const profile = s.profiles.find(item => item.id === user)
    if (profile?.avatar) addUrl(profile.avatar)
    for (const image of s.temporaryImages) if (image.ownerId === user) keys.add(image.key)
    for (const post of s.posts) if (post.ownerId === user) post.imageUrls.forEach(addUrl)
    for (const poll of s.polls) if (poll.ownerId === user) poll.imageOptions?.forEach(option => addUrl(option.imageUrl))
    return [...keys]
  }
  listUserImageKeys(user: string): string[] { return this.userImageKeys(this.load(), user) }
  avatarOf(user: string): string { return this.load().profiles.find(profile => profile.id === user)?.avatar ?? '' }
  ownedImageUrls(user: string, kind: 'post' | 'poll', id: string): string[] {
    const s = this.load()
    if (kind === 'post') return [...(s.posts.find(post => post.id === id && post.ownerId === user)?.imageUrls ?? [])]
    return (s.polls.find(poll => poll.id === id && poll.ownerId === user)?.imageOptions ?? []).map(option => option.imageUrl)
  }
  deleteUserData(user: string): string[] {
    return this.change(s => {
      const keys = this.userImageKeys(s, user)
      const live = new Set(this.users().map(item => item.id).filter(id => id !== user))
      this.removeDeletedUsers(s, live)
      return keys
    })
  }
  moderationReports(): ModerationReport[] {
    const state=this.load()
    const users=this.users()
    return [...state.reports].sort((a,b)=>b.createdAt-a.createdAt).map(report=>{
      const content=this.reportedContent(state,report)
      return {
        ...report,
        fromName:users.find(user=>user.id===report.from)?.name,
        targetName:users.find(user=>user.id===report.target)?.name,
        ...(content?{content}:{}),
      }
    })
  }
  /** Nội dung bị báo cáo cho admin/moderator, đọc thẳng dữ liệu (kể cả bình chọn đã kết thúc). */
  private reportedContent(s: State, report: { target: string; reason: string }): ReportedContent | undefined {
    const subject=parseReportSubject(report.reason)
    if(!subject)return undefined
    if(subject.kind==='profile'){const profile=s.profiles.find(p=>p.id===report.target);return {kind:'profile',state:'ok',...(profile?.username?{username:profile.username}:{}),...(profile?.avatar?{avatar:profile.avatar}:{})}}
    if(!subject.id)return undefined
    if(subject.kind==='post'){
      const post=s.posts.find(p=>p.id===subject.id)
      if(!post)return {kind:'post',id:subject.id,state:'missing'}
      if(post.ownerId!==report.target)return {kind:'post',id:subject.id,state:'mismatch'}
      return {kind:'post',id:post.id,state:'ok',caption:post.caption,imageUrls:post.imageUrls,createdAt:post.createdAt,hidden:false,visibility:post.visibility}
    }
    const poll=s.polls.find(p=>p.id===subject.id)
    if(!poll)return {kind:'poll',id:subject.id,state:'missing'}
    if(poll.ownerId!==report.target)return {kind:'poll',id:subject.id,state:'mismatch'}
    const outfits=poll.imageOptions?.length?[]:this.outfits.listSavedOutfits(poll.ownerId)
    const imageUrls=poll.imageOptions?.length?poll.imageOptions.map(o=>o.imageUrl):poll.outfitIds.map(id=>outfits.find(o=>o.id===id)?.frontImageUrl).filter((url):url is string=>Boolean(url))
    return {kind:'poll',id:poll.id,state:'ok',title:poll.title,imageUrls,createdAt:poll.createdAt,expiresAt:poll.expiresAt,ended:poll.closed||poll.expiresAt<=Date.now()}
  }
  /** Ảnh thuộc người đang bị báo cáo (bài, bình chọn, ảnh đại diện): admin/moderator xem khi duyệt. */
  isReportedImage(key: string): boolean {
    if(!key)return false
    const s=this.load()
    const targets=new Set(s.reports.map(r=>r.target))
    if(s.profiles.some(p=>targets.has(p.id)&&imageKeyFromUrl(p.avatar)===key))return true
    if(s.posts.some(p=>targets.has(p.ownerId)&&p.imageUrls.some(url=>imageKeyFromUrl(url)===key)))return true
    for(const poll of s.polls){
      if(!targets.has(poll.ownerId))continue
      if(poll.imageOptions?.some(o=>imageKeyFromUrl(o.imageUrl)===key))return true
      if(poll.outfitIds.length&&this.outfits.listSavedOutfits(poll.ownerId).some(o=>poll.outfitIds.includes(o.id)&&(o.frontImageKey===key||o.backImageKey===key)))return true
    }
    return false
  }
  hideUserPosts(user: string): number { return this.change(s => { const before = s.posts.length; s.posts = s.posts.filter(post => post.ownerId !== user); return before - s.posts.length }) }
  /** takeDownReported(reportId: string): ReportTakeDown | null. Xem SocialService. */
  takeDownReported(reportId: string): ReportTakeDown | null {
    return this.change(s => {
      const report = s.reports.find(item => item.id === reportId)
      if (!report) return null
      const target = report.target
      const subject = parseReportSubject(report.reason)
      const before = s.posts.length
      s.posts = s.posts.filter(post => post.ownerId !== target)
      const poll = subject?.kind === 'poll' ? s.polls.find(item => item.id === subject.id && item.ownerId === target && !item.closed) : undefined
      if (poll) poll.closed = true
      const profile = subject?.kind === 'profile' ? s.profiles.find(item => item.id === target) : undefined
      const avatarCleared = Boolean(profile?.avatar)
      if (profile) profile.avatar = ''
      const links = this.db.prepare('DELETE FROM public_poll_links WHERE owner = ?').run(target)
      return { postsHidden: before - s.posts.length, pollEnded: Boolean(poll), avatarCleared, linksRevoked: links.changes }
    })
  }
  /** Đăng bài KOC đã duyệt: thêm bài công khai cùng id (bỏ qua nếu đã có). */
  publishCreatorPost(post: CreatorPostPublication): void {
    this.change(s => {
      if (s.posts.some(item => item.id === post.id)) return
      s.posts.push({ id: post.id, ownerId: post.ownerId, caption: Array.from(post.caption).slice(0, 500).join(''), imageUrls: [...post.imageUrls], visibility: 'public', groupIds: [], createdAt: post.createdAt })
    })
  }
  /** KOL/KOC người xem đang theo dõi và người có chặn với họ (cả hai chiều), cho bảng tin "Cảm hứng". */
  relations(viewerId: string): SocialRelations {
    const s = this.load()
    return {
      followingIds: [...new Set(s.follows.filter(([follower]) => follower === viewerId).map(([, creator]) => creator))],
      blockedIds: [...new Set(s.blocks.flatMap(([a, b]) => a === viewerId ? [b] : b === viewerId ? [a] : []))],
    }
  }
  /** Tên, username, ảnh đại diện công khai (không có email). Tài khoản không còn thì bỏ qua. */
  publicPeople(userIds: string[]): Record<string, SocialPerson> {
    const wanted = new Set(userIds)
    if (!wanted.size) return {}
    const s = this.load()
    const users = this.users().filter(u => wanted.has(u.id))
    return Object.fromEntries(users.map(u => {
      const profile = s.profiles.find(p => p.id === u.id)
      const person: SocialPerson = { id:u.id, username:profile?.username ?? `user_${u.id.replace(/-/g, '')}`, avatar:u.status === 'suspended' ? '' : profile?.avatar ?? '', name:u.name, creator:u.role === 'koc' || u.role === 'admin', ...(u.role === 'koc' ? { koc:true } : {}) }
      return [u.id, person]
    }))
  }
  /** Bài KOC còn trên bảng tin: admin ẩn bài (hideUserPosts) hay gỡ bài thì dòng post không còn; bài của tài khoản bị khoá cũng ẩn. */
  visibleCreatorPostIds(postIds: string[]): string[] {
    if (!postIds.length) return []
    const suspended = new Set(this.users().filter(u => u.status === 'suspended').map(u => u.id))
    const present = new Set(this.load().posts.filter(post => !suspended.has(post.ownerId)).map(post => post.id))
    return postIds.filter(id => present.has(id))
  }
  /** Gỡ bài KOC khỏi bảng tin; không xoá ảnh vì bài KOC vẫn giữ. */
  removeCreatorPost(postId: string): void { this.change(s => { s.posts = s.posts.filter(post => post.id !== postId) }) }
  /** Thông báo kết quả duyệt; bỏ qua khi người nhận hoặc người duyệt không còn tài khoản. */
  notify(userId: string, actorId: string, kind: ReviewNotificationKind, targetId: string): void {
    if (!isReviewNotification(kind) || !targetId) return
    const users = new Set(this.users().map(user => user.id))
    if (!users.has(userId) || !users.has(actorId)) return
    this.change(s => this.notice(s, userId, actorId, kind, targetId))
  }
  resolveModerationReport(reportId: string) { return this.change(s=>{const before=s.reports.length;s.reports=s.reports.filter(report=>report.id!==reportId);return s.reports.length<before}) }
  canReadImage(user: string, key: string): boolean {
    const s = this.load()
    if (s.profiles.some(profile => imageKeyFromUrl(profile.avatar) === key && (profile.id === user || !this.suspended(profile.id)))) return true
    if (s.temporaryImages.some(x => x.ownerId === user && x.key === key)) return true
    if (s.posts.some(post => post.imageUrls.some(url => imageKeyFromUrl(url) === key) && this.visiblePost(s,post,user))) return true
    if (s.polls.some(poll => poll.imageOptions?.some(option => imageKeyFromUrl(option.imageUrl) === key) && this.visiblePoll(s,poll,user))) return true
    const own = this.db.prepare(`SELECT 1 FROM garments WHERE user_id = ? AND (front_original_key = ? OR front_processed_key = ? OR back_original_key = ? OR back_processed_key = ?)`).get(user,key,key,key,key)
    if (own || this.outfits.getPersonImage(user)?.imageKey === key || this.outfits.listTryOnResults(user).some(o => o.imageKey === key)) return true
    if (this.outfits.listPersonImageHistory(user).some(entry => entry.imageKey === key)) return true
    for (const u of this.users()) for (const o of this.outfits.listSavedOutfits(u.id)) if ((o.frontImageKey === key || o.backImageKey === key) && this.canViewOutfit(s,user,u.id,o.id)) return true
    return false
  }
  private sever(s: State, a: string, b: string) {
    delete s.history[historyKey(a,b)]
    delete s.history[historyKey(b,a)]
    s.friends = s.friends.filter(([x,y]) => !((x === a && y === b) || (x === b && y === a)))
    s.requests = s.requests.filter(r => !((r.from === a && r.to === b) || (r.from === b && r.to === a)))
    for (const g of s.groups) { if(g.ownerId === a) g.members=g.members.filter(id=>id!==b); if(g.ownerId===b) g.members=g.members.filter(id=>id!==a) }
    for (const p of s.polls) { if(p.ownerId===a){p.recipients=p.recipients.filter(id=>id!==b);delete p.votes[b]} if(p.ownerId===b){p.recipients=p.recipients.filter(id=>id!==a);delete p.votes[a]} }
  }
  act(user: string, action: string, body: Record<string, unknown>) {
    this.change(s => {
      this.seed(s)
      const me = s.profiles.find(p => p.id === user)!
      const target = typeof body.targetId === 'string' ? body.targetId : ''
      if (kocBlocked(action, body) && this.users().some(u => u.id === user && u.role === 'koc')) fail(KOC_DENIED, 403)
      const createdId = CREATE_ACTIONS.has(action) ? readClientId(body.clientId) : null
      const existing = createdId ? (action === 'post-create' ? s.posts : s.polls).find(item => item.id === createdId) : undefined
      if (existing) {
        if (existing.ownerId !== user) fail('Thao tác vừa được thực hiện. Vui lòng tải lại.', 409)
        return
      }
      if (action === 'settings') {
        const username = str(body.username,40).toLowerCase()
        if (!/^[a-z0-9_]{3,40}$/.test(username)) fail('Username cần 3–40 chữ thường, số hoặc dấu _.')
        if(s.profiles.some(p=>p.id!==user&&p.username===username)) fail('Username đã được sử dụng.',409)
        if (body.birthDate && !me.birthDate) { const d=str(body.birthDate,10); if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d||Date.parse(d)>Date.now()||Date.parse(d)<Date.parse('1900-01-01')) fail('Ngày sinh không hợp lệ.'); me.birthDate=d }
        const policy = body.invitePolicy
        if(policy!=='everyone'&&policy!=='known'&&policy!=='code') fail('Quyền lời mời không hợp lệ.')
        me.username=username
        if (body.avatar !== undefined) {
          const avatar = str(body.avatar, 500)
          if (avatar && !avatar.startsWith('/uploads/')) fail('Ảnh đại diện không hợp lệ.')
          me.avatar = avatar
        }
        me.invitePolicy=policy as SocialProfile['invitePolicy']
        if (body.defaultVisibility !== undefined) {
          if (body.defaultVisibility !== 'private' && body.defaultVisibility !== 'friends') fail('Quyền xem mặc định không hợp lệ.')
          // Mặc định mới chỉ áp cho bộ đồ lưu sau này: bộ cũ chưa chọn riêng thì ghi lại quyền xem đang có.
          if (body.defaultVisibility !== me.defaultVisibility) {
            const chosen = new Set(s.policies.map(p => p.outfitId))
            for (const outfit of this.outfits.listSavedOutfits(user)) if (!chosen.has(outfit.id)) s.policies.push({ ownerId:user, outfitId:outfit.id, visibility:me.defaultVisibility, groupIds:[], official:false })
          }
          me.defaultVisibility = body.defaultVisibility as SocialProfile['defaultVisibility']
        }
        if (body.profileVisibility !== undefined) me.profileVisibility = parseProfileVisibility(body.profileVisibility)
        if(this.restricted(me)&&me.invitePolicy==='everyone') me.invitePolicy='known'
      } else if(action==='rotate-invite') { me.inviteCode=randomBytes(24).toString('base64url')
      } else if(action==='request') {
        const other=s.profiles.find(p=>p.id===target); if(!other||target===user||this.blocked(s,user,target)) fail('Không thể gửi lời mời.')
        if(this.kocIds().has(target)) fail(KOC_NOT_FRIENDABLE,403)
        if(this.friend(s,user,target)) fail('Hai bạn đã kết bạn.')
        if(s.requests.some(r=>(r.from===user&&r.to===target)||(r.from===target&&r.to===user))) fail('Đã có lời mời đang chờ.')
        const validCode=body.inviteCode===other!.inviteCode
        const known=this.friends(s,user).some(id=>this.friend(s,target,id))
        if(!validCode&&(other!.invitePolicy==='code'||((this.restricted(other!)||other!.invitePolicy==='known')&&!known))) fail('Người này chỉ nhận lời mời có mã mời hoặc từ bạn chung.',403)
        if(s.notices.filter(n=>n.actor===user&&n.kind==='request'&&n.createdAt>Date.now()-86400000).length>=30) fail('Đã đạt giới hạn lời mời hôm nay.',429)
        const r={id:randomUUID(),from:user,to:target,createdAt:Date.now(),sharePast15d:body.sharePast15d===true};s.requests.push(r);this.notice(s,target,user,'request',r.id)
      } else if(action==='request-response') {
        const r=s.requests.find(r=>r.id===body.id); if(!r) fail('Lời mời không còn tồn tại.',404)
        if(body.decision==='cancel'){if(r!.from!==user)fail('Không có quyền.',403)}else{if(r!.to!==user)fail('Không có quyền.',403);if(body.decision!=='accept'&&body.decision!=='decline')fail('Thao tác không hợp lệ.')}
        if(body.decision==='accept'&&(this.kocIds().has(r!.from)||this.kocIds().has(r!.to))) fail(KOC_NOT_FRIENDABLE,403)
        if(body.decision==='accept'&&!this.blocked(s,r!.from,r!.to)) {
          s.friends.push([r!.from,r!.to])
          acceptHistory(s.history,r!.from,r!.to,r!.sharePast15d,body.sharePast15d)
        }
        s.requests=s.requests.filter(x=>x.id!==r!.id)
      } else if(action==='unfriend'||action==='block'||action==='unblock'||action==='report') {
        if(target===user||!s.profiles.some(p=>p.id===target))fail('Người dùng không hợp lệ.')
        if(action==='unfriend'||action==='block')this.sever(s,user,target)
        if(action==='block'&&!s.blocks.some(([a,b])=>a===user&&b===target))s.blocks.push([user,target])
        if(action==='unblock')s.blocks=s.blocks.filter(([a,b])=>!(a===user&&b===target))
        if(action==='report'){const reason=str(body.reason,1000);if(reason.length<5)fail('Mô tả báo cáo ít nhất 5 ký tự.');const content=Boolean(body.postId||body.pollId);this.hideReported(s,user,target,body);if(s.reports.some(r=>r.from===user&&r.target===target)){if(content)return;fail('Bạn đã báo cáo người này. Đội ngũ đang xem xét.',409)};s.reports.push({id:randomUUID(),from:user,target,reason,createdAt:Date.now()})}
      } else if(action==='group-save') {
        const name=str(body.name,60);if(!name)fail('Cần tên nhóm.')
        const members=[user,...ids(body.memberIds,1000).filter(id=>id!==user)];if(members.length>MAX_GROUP_MEMBERS)fail(GROUP_MEMBER_LIMIT_MESSAGE)
        if(members.some(id=>id!==user&&!this.friend(s,user,id)))fail('Chỉ thêm bạn bè vào nhóm.')
        const existing=s.groups.find(g=>g.id===body.id)
        if(body.id&&!existing)fail('Nhóm không còn tồn tại.',404)
        if(existing&&existing.ownerId!==user)fail('Chỉ chủ nhóm được chỉnh sửa.',403)
        // Ai không còn trong nhóm mà được thêm lại thì tính từ lần vào mới.
        const now=Date.now();const joinedAt=Object.fromEntries(members.map(id=>[id,existing?.members.includes(id)?existing.joinedAt?.[id]??0:now]))
        if(!existing&&s.groups.filter(g=>g.ownerId===user).length>=MAX_GROUPS_PER_OWNER)fail(GROUP_LIMIT_MESSAGE)
        if(existing)Object.assign(existing,{name,members,joinedAt});else s.groups.push({id:randomUUID(),ownerId:user,name,members,joinedAt})
      } else if(action==='group-leave') {
        const g=s.groups.find(g=>g.id===body.id&&g.members.includes(user));if(!g)fail('Nhóm không khả dụng.',404)
        // Owner leaving dissolves the group, revoking group-based sharing.
        if(g!.ownerId===user)s.groups=s.groups.filter(x=>x.id!==g!.id);else g!.members=g!.members.filter(id=>id!==user)
      } else if(action==='outfit-policy') {
        const outfitId=str(body.outfitId);if(!this.outfits.listSavedOutfits(user).some(o=>o.id===outfitId))fail('Không tìm thấy outfit.',404)
        const visibility=body.visibility;if(visibility!=='private'&&visibility!=='friends'&&visibility!=='groups')fail('Quyền xem không hợp lệ.')
        const groupIds=ids(body.groupIds??[]);if(groupIds.some(id=>!s.groups.some(g=>g.id===id&&g.members.includes(user))))fail('Nhóm không hợp lệ.')
        const old=s.policies.find(p=>p.outfitId===outfitId);s.policies=s.policies.filter(p=>p.outfitId!==outfitId)
        s.policies.push({ownerId:user,outfitId,visibility:visibility as OutfitPolicy['visibility'],groupIds,official:old?.official??false})
        if(visibility==='private') {
          s.polls=s.polls.filter(p=>!(p.ownerId===user&&p.outfitIds.includes(outfitId)))
          this.db.prepare('DELETE FROM public_poll_links WHERE owner=? AND (option_a=? OR option_b=?)').run(user,outfitId,outfitId)
        }
      } else if(action==='post-create') {
        const imageUrls=ids(body.imageUrls,3);if(!imageUrls.length||imageUrls.some(url=>!url.startsWith('/uploads/')))fail('Ảnh bài đăng không hợp lệ.')
        const visibility=body.visibility;if(visibility!=='private'&&visibility!=='friends'&&visibility!=='groups')fail('Quyền xem không hợp lệ.')
        const groupIds=ids(body.groupIds??[]);if(visibility==='groups'&&(!groupIds.length||groupIds.some(id=>!s.groups.some(group=>group.id===id&&group.members.includes(user)))))fail('Hãy chọn nhóm hợp lệ.')
        s.posts.push({id:createdId??randomUUID(),ownerId:user,caption:str(body.caption??'',500),imageUrls,visibility:visibility as SocialVisibility,groupIds,createdAt:Date.now()})
      } else if(action==='post-delete') {
        const post=s.posts.find(item=>item.id===body.id);if(!post)fail('Bài đăng không còn tồn tại.',404);if(post!.ownerId!==user)fail('Không có quyền xoá bài đăng.',403);s.posts=s.posts.filter(item=>item.id!==post!.id)
      } else if(action==='follow'||action==='unfollow') {
        const creator=this.person(s,target);if(target===user||!creator.creator||this.blocked(s,user,target))fail('Nhà sáng tạo không hợp lệ.',404)
        if(action==='follow'&&!s.follows.some(([follower,id])=>follower===user&&id===target))s.follows.push([user,target])
        if(action==='unfollow')s.follows=s.follows.filter(([follower,id])=>!(follower===user&&id===target))
      } else if(action==='image-poll-create') {
        this.checkPollLimits(s,user)
        const imageUrls=ids(body.imageUrls,3);if(imageUrls.length<2||imageUrls.some(url=>!url.startsWith('/uploads/')))fail('Chọn 2–3 ảnh để tạo bình chọn.')
        const hours=parsePollHours(body.hours)
        const visibility=body.visibility;if(visibility!=='friends'&&visibility!=='groups')fail('Quyền xem bình chọn không hợp lệ.');const groupIds=ids(body.groupIds??[]);if(visibility==='groups'&&(!groupIds.length||groupIds.some(id=>!s.groups.some(group=>group.id===id&&group.members.includes(user)))))fail('Hãy chọn nhóm hợp lệ.')
        const supplied=ids(body.recipientIds??[]);if(visibility==='friends'&&supplied.some(id=>!this.friend(s,user,id)))fail('Người nhận phải là bạn bè hiện tại.');const groupMembers=s.groups.filter(group=>groupIds.includes(group.id)&&group.members.includes(user)).flatMap(group=>group.members).filter(id=>id!==user);const publicFollowers=s.follows.filter(([,creator])=>creator===user).map(([follower])=>follower);const recipients=[...new Set(visibility==='public'?[...this.friends(s,user),...publicFollowers]:visibility==='groups'?groupMembers:supplied.length?supplied:this.friends(s,user))].filter(id=>!this.kocIds().has(id));if(!recipients.length)fail('Bình chọn cần ít nhất một người nhận được.')
        const toAllFriends=visibility==='friends'&&(!supplied.length||this.friends(s,user).every(id=>supplied.includes(id)))
        const options=imageUrls.map(imageUrl=>({id:randomUUID(),imageUrl}));const p:Poll={id:createdId??randomUUID(),ownerId:user,title:str(body.title,120)||'Mình nên chọn bộ nào?',outfitIds:options.map(option=>option.id),imageOptions:options,visibility:visibility as SocialVisibility,...(toAllFriends?{audience:'friends' as const}:{}),groupIds,recipients,votes:{},createdAt:Date.now(),expiresAt:Date.now()+hours*3600000,closed:false,winnerId:null,notified:false};s.polls.push(p);for(const id of recipients)this.notice(s,id,user,'poll',p.id)
      } else if(action==='poll-create') {
        this.checkPollLimits(s,user)
        const outfitIds=ids(body.outfitIds,3);if(outfitIds.length<2||outfitIds.some(id=>!this.outfits.listSavedOutfits(user).some(o=>o.id===id)))fail('Chọn 2–3 outfit của bạn.')
        const hours=parsePollHours(body.hours)
        const followers=s.follows.filter(([follower,creator])=>creator===user&&!this.blocked(s,user,follower)).map(([follower])=>follower)
        const resolved=resolvePollAudience(body,{friends:this.friends(s,user),followers,ids:value=>ids(value)});const {visibility,audience}=resolved
        const koc=this.kocIds();const recipients=resolved.recipients.filter(id=>!koc.has(id));if(!recipients.length)fail('Bình chọn cần ít nhất một người nhận được.')
        const p:Poll={id:createdId??randomUUID(),ownerId:user,title:str(body.title??'',120)||'Mình nên chọn bộ nào?',outfitIds,visibility,audience,groupIds:[],recipients,votes:{},createdAt:Date.now(),expiresAt:Date.now()+hours*3600000,closed:false,winnerId:null,notified:false};s.polls.push(p)
        for(const id of recipients)this.notice(s,id,user,'poll',p.id)
      } else if(action==='poll-audience') {
        const p=s.polls.find(item=>item.id===body.id&&item.ownerId===user);if(!p)return fail('Bình chọn không khả dụng.',404)
        if(p.closed||p.expiresAt<=Date.now())fail('Bình chọn đã kết thúc.',409)
        const followers=s.follows.filter(([follower,creator])=>creator===user&&!this.blocked(s,user,follower)).map(([follower])=>follower)
        const resolved=resolvePollAudience(body,{friends:this.friends(s,user),followers,ids:value=>ids(value)});const {visibility,audience}=resolved
        const koc=this.kocIds();const recipients=resolved.recipients.filter(id=>!koc.has(id));if(!recipients.length)fail('Bình chọn cần ít nhất một người nhận được.')
        const added=recipients.filter(id=>!p.recipients.includes(id))
        Object.assign(p,{recipients,visibility,audience,groupIds:[]})
        for(const id of added)this.notice(s,id,user,'poll',p.id)
      } else if(['vote','poll-close','poll-delete','poll-winner'].includes(action)) {
        const p=s.polls.find(p=>p.id===body.id&&this.visiblePoll(s,p,user));if(!p)fail('Bình chọn không khả dụng.',404)
        if(action==='vote') {
          if(p!.ownerId===user||!this.activeRecipients(s,p!).includes(user))fail('Bạn không nằm trong người nhận.',403)
          if(p!.closed||p!.expiresAt<=Date.now())fail('Bình chọn đã kết thúc.',409)
          const id=str(body.outfitId);if(!p!.outfitIds.includes(id))fail('Outfit không thuộc bình chọn.')
          p!.votes[user]=id
          if(!s.notices.some(n=>n.userId===p!.ownerId&&n.kind==='result'&&n.targetId===p!.id&&!n.read))this.notice(s,p!.ownerId,p!.ownerId,'result',p!.id)
        } else {
          if(p!.ownerId!==user)fail('Chỉ người tạo được thực hiện.',403)
          if(action==='poll-delete')s.polls=s.polls.filter(x=>x.id!==p!.id)
          if(action==='poll-close')p!.closed=true
          if(action==='poll-winner') {
            if(!p!.closed&&p!.expiresAt>Date.now())fail('Đóng bình chọn trước khi lưu outfit thắng.')
            const voters=this.activeRecipients(s,p!);const counts=p!.outfitIds.map(id=>({id,count:Object.entries(p!.votes).filter(([u,o])=>o===id&&voters.includes(u)).length}))
            const max=Math.max(...counts.map(c=>c.count));const id=str(body.outfitId)
            if(max===0||!counts.some(c=>c.id===id&&c.count===max))fail('Hãy chọn một outfit có nhiều phiếu nhất.')
            p!.winnerId=id;if(!p!.imageOptions?.length){const old=s.policies.find(x=>x.outfitId===id);if(old)old.official=true;else s.policies.push({ownerId:user,outfitId:id,visibility:'private',groupIds:[],official:true})}
          }
        }
        this.endExpired(s)
      } else if(action==='post-hide'||action==='post-unhide') {
        const post=s.posts.find(item=>item.id===body.id)
        s.hiddenPosts=(s.hiddenPosts??[]).filter(([owner,id])=>!(owner===user&&id===body.id))
        if(action==='post-hide'){if(!post||post.ownerId===user)fail('Bài đăng không còn tồn tại.',404);s.hiddenPosts.push([user,post!.id])}
      } else if(action==='notification-delete') {
        // Chỉ xoá thông báo của chính mình; không có id thì xoá hết.
        s.notices=s.notices.filter(n=>!(n.userId===user&&(!body.id||n.id===body.id)))
      } else if(action==='notification-read') {
        for(const n of s.notices)if(n.userId===user&&(!body.id||n.id===body.id))n.read=true
      } else fail('Thao tác không hợp lệ.')
      // Rời nhóm thì bộ đồ đã chia sẻ cho nhóm đó thôi chia sẻ, kể cả khi được thêm lại.
      for(const policy of s.policies)policy.groupIds=policy.groupIds.filter(id=>s.groups.some(g=>g.id===id&&g.members.includes(policy.ownerId)))
    })
    return this.snapshot(user)
  }
}

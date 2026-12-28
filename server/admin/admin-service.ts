import { randomUUID } from 'node:crypto'
import type { PublicUser } from '../auth/auth-store.js'
import { AuthError } from '../auth/auth-service.js'
import { runtimeConfig } from '../config/runtime-config.js'
import { hashAccountEmail } from './account-hash.js'
import type { AdminRepository } from './admin-repository.js'
import type { AdminAuditEntry, AdminUser, UserRole, UserStatus } from './types.js'
import { MAX_MANUAL_CREDITS } from '../credits/types.js'
import { SUBSCRIPTION_PLANS, isSubscriptionPlanId } from '../plans/catalog.js'
import type { ModerationReport, SocialService } from '../social/social-service.js'

/**
 * Postgres refused the profile because its auth.users row is gone: the access token is
 * still signed and unexpired (it is checked offline), but the account was deleted.
 */
const isDeletedAuthUser=(error:unknown)=>{
  const pgError=error as {code?:unknown;constraint?:unknown}|null
  return pgError?.code==='23503'&&pgError.constraint==='profiles_id_fkey'
}

const USER_PAGE_DEFAULT=50
const USER_PAGE_MAX=100
/** "nguyenvana@gmail.com" -> "ng•••@gmail.com". */
export const maskEmail=(email:string)=>{const at=email.indexOf('@');if(at<1)return email;return email.slice(0,Math.min(2,at))+'•••'+email.slice(at)}
const BOOTSTRAP_ADMIN_MESSAGE='Email này nằm trong ADMIN_EMAILS nên hệ thống sẽ tự cấp lại quyền quản trị. Hãy xoá email khỏi ADMIN_EMAILS và app_metadata.role trên Supabase, deploy lại rồi đổi quyền. Cần chặn ngay thì khoá tài khoản.'
const roles:UserRole[]=['user','koc','moderator','admin']
const statuses:UserStatus[]=['active','suspended']

type CachedUser={fingerprint:string;user:PublicUser;expiresAt:number}

export class AdminService{
  private readonly bootstrapAdmins:Set<string>
  // Short-lived cache of the database view of each authenticated user. Every API and
  // image request resolves the user, so this removes one query per request. Role and
  // suspension changes made on another instance take effect within the TTL.
  private readonly cache=new Map<string,CachedUser>()
  private readonly inflight=new Map<string,Promise<AdminUser>>()
  constructor(private readonly repository:AdminRepository,adminEmails:string[],private readonly cacheTtlMs=30_000,private readonly accountHashSecret=runtimeConfig.accountHashSecret){
    this.bootstrapAdmins=new Set(adminEmails.map(email=>email.trim().toLowerCase()).filter(Boolean))
  }
  async resolveAuthenticatedUser(user:PublicUser):Promise<PublicUser>{
    const fingerprint=`${user.email}|${user.displayName}|${user.role}|${user.hasPassword ?? ''}`
    const cached=this.cache.get(user.id)
    if(cached&&cached.fingerprint===fingerprint&&cached.expiresAt>Date.now()){
      if(cached.user.status==='suspended')throw new AuthError(403,'Tài khoản đã bị tạm khoá. Vui lòng liên hệ quản trị viên.')
      return cached.user
    }
    // app_metadata is controlled by the trusted Supabase side. Email alone must never
    // elevate a newly registered account, especially when email confirmation is disabled.
    const trustedBootstrap=user.role==='admin'&&this.bootstrapAdmins.has(user.email.toLowerCase())
    // Mở app bắn 5–6 request song song; khi cache hết hạn, chúng dùng chung một lần đồng bộ
    // thay vì mỗi request một câu INSERT … ON CONFLICT (đo tải: giảm ~3 lần số câu này).
    const inflightKey=`${user.id}|${fingerprint}`
    let pending=this.inflight.get(inflightKey)
    if(!pending){
      pending=Promise.resolve(this.repository.syncUser(user,trustedBootstrap,this.accountHash(user.email))).finally(()=>this.inflight.delete(inflightKey))
      this.inflight.set(inflightKey,pending)
    }
    // A 401 (not a 500) lets the app drop the stale session and return to sign-in.
    const resolved=await pending.catch((error:unknown)=>{
      if(isDeletedAuthUser(error))throw new AuthError(401,'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.')
      throw error
    })
    const result:PublicUser={id:resolved.id,email:resolved.email,displayName:resolved.displayName,createdAt:resolved.createdAt,role:resolved.role,status:resolved.status,...(user.hasPassword===undefined?{}:{hasPassword:user.hasPassword})}
    if(this.cacheTtlMs>0){
      if(this.cache.size>=20_000)this.cache.delete(this.cache.keys().next().value as string)
      this.cache.delete(user.id)
      this.cache.set(user.id,{fingerprint,user:result,expiresAt:Date.now()+this.cacheTtlMs})
    }
    if(resolved.status==='suspended')throw new AuthError(403,'Tài khoản đã bị tạm khoá. Vui lòng liên hệ quản trị viên.')
    return result
  }
  private accountHash(email:string){return this.accountHashSecret?hashAccountEmail(email,this.accountHashSecret)??undefined:undefined}
  /** Gọi trước khi xoá tài khoản: xoá rồi đăng ký lại cùng email không được thêm 5 lượt miễn phí mới. */
  async rememberDeletedAccount(user:PublicUser):Promise<void>{
    const emailHash=this.accountHash(user.email)
    if(emailHash)await this.repository.rememberDeletedAccount(user.id,emailHash)
  }
  /**
   * Gọi khi tài khoản xin đổi email: đổi email rồi đăng ký lại bằng email cũ không được thêm 5 lượt mới.
   * Ghi cả khi việc đổi chưa được xác nhận cũng vô hại: xoá tài khoản sẽ ghi đè bằng số lượt thật.
   */
  async rememberReleasedEmail(user:PublicUser):Promise<void>{
    const emailHash=this.accountHash(user.email)
    if(emailHash)await this.repository.rememberReleasedEmail(emailHash)
  }
  /** Gọi trước khi xoá tài khoản: các dòng trỏ tới ảnh sẽ bị xoá theo. */
  async queueAccountImages(keys:Iterable<string>):Promise<void>{await this.repository.queueAccountImages([...new Set(keys)])}
  /** Drops the cached view of a user after a change made through this instance. */
  invalidateUser(userId:string){this.cache.delete(userId)}
  private canRead(user:PublicUser){if(user.role!=='admin'&&user.role!=='moderator')throw new AuthError(403,'Bạn không có quyền truy cập khu vực quản trị.')}
  private requireAdmin(user:PublicUser){if(user.role!=='admin')throw new AuthError(403,'Chỉ quản trị viên được thực hiện thao tác này.')}
  async summary(actor:PublicUser){this.canRead(actor);return this.repository.summary()}
  /**
   * Danh sách người dùng theo trang (T15).
   * Moderator chỉ thấy email đã che bớt; email đầy đủ chỉ dành cho admin. Tìm một phần email sẽ dò ra
   * phần bị che, nên moderator chỉ tìm được theo tên hoặc đúng toàn bộ email.
   */
  async users(actor:PublicUser,query:{search?:string;role?:string;status?:string;limit?:unknown;offset?:unknown}){
    this.canRead(actor)
    const role=query.role&&roles.includes(query.role as UserRole)?query.role as UserRole:undefined
    const status=query.status&&statuses.includes(query.status as UserStatus)?query.status as UserStatus:undefined
    const limitValue=Number(query.limit??USER_PAGE_DEFAULT)
    const limit=Number.isInteger(limitValue)&&limitValue>=1?Math.min(limitValue,USER_PAGE_MAX):USER_PAGE_DEFAULT
    const offsetValue=Number(query.offset??0)
    const offset=Number.isInteger(offsetValue)&&offsetValue>=0?Math.min(offsetValue,100_000):0
    const users=await this.repository.listUsers({search:query.search?.trim().slice(0,100),exactEmail:actor.role!=='admin',role,status,limit,offset})
    return actor.role==='admin'?users:users.map(user=>({...user,email:maskEmail(user.email)}))
  }
  async audit(actor:PublicUser){this.requireAdmin(actor);return this.repository.listAudit(100)}
  async updateUser(actor:PublicUser,targetId:string,input:{role?:unknown;status?:unknown;creditBalance?:unknown;subscriptionPlan?:unknown;kocTrusted?:unknown}):Promise<AdminUser>{
    this.requireAdmin(actor)
    const role=input.role===undefined?undefined:roles.includes(input.role as UserRole)?input.role as UserRole:null
    const status=input.status===undefined?undefined:statuses.includes(input.status as UserStatus)?input.status as UserStatus:null
    const creditBalance=input.creditBalance===undefined?undefined:typeof input.creditBalance==='number'&&Number.isSafeInteger(input.creditBalance)&&input.creditBalance>=0&&input.creditBalance<=MAX_MANUAL_CREDITS?input.creditBalance:null
    const subscriptionPlan=input.subscriptionPlan===undefined?undefined:isSubscriptionPlanId(input.subscriptionPlan)?input.subscriptionPlan:null
    const kocTrusted=input.kocTrusted===undefined?undefined:typeof input.kocTrusted==='boolean'?input.kocTrusted:null
    if(actor.id===targetId&&(role!==undefined||status!==undefined))throw new AuthError(400,'Không thể tự thay đổi quyền hoặc trạng thái của chính mình.')
    if(role===null||status===null||creditBalance===null||subscriptionPlan===null||kocTrusted===null||(role===undefined&&status===undefined&&creditBalance===undefined&&subscriptionPlan===undefined&&kocTrusted===undefined))throw new AuthError(400,'Thay đổi người dùng không hợp lệ.')
    const before=await this.repository.getUser(targetId)
    if(!before)throw new AuthError(404,'Không tìm thấy người dùng.')
    if(creditBalance!==undefined&&before.role==='admin')throw new AuthError(400,'Tài khoản admin có lượt tạo ảnh không giới hạn.')
    if(kocTrusted===true&&(role??before.role)!=='koc')throw new AuthError(400,'Chỉ tài khoản KOL/KOC mới được đánh dấu tin cậy.')
    if(before.role==='admin'&&(role&&role!=='admin'||status==='suspended')&&await this.repository.countAdmins()<=1)throw new AuthError(409,'Hệ thống phải còn ít nhất một quản trị viên đang hoạt động.')
    if(before.role==='admin'&&role&&role!=='admin'&&this.bootstrapAdmins.has(before.email.toLowerCase()))throw new AuthError(409,BOOTSTRAP_ADMIN_MESSAGE)
    const planCredits=subscriptionPlan===undefined?undefined:SUBSCRIPTION_PLANS[subscriptionPlan].entitlements.imageCredits
    const updated=await this.repository.updateUser(targetId,{role:role??undefined,status:status??undefined,creditBalance:creditBalance??planCredits,subscriptionPlan:subscriptionPlan??undefined,kocTrusted},actor.id)
    if(!updated)throw new AuthError(404,'Không tìm thấy người dùng.')
    this.invalidateUser(targetId)
    const now=new Date().toISOString()
    const entries:AdminAuditEntry[]=[]
    if(role&&role!==before.role)entries.push({id:randomUUID(),actorId:actor.id,actorEmail:actor.email,action:'user.role_changed',targetId,details:{from:before.role,to:role},createdAt:now})
    if(status&&status!==before.status)entries.push({id:randomUUID(),actorId:actor.id,actorEmail:actor.email,action:'user.status_changed',targetId,details:{from:before.status,to:status},createdAt:now})
    if(creditBalance!==undefined&&creditBalance!==before.creditBalance)entries.push({id:randomUUID(),actorId:actor.id,actorEmail:actor.email,action:'user.credits_changed',targetId,details:{from:String(before.creditBalance),to:String(creditBalance)},createdAt:now})
    if(subscriptionPlan!==undefined&&subscriptionPlan!==before.subscriptionPlan)entries.push({id:randomUUID(),actorId:actor.id,actorEmail:actor.email,action:'user.plan_changed',targetId,details:{from:before.subscriptionPlan,to:subscriptionPlan},createdAt:now})
    if(kocTrusted!==undefined&&kocTrusted!==before.kocTrusted)entries.push({id:randomUUID(),actorId:actor.id,actorEmail:actor.email,action:'user.koc_trust_changed',targetId,details:{from:String(before.kocTrusted),to:String(kocTrusted)},createdAt:now})
    for(const entry of entries)await this.repository.addAudit(entry)
    return updated
  }
  /** Ghi một dòng nhật ký quản trị cho thao tác ở module khác (duyệt bài KOC, duyệt sản phẩm). */
  async recordAudit(actor:PublicUser,action:AdminAuditEntry['action'],targetId:string,details:Record<string,string>):Promise<void>{
    await this.repository.addAudit({id:randomUUID(),actorId:actor.id,actorEmail:actor.email,action,targetId,details,createdAt:new Date().toISOString()})
  }
  /** "KOC tin cậy": chỉ đúng khi tài khoản đang là KOC và được admin đánh dấu. Đọc thẳng từ CSDL, không qua cache. */
  async isKocTrusted(userId:string):Promise<boolean>{
    const user=await this.repository.getUser(userId)
    return user?.role==='koc'&&user.kocTrusted===true
  }
  /** Báo cáo mà người này được xem và xử lý: báo cáo về admin/moderator (gồm cả chính họ) chỉ dành cho admin. */
  async moderationReports(actor:PublicUser,social:Pick<SocialService,'moderationReports'>):Promise<ModerationReport[]>{
    this.canRead(actor)
    const reports=await social.moderationReports()
    if(actor.role==='admin'||!reports.length)return reports
    const staff=new Set([actor.id,...await this.repository.staffIds()])
    return reports.filter(report=>!staff.has(report.target))
  }
  /**
   * Resolves or dismisses a user report, optionally taking down the reported content
   * (moderators and admins) or suspending the account (admins only, content included).
   * Every step is written to the audit log.
   */
  async moderate(actor:PublicUser,social:Pick<SocialService,'moderationReports'|'resolveModerationReport'|'takeDownReported'>,reportId:string,input:{status?:unknown;note?:unknown;hidePosts?:unknown;suspend?:unknown}){
    this.canRead(actor)
    const status=input.status===undefined?'resolved':input.status==='resolved'||input.status==='dismissed'?input.status:null
    if(!status)throw new AuthError(400,'Trạng thái xử lý không hợp lệ.')
    const note=typeof input.note==='string'?input.note.trim().slice(0,500):undefined
    const hidePosts=input.hidePosts===true
    const suspend=input.suspend===true
    if(status==='dismissed'&&(hidePosts||suspend))throw new AuthError(400,'Báo cáo bị bỏ qua không thể kèm biện pháp xử lý.')
    if(suspend)this.requireAdmin(actor)
    const report=(await this.moderationReports(actor,social)).find(item=>item.id===reportId)
    if(!report)throw new AuthError(404,'Báo cáo không còn tồn tại.')
    const now=new Date().toISOString()
    const audit=(action:AdminAuditEntry['action'],details:Record<string,string>)=>this.repository.addAudit({id:randomUUID(),actorId:actor.id,actorEmail:actor.email,action,targetId:report.target,details,createdAt:now})
    if(suspend)await this.updateUser(actor,report.target,{status:'suspended'})
    if(hidePosts||suspend){
      if(!social.takeDownReported)throw new AuthError(501,'Chưa hỗ trợ gỡ nội dung.')
      const removed=await social.takeDownReported(reportId)
      if(!removed)throw new AuthError(404,'Báo cáo không còn tồn tại.')
      await audit('user.posts_hidden',{from:'visible',to:`hidden (${removed.postsHidden})`,reportId,pollEnded:String(removed.pollEnded),avatarCleared:String(removed.avatarCleared),linksRevoked:String(removed.linksRevoked)})
    }
    const resolved=await social.resolveModerationReport(reportId,{status,note,actorId:actor.id})
    if(!resolved)throw new AuthError(404,'Báo cáo không còn tồn tại.')
    await audit(status==='dismissed'?'report.dismissed':'report.resolved',{from:'open',to:status,reportId,...(note?{note}:{})})
  }
  close(){return this.repository.close()}
}

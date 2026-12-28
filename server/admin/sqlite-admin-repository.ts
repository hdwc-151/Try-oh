import Database from 'better-sqlite3'
import type { PublicUser } from '../auth/auth-store.js'
import { DEFAULT_IMAGE_CREDITS } from '../credits/types.js'
import type { AdminRepository } from './admin-repository.js'
import type { AdminAuditEntry, AdminSummary, AdminUser, SubscriptionPlanId, UserRole, UserStatus } from './types.js'

type UserRow = { id:string;email:string;display_name:string;role:string;status:string;credit_balance:number;subscription_plan:SubscriptionPlanId;created_at:string;last_seen_at:string|null;koc_trusted:number|null }
type AuditRow = { id:string;actor_id:string;actor_email:string;action:AdminAuditEntry['action'];target_id:string;details:string;created_at:string }
const RETENTION_MONTHS=12
const CREATE_LEDGER='CREATE TABLE IF NOT EXISTS credit_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT,user_id TEXT NOT NULL,delta INTEGER NOT NULL,balance_after INTEGER NOT NULL,event_type TEXT NOT NULL,payment_order_id TEXT,created_at TEXT NOT NULL)'
const fromUserRow=(row:UserRow):AdminUser=>({id:row.id,email:row.email,displayName:row.display_name,role:row.role as UserRole,status:row.status as UserStatus,creditBalance:row.credit_balance,subscriptionPlan:row.subscription_plan,createdAt:row.created_at,lastSeenAt:row.last_seen_at,kocTrusted:row.koc_trusted===1})

export class SqliteAdminRepository implements AdminRepository {
  private readonly database:Database.Database
  constructor(databasePath:string){
    this.database=new Database(databasePath)
    this.database.pragma('journal_mode = WAL')
    const columns=this.database.pragma('table_info(users)') as Array<{name:string}>
    if(!columns.some(column=>column.name==='role'))this.database.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'")
    if(!columns.some(column=>column.name==='status'))this.database.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'")
    if(!columns.some(column=>column.name==='last_seen_at'))this.database.exec('ALTER TABLE users ADD COLUMN last_seen_at TEXT')
    if(!columns.some(column=>column.name==='credit_balance'))this.database.exec('ALTER TABLE users ADD COLUMN credit_balance INTEGER NOT NULL DEFAULT 10')
    if(!columns.some(column=>column.name==='subscription_plan'))this.database.exec("ALTER TABLE users ADD COLUMN subscription_plan TEXT NOT NULL DEFAULT 'free'")
    if(!columns.some(column=>column.name==='subscription_expires_at'))this.database.exec('ALTER TABLE users ADD COLUMN subscription_expires_at TEXT')
    // "KOC tin cậy" (tương đương profiles.koc_trusted của migration 029).
    if(!columns.some(column=>column.name==='koc_trusted'))this.database.exec('ALTER TABLE users ADD COLUMN koc_trusted INTEGER NOT NULL DEFAULT 0')
    this.database.exec("CREATE TABLE IF NOT EXISTS admin_audit_logs (id TEXT PRIMARY KEY,actor_id TEXT NOT NULL,actor_email TEXT NOT NULL,action TEXT NOT NULL,target_id TEXT NOT NULL,details TEXT NOT NULL,created_at TEXT NOT NULL);CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs(created_at DESC)")
    this.database.exec('CREATE TABLE IF NOT EXISTS deleted_account_credits (email_hash TEXT PRIMARY KEY,credits_left INTEGER NOT NULL,deleted_at TEXT NOT NULL)')
  }
  syncUser(user:PublicUser,bootstrapAdmin:boolean,emailHash?:string):AdminUser{
    if(emailHash!==undefined)this.claimDeletedAccountCredits(user.id,emailHash)
    this.database.prepare("UPDATE users SET email=?,display_name=?,last_seen_at=?,role=CASE WHEN ?=1 THEN 'admin' ELSE role END WHERE id=?").run(user.email,user.displayName,new Date().toISOString(),bootstrapAdmin?1:0,user.id)
    const current=this.getUser(user.id);if(!current)throw new Error('Không thể đồng bộ người dùng admin.');return current
  }
  private claimDeletedAccountCredits(userId:string,emailHash:string):void{
    this.database.transaction(()=>{
      const profile=this.database.prepare('SELECT credit_balance,created_at FROM users WHERE id=? AND last_seen_at IS NULL').get(userId) as {credit_balance:number;created_at:string}|undefined
      if(!profile)return
      this.purgeDeletedAccounts()
      const kept=this.database.prepare('SELECT credits_left FROM deleted_account_credits WHERE email_hash=? AND deleted_at<=?').get(emailHash,profile.created_at) as {credits_left:number}|undefined
      if(!kept)return
      const balance=Math.max(0,profile.credit_balance-Math.max(0,DEFAULT_IMAGE_CREDITS-kept.credits_left))
      this.database.prepare('UPDATE deleted_account_credits SET credits_left=0 WHERE email_hash=?').run(emailHash)
      if(balance===profile.credit_balance)return
      this.database.prepare('UPDATE users SET credit_balance=? WHERE id=?').run(balance,userId)
      this.database.exec(CREATE_LEDGER)
      this.database.prepare("INSERT INTO credit_ledger(user_id,delta,balance_after,event_type,created_at) VALUES(?,?,?,'account_recreated',?)").run(userId,balance-profile.credit_balance,balance,new Date().toISOString())
    })()
  }
  private purgeDeletedAccounts():void{
    const oldest=new Date()
    oldest.setMonth(oldest.getMonth()-RETENTION_MONTHS)
    this.database.prepare('DELETE FROM deleted_account_credits WHERE deleted_at<?').run(oldest.toISOString())
  }
  rememberDeletedAccount(userId:string,emailHash:string):void{
    this.purgeDeletedAccounts()
    this.database.exec(CREATE_LEDGER)
    this.database.prepare(`INSERT INTO deleted_account_credits(email_hash,credits_left,deleted_at)
      SELECT ?,min(?,u.credit_balance,coalesce((
        SELECT l.balance_after-l.delta FROM credit_ledger l
        WHERE l.user_id=u.id AND l.event_type='subscription_granted' ORDER BY l.id LIMIT 1
      ),?)),? FROM users u WHERE u.id=?
      ON CONFLICT(email_hash) DO UPDATE SET credits_left=excluded.credits_left,deleted_at=excluded.deleted_at`).run(emailHash,DEFAULT_IMAGE_CREDITS,DEFAULT_IMAGE_CREDITS,new Date().toISOString(),userId)
  }
  rememberReleasedEmail(emailHash:string):void{
    this.purgeDeletedAccounts()
    this.database.prepare('INSERT INTO deleted_account_credits(email_hash,credits_left,deleted_at) VALUES(?,0,?) ON CONFLICT(email_hash) DO UPDATE SET credits_left=0,deleted_at=excluded.deleted_at').run(emailHash,new Date().toISOString())
  }
  /** Không có hàng đợi bền: SQLite không cascade, các dòng ảnh còn nguyên cho tới khi dọn xong. */
  queueAccountImages():void{}
  staffIds():string[]{return (this.database.prepare("SELECT id FROM users WHERE role IN ('admin','moderator')").all() as Array<{id:string}>).map(row=>row.id)}
  listUsers(query:{search?:string;exactEmail?:boolean;role?:UserRole;status?:UserStatus;limit?:number;offset?:number}):AdminUser[]{
    const clauses:string[]=[],params:string[]=[]
    if(query.search){const search=query.search.toLowerCase();clauses.push('(lower(display_name) LIKE ? OR lower(email) '+(query.exactEmail?'=':'LIKE')+' ?)');params.push('%'+search+'%',query.exactEmail?search:'%'+search+'%')}
    if(query.role){clauses.push('role=?');params.push(query.role)}
    if(query.status){clauses.push('status=?');params.push(query.status)}
    const sql='SELECT id,email,display_name,role,status,credit_balance,subscription_plan,created_at,last_seen_at,koc_trusted FROM users '+(clauses.length?'WHERE '+clauses.join(' AND '):'')+' ORDER BY created_at DESC, id LIMIT '+(query.limit??200)+' OFFSET '+(query.offset??0)
    return (this.database.prepare(sql).all(...params) as UserRow[]).map(fromUserRow)
  }
  getUser(id:string):AdminUser|null{const row=this.database.prepare('SELECT id,email,display_name,role,status,credit_balance,subscription_plan,created_at,last_seen_at,koc_trusted FROM users WHERE id=?').get(id) as UserRow|undefined;return row?fromUserRow(row):null}
  updateUser(id:string,changes:{role?:UserRole;status?:UserStatus;creditBalance?:number;subscriptionPlan?:SubscriptionPlanId;kocTrusted?:boolean}):AdminUser|null{
    return this.database.transaction(()=>{
      const before=this.database.prepare('SELECT credit_balance FROM users WHERE id=?').get(id) as {credit_balance:number}|undefined
      if(!before)return null
      this.database.prepare('UPDATE users SET role=COALESCE(?,role),status=COALESCE(?,status),credit_balance=COALESCE(?,credit_balance),subscription_plan=COALESCE(?,subscription_plan),subscription_expires_at=CASE WHEN ? IS NULL THEN subscription_expires_at ELSE NULL END,koc_trusted=COALESCE(?,koc_trusted) WHERE id=?').run(changes.role??null,changes.status??null,changes.creditBalance??null,changes.subscriptionPlan??null,changes.subscriptionPlan??null,changes.kocTrusted===undefined?null:changes.kocTrusted?1:0,id)
      const after=this.getUser(id)
      const delta=after?after.creditBalance-before.credit_balance:0
      if(after&&delta!==0){
        this.database.exec(CREATE_LEDGER)
        this.database.prepare("INSERT INTO credit_ledger(user_id,delta,balance_after,event_type,created_at) VALUES(?,?,?,'admin_adjustment',?)").run(id,delta,after.creditBalance,new Date().toISOString())
      }
      return after
    })()
  }
  countAdmins():number{return (this.database.prepare("SELECT count(*) AS count FROM users WHERE role='admin' AND status='active'").get() as {count:number}).count}
  summary():AdminSummary{const rows=this.database.prepare('SELECT role,status,count(*) AS count FROM users GROUP BY role,status').all() as Array<{role:UserRole;status:UserStatus;count:number}>;const count=(fn:(row:typeof rows[number])=>boolean)=>rows.filter(fn).reduce((sum,row)=>sum+row.count,0);return{users:count(()=>true),activeUsers:count(row=>row.status==='active'),suspendedUsers:count(row=>row.status==='suspended'),kocUsers:count(row=>row.role==='koc'),moderators:count(row=>row.role==='moderator'),admins:count(row=>row.role==='admin')}}
  addAudit(entry:AdminAuditEntry):void{this.database.prepare('INSERT INTO admin_audit_logs VALUES (?,?,?,?,?,?,?)').run(entry.id,entry.actorId,entry.actorEmail,entry.action,entry.targetId,JSON.stringify(entry.details),entry.createdAt)}
  listAudit(limit:number):AdminAuditEntry[]{return(this.database.prepare('SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT ?').all(limit) as AuditRow[]).map(row=>({id:row.id,actorId:row.actor_id,actorEmail:row.actor_email,action:row.action,targetId:row.target_id,details:JSON.parse(row.details) as Record<string,string>,createdAt:row.created_at}))}
  close():void{this.database.close()}
}

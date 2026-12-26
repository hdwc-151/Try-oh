import type { PublicUser } from '../auth/auth-store.js'
import { DEFAULT_IMAGE_CREDITS } from '../credits/types.js'
import { withTransaction, type PostgresPool } from '../storage/postgres.js'
import type { AdminRepository } from './admin-repository.js'
import type { AdminAuditEntry, AdminSummary, AdminUser, SubscriptionPlanId, UserRole, UserStatus } from './types.js'

const IMAGE_CLEANUP_DELAY_MINUTES=10
type UserRow={id:string;email:string;display_name:string;role:UserRole;status:UserStatus;credit_balance:number;subscription_plan:SubscriptionPlanId;created_at:Date|string;last_seen_at:Date|string|null;koc_trusted:boolean}
const fromRow=(row:UserRow):AdminUser=>({id:row.id,email:row.email,displayName:row.display_name,role:row.role,status:row.status,creditBalance:row.credit_balance,subscriptionPlan:row.subscription_plan,createdAt:new Date(row.created_at).toISOString(),lastSeenAt:row.last_seen_at?new Date(row.last_seen_at).toISOString():null,kocTrusted:row.koc_trusted===true})

export class PostgresAdminRepository implements AdminRepository{
  constructor(private readonly pool:PostgresPool){}
  async syncUser(user:PublicUser,bootstrapAdmin:boolean,emailHash?:string):Promise<AdminUser>{
    const synced=await this.syncProfile(user,bootstrapAdmin,emailHash!==undefined)
    if(emailHash===undefined||synced.lastSeenAt)return synced
    try{await this.claimDeletedAccountCredits(user.id,emailHash)}
    catch(error){console.error('[admin] Không áp dụng được số lượt của tài khoản đã xoá:',error instanceof Error?error.message:'unknown')}
    return this.syncProfile(user,bootstrapAdmin,false)
  }
  /** `holdFirstSeen`: hồ sơ chưa từng hoạt động giữ last_seen_at = NULL để claimDeletedAccountCredits xử lý trước. */
  private async syncProfile(user:PublicUser,bootstrapAdmin:boolean,holdFirstSeen:boolean):Promise<AdminUser>{const result=await this.pool.query<UserRow>(`WITH synced AS (
    INSERT INTO profiles(id,email,display_name,created_at,role,status,last_seen_at)
    VALUES($1,$2,$3,$4,$5,'active',CASE WHEN $7::boolean THEN NULL ELSE now() END)
    -- email and display_name of an existing profile are kept in sync by the
    -- auth.users triggers (migration 036). They are not copied from the access
    -- token here: a token issued before a rename still carries the old name for
    -- up to an hour and would keep writing it back over the new one.
    ON CONFLICT(id) DO UPDATE SET
      last_seen_at=CASE WHEN profiles.last_seen_at IS NULL OR profiles.last_seen_at < now()-interval '10 minutes' THEN now() ELSE profiles.last_seen_at END,
      role=CASE WHEN $6 THEN 'admin' ELSE profiles.role END
    WHERE (NOT $7::boolean OR profiles.last_seen_at IS NOT NULL)
      AND (profiles.last_seen_at IS NULL
       OR profiles.last_seen_at < now()-interval '10 minutes'
       OR ($6 AND profiles.role <> 'admin'))
    RETURNING id,email,display_name,role,status,credit_balance,subscription_plan,created_at,last_seen_at,koc_trusted
  )
  SELECT * FROM synced
  UNION ALL
  SELECT id,email,display_name,role,status,credit_balance,subscription_plan,created_at,last_seen_at,koc_trusted FROM profiles
  WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM synced)
  LIMIT 1`,[user.id,user.email,user.displayName,user.createdAt,bootstrapAdmin?'admin':user.role,bootstrapAdmin,holdFirstSeen]);return fromRow(result.rows[0]!)}
  private claimDeletedAccountCredits(userId:string,emailHash:string):Promise<void>{
    return withTransaction(this.pool,async client=>{
      const profile=await client.query<{credit_balance:number}>('SELECT credit_balance FROM profiles WHERE id=$1 AND last_seen_at IS NULL FOR UPDATE',[userId])
      const current=profile.rows[0]?.credit_balance
      if(current===undefined)return
      await client.query("DELETE FROM deleted_account_credits WHERE deleted_at < now()-interval '12 months'")
      const kept=await client.query<{credits_left:number}>('SELECT d.credits_left FROM deleted_account_credits d JOIN profiles p ON p.id=$2 WHERE d.email_hash=$1 AND d.deleted_at<=p.created_at FOR UPDATE OF d',[emailHash,userId])
      const left=kept.rows[0]?.credits_left
      const balance=left===undefined?current:Math.max(0,current-Math.max(0,DEFAULT_IMAGE_CREDITS-left))
      await client.query('UPDATE profiles SET last_seen_at=now(),credit_balance=$2 WHERE id=$1',[userId,balance])
      if(left===undefined)return
      await client.query('UPDATE deleted_account_credits SET credits_left=0 WHERE email_hash=$1',[emailHash])
      if(balance!==current)await client.query("INSERT INTO credit_ledger(user_id,delta,balance_after,event_type) VALUES($1,$2,$3,'account_recreated')",[userId,balance-current,balance])
    })
  }
  async rememberDeletedAccount(userId:string,emailHash:string):Promise<void>{
    await this.pool.query("DELETE FROM deleted_account_credits WHERE deleted_at < now()-interval '12 months'")
    // Gói trả phí cộng chung vào một số dư: phần miễn phí còn lại không vượt số dư trước lần mua đầu tiên.
    await this.pool.query(`INSERT INTO deleted_account_credits(email_hash,credits_left)
      SELECT $2,least($3::int,p.credit_balance,coalesce((
        SELECT l.balance_after-l.delta FROM credit_ledger l
        WHERE l.user_id=p.id AND l.event_type='subscription_granted' ORDER BY l.id LIMIT 1
      ),$3::int))
      FROM profiles p WHERE p.id=$1
      ON CONFLICT(email_hash) DO UPDATE SET credits_left=EXCLUDED.credits_left,deleted_at=now()`,[userId,emailHash,DEFAULT_IMAGE_CREDITS])
  }
  async rememberReleasedEmail(emailHash:string):Promise<void>{
    await this.pool.query("DELETE FROM deleted_account_credits WHERE deleted_at < now()-interval '12 months'")
    await this.pool.query('INSERT INTO deleted_account_credits(email_hash,credits_left) VALUES($1,0) ON CONFLICT(email_hash) DO UPDATE SET credits_left=0,deleted_at=now()',[emailHash])
  }
  async queueAccountImages(keys:string[]):Promise<void>{
    if(!keys.length)return
    await this.pool.query(`INSERT INTO storage_cleanup_queue(image_key,reason,next_attempt_at)
      SELECT unnest($1::text[]),'account_deleted'::text,now()+make_interval(mins=>$2::int)
      ON CONFLICT(image_key) DO UPDATE SET attempts=0,next_attempt_at=EXCLUDED.next_attempt_at`,[keys,IMAGE_CLEANUP_DELAY_MINUTES])
  }
  async staffIds():Promise<string[]>{const result=await this.pool.query<{id:string}>("SELECT id FROM profiles WHERE role IN ('admin','moderator')");return result.rows.map(row=>row.id)}
  async listUsers(query:{search?:string;exactEmail?:boolean;role?:UserRole;status?:UserStatus;limit?:number;offset?:number}):Promise<AdminUser[]>{const values:string[]=[],clauses:string[]=[];if(query.search){const search=query.search.toLowerCase();values.push('%'+search+'%',query.exactEmail?search:'%'+search+'%');clauses.push('(lower(display_name) LIKE $'+(values.length-1)+' OR lower(email) '+(query.exactEmail?'=':'LIKE')+' $'+values.length+')')}if(query.role){values.push(query.role);clauses.push('role=$'+values.length)}if(query.status){values.push(query.status);clauses.push('status=$'+values.length)}const sql='SELECT id,email,display_name,role,status,credit_balance,subscription_plan,created_at,last_seen_at,koc_trusted FROM profiles '+(clauses.length?'WHERE '+clauses.join(' AND '):'')+' ORDER BY created_at DESC, id LIMIT '+(query.limit??200)+' OFFSET '+(query.offset??0);const result=await this.pool.query<UserRow>(sql,values);return result.rows.map(fromRow)}
  async getUser(id:string):Promise<AdminUser|null>{const result=await this.pool.query<UserRow>('SELECT id,email,display_name,role,status,credit_balance,subscription_plan,created_at,last_seen_at,koc_trusted FROM profiles WHERE id=$1',[id]);return result.rows[0]?fromRow(result.rows[0]):null}
  async updateUser(id:string,changes:{role?:UserRole;status?:UserStatus;creditBalance?:number;subscriptionPlan?:SubscriptionPlanId;kocTrusted?:boolean},actorId?:string):Promise<AdminUser|null>{
    // Credit changes are recorded as a ledger delta in the same transaction, so the
    // balance is never silently overwritten without an auditable entry.
    return withTransaction(this.pool,async client=>{
      const before=await client.query<{credit_balance:number}>('SELECT credit_balance FROM profiles WHERE id=$1 FOR UPDATE',[id])
      if(!before.rows[0])return null
      const result=await client.query<UserRow>('UPDATE profiles SET role=COALESCE($2,role),status=COALESCE($3,status),credit_balance=COALESCE($4,credit_balance),subscription_plan=COALESCE($5,subscription_plan),subscription_expires_at=CASE WHEN $5::text IS NULL THEN subscription_expires_at ELSE NULL END,koc_trusted=COALESCE($6,koc_trusted) WHERE id=$1 RETURNING id,email,display_name,role,status,credit_balance,subscription_plan,created_at,last_seen_at,koc_trusted',[id,changes.role??null,changes.status??null,changes.creditBalance??null,changes.subscriptionPlan??null,changes.kocTrusted??null])
      const row=result.rows[0]
      if(!row)return null
      const delta=row.credit_balance-before.rows[0].credit_balance
      if(delta!==0)await client.query("INSERT INTO credit_ledger(user_id,delta,balance_after,event_type,actor_id) VALUES($1,$2,$3,'admin_adjustment',$4)",[id,delta,row.credit_balance,actorId??null])
      return fromRow(row)
    })
  }
  async countAdmins():Promise<number>{const result=await this.pool.query<{count:string}>("SELECT count(*)::text AS count FROM profiles WHERE role='admin' AND status='active'");return Number(result.rows[0]?.count??0)}
  async summary():Promise<AdminSummary>{const result=await this.pool.query<{role:UserRole;status:UserStatus;count:string}>('SELECT role,status,count(*)::text AS count FROM profiles GROUP BY role,status');const count=(fn:(row:typeof result.rows[number])=>boolean)=>result.rows.filter(fn).reduce((sum,row)=>sum+Number(row.count),0);return{users:count(()=>true),activeUsers:count(row=>row.status==='active'),suspendedUsers:count(row=>row.status==='suspended'),kocUsers:count(row=>row.role==='koc'),moderators:count(row=>row.role==='moderator'),admins:count(row=>row.role==='admin')}}
  async addAudit(entry:AdminAuditEntry):Promise<void>{await this.pool.query('INSERT INTO admin_audit_logs(id,actor_id,actor_email,action,target_id,details,created_at) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7)',[entry.id,entry.actorId,entry.actorEmail,entry.action,entry.targetId,JSON.stringify(entry.details),entry.createdAt])}
  async listAudit(limit:number):Promise<AdminAuditEntry[]>{const result=await this.pool.query<{id:string;actor_id:string;actor_email:string;action:AdminAuditEntry['action'];target_id:string;details:Record<string,string>;created_at:Date|string}>('SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT $1',[limit]);return result.rows.map(row=>({id:row.id,actorId:row.actor_id,actorEmail:row.actor_email,action:row.action,targetId:row.target_id,details:row.details,createdAt:new Date(row.created_at).toISOString()}))}
  async close():Promise<void>{}
}

import { Activity, ArrowLeft, BadgeCheck, Ban, CheckCircle2, Coins, Crown, Download, EyeOff, Flag, Loader2, Package, Save, Search, ShieldCheck, Sparkles, ToggleRight, UserCog, Users } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { AdminAuditEntry, AdminSummary, AdminUser, SubscriptionPlanId, UserRole, UserStatus } from '../../../server/admin/types'
import type { KocPostReview, KocProductReview, KocQueuePost, KocQueueProduct } from '../../../server/koc/types'
import type { ModerationReport } from '../../../server/social/social-service'
import type { AppView } from '../../navigation'
import { ADMIN_USER_PAGE, adminApi, type AdminUserChanges, type KocPostQueue, type ModerationDecision } from '../../services/admin-api'
import type { AuthUser } from '../../types/auth'
import { KocPostReviewPanel } from './KocPostReviewPanel'
import { FeatureFlagsPanel } from './FeatureFlagsPanel'
import { featureEnabled } from '../../lib/features'
import { ProductReviewPanel } from './ProductReviewPanel'
import { ReportedContentPreview, reportReasonWithoutSubject } from './ReportedContentPreview'
import { appLocale, t } from '../../i18n'

type AdminTab='overview'|'users'|'moderation'|'kocPosts'|'products'|'features'|'audit'
const roleLabels:Record<UserRole,string>={user:t('Người dùng'),koc:'KOC',moderator:t('Kiểm duyệt'),admin:t('Quản trị')}
const planLabels:Record<SubscriptionPlanId,string>={free:'Free',plus:'Plus',pro:'Pro',max:'Max'}

export function AdminPage({user,onNavigate}:{user:AuthUser;onNavigate:(view:AppView)=>void}){
  const authorized=user.role==='admin'||user.role==='moderator'
  const [tab,setTab]=useState<AdminTab>('overview')
  const [summary,setSummary]=useState<AdminSummary|null>(null)
  const [users,setUsers]=useState<AdminUser[]>([])
  const [hasMoreUsers,setHasMoreUsers]=useState(false)
  const [loadingMoreUsers,setLoadingMoreUsers]=useState(false)
  // Danh sách người dùng tải theo trang (T15).
  const loadMoreUsers=async()=>{
    setLoadingMoreUsers(true)
    try{
      const next=await adminApi.users({q:query.trim(),role,status,offset:users.length})
      setUsers(current=>[...current,...next.filter(item=>!current.some(existing=>existing.id===item.id))])
      setHasMoreUsers(next.length>=ADMIN_USER_PAGE)
    }catch(cause){setError(cause instanceof Error?cause.message:t('Không thể tải trang quản trị.'))}
    finally{setLoadingMoreUsers(false)}
  }
  const [audit,setAudit]=useState<AdminAuditEntry[]>([])
  const [reports,setReports]=useState<ModerationReport[]>([])
  const [query,setQuery]=useState('')
  const [role,setRole]=useState<UserRole|''>('')
  const [status,setStatus]=useState<UserStatus|''>('')
  const [loading,setLoading]=useState(true)
  const [busyId,setBusyId]=useState('')
  const [error,setError]=useState('')
  // Hàng chờ duyệt KOC tải riêng: lỗi ở đây không làm hỏng các tab quản trị khác.
  const [kocQueue,setKocQueue]=useState<KocPostQueue>('pending')
  const [pendingPosts,setPendingPosts]=useState<KocQueuePost[]|null>(null)
  const [sampledPosts,setSampledPosts]=useState<KocQueuePost[]|null>(null)
  const [pendingProducts,setPendingProducts]=useState<KocQueueProduct[]|null>(null)
  const [reviewLoading,setReviewLoading]=useState(false)
  const [reviewError,setReviewError]=useState('')

  const refresh=useCallback(async()=>{
    setLoading(true);setError('')
    try{
      const [nextSummary,nextUsers,nextReports,nextAudit]=await Promise.all([
        adminApi.summary(),
        adminApi.users({q:query.trim(),role,status}),
        adminApi.moderationReports(),
        user.role==='admin'?adminApi.audit():Promise.resolve([]),
      ])
      setSummary(nextSummary);setUsers(nextUsers);setHasMoreUsers(nextUsers.length>=ADMIN_USER_PAGE);setReports(nextReports);setAudit(nextAudit)
    }catch(cause){setError(cause instanceof Error?cause.message:t('Không thể tải trang quản trị.'))}
    finally{setLoading(false)}
  },[query,role,status,user.role])

  useEffect(()=>{if(!authorized){setLoading(false);return}const timer=window.setTimeout(()=>void refresh(),query?300:0);return()=>window.clearTimeout(timer)},[authorized,refresh,query])

  const refreshReview=useCallback(async()=>{
    setReviewLoading(true);setReviewError('')
    try{
      const [nextPending,nextSampled,nextProducts]=await Promise.all([adminApi.kocPostQueue('pending'),adminApi.kocPostQueue('sampled'),adminApi.productQueue()])
      setPendingPosts(nextPending);setSampledPosts(nextSampled);setPendingProducts(nextProducts)
    }catch(cause){setReviewError(cause instanceof Error?cause.message:t('Không thể tải hàng chờ duyệt.'))}
    finally{setReviewLoading(false)}
  },[])

  // Hàng chờ KOC chỉ có khi luồng KOC đã bật (server không mở /api/admin/koc khi tắt).
  useEffect(()=>{if(authorized&&featureEnabled('koc'))void refreshReview()},[authorized,refreshReview])

  // Thành công thì bỏ bài/sản phẩm khỏi hàng chờ ngay rồi tải lại để số đếm và trạng thái sản phẩm khớp máy chủ.
  const reviewPost=async(post:KocQueuePost,review:KocPostReview)=>{
    await adminApi.reviewKocPost(post.id,review)
    const drop=(current:KocQueuePost[]|null)=>current?current.filter(item=>item.id!==post.id):current
    setPendingPosts(drop);setSampledPosts(drop)
    void refreshReview()
  }

  const reviewProduct=async(productId:string,review:KocProductReview)=>{
    await adminApi.reviewProduct(productId,review)
    setPendingProducts(current=>current?current.filter(item=>item.id!==productId):current)
    void refreshReview()
  }

  const update=async(target:AdminUser,changes:AdminUserChanges)=>{
    setBusyId(target.id);setError('')
    try{await adminApi.updateUser(target.id,changes);await refresh()}
    catch(cause){setError(cause instanceof Error?cause.message:t('Không thể cập nhật người dùng.'))}
    finally{setBusyId('')}
  }

  const resolveReport=async(id:string,decision:ModerationDecision)=>{
    setBusyId(id);setError('')
    try{await adminApi.resolveModerationReport(id,decision);setReports(current=>current.filter(report=>report.id!==id))}
    catch(cause){setError(cause instanceof Error?cause.message:t('Không thể xử lý báo cáo.'))}
    finally{setBusyId('')}
  }

  if(!authorized)return <AccessDenied onBack={()=>onNavigate('feed')}/>
  const kocPostCount=(pendingPosts?.length??0)+(sampledPosts?.length??0)

  return(
    <main className="mx-auto w-full max-w-[1500px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
      <section className="overflow-hidden rounded-[30px] bg-[linear-gradient(135deg,#17211d,#2f4937)] p-6 text-white shadow-xl sm:p-8">
        <button onClick={()=>onNavigate('profile')} className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-2 text-xs font-semibold text-white/75 hover:bg-white/15"><ArrowLeft size={14}/>{t('Về tài khoản')}</button>
        <div className="mt-7 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div><div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-200"><ShieldCheck size={14}/>{t('Khu vực được bảo vệ')}</div><h1 className="mt-2 font-display text-3xl font-bold">{t('Quản trị Fitsy')}</h1><p className="mt-2 text-sm text-white/65">{t('Người dùng, phân quyền và lịch sử thay đổi hệ thống.')}</p></div>
          <div className="rounded-2xl border border-white/10 bg-white/10 px-4 py-3"><p className="text-[11px] uppercase tracking-wider text-white/65">{t('Đang đăng nhập')}</p><p className="mt-1 text-sm font-bold">{user.email}</p><p className="text-xs text-emerald-200">{roleLabels[user.role]}</p></div>
        </div>
      </section>

      <nav className="mt-5 flex gap-2 overflow-x-auto rounded-[22px] border border-black/[0.06] bg-panel p-2 shadow-sm" aria-label={t('Quản trị')}>
        {([{id:'overview',label:t('Tổng quan'),icon:Activity},{id:'users',label:t('Người dùng'),icon:Users},{id:'moderation',label:t('Báo cáo{0}', reports.length?` (${reports.length})`:''),icon:Flag},...(featureEnabled('koc')?[{id:'kocPosts',label:t('Duyệt bài KOC{0}', kocPostCount?` (${kocPostCount})`:''),icon:Sparkles},{id:'products',label:t('Duyệt sản phẩm{0}', pendingProducts?.length?` (${pendingProducts.length})`:''),icon:Package}]:[]),...(user.role==='admin'?[{id:'features',label:t('Tính năng'),icon:ToggleRight},{id:'audit',label:t('Nhật ký quản trị'),icon:ShieldCheck}]:[])] as Array<{id:AdminTab;label:string;icon:typeof Users}>).map(item=>{const Icon=item.icon;return <button key={item.id} onClick={()=>setTab(item.id)} className={`inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold transition ${tab===item.id?'bg-ink text-white shadow':'text-ink/65 hover:bg-black/[0.04]'}`}><Icon size={15}/>{item.label}</button>})}
      </nav>

      {error&&<div role="alert" className="mt-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {loading&&!summary?<div className="grid min-h-64 place-items-center text-ink/50"><Loader2 className="animate-spin"/></div>:(
        <div key={tab} className="app-page-transition mt-5">
          {tab==='overview'&&summary&&<Overview summary={summary} onUsers={()=>setTab('users')} canExportPayments={user.role==='admin'}/>}
          {tab==='users'&&<UsersPanel currentUser={user} users={users} query={query} role={role} status={status} busyId={busyId} onQuery={setQuery} onRole={setRole} onStatus={setStatus} onUpdate={update}/>}
          {tab==='users'&&hasMoreUsers&&<div className="mt-4 text-center"><button type="button" onClick={()=>void loadMoreUsers()} disabled={loadingMoreUsers} className="inline-flex items-center gap-2 rounded-xl border border-black/10 bg-white px-4 py-2 text-xs font-bold text-ink disabled:opacity-50">{loadingMoreUsers&&<Loader2 size={13} className="animate-spin"/>}{t('Xem thêm người dùng')}</button></div>}
          {tab==='moderation'&&<ModerationPanel reports={reports} busyId={busyId} canSuspend={user.role==='admin'} onResolve={resolveReport}/>}
          {tab==='kocPosts'&&<KocPostReviewPanel queue={kocQueue} onQueue={setKocQueue} pending={pendingPosts} sampled={sampledPosts} loading={reviewLoading} error={reviewError} onRetry={()=>void refreshReview()} onReview={reviewPost} onReviewProduct={reviewProduct}/>}
          {tab==='products'&&<ProductReviewPanel products={pendingProducts} loading={reviewLoading} error={reviewError} onRetry={()=>void refreshReview()} onReview={(product,review)=>reviewProduct(product.id,review)}/>}
          {tab==='features'&&user.role==='admin'&&<FeatureFlagsPanel/>}
          {tab==='audit'&&user.role==='admin'&&<AuditPanel entries={audit}/>}
        </div>
      )}
    </main>
  )
}

function ModerationPanel({reports,busyId,canSuspend,onResolve}:{reports:ModerationReport[];busyId:string;canSuspend:boolean;onResolve:(id:string,decision:ModerationDecision)=>void}){
  return <section className="rounded-[28px] border border-black/[0.06] bg-panel p-5 shadow-sm sm:p-6"><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-sage-700">{t('Nội dung cộng đồng')}</p><h2 className="mt-1 font-display text-xl font-bold text-ink">{t('Báo cáo chờ xử lý')}</h2><div className="mt-5 space-y-3">{reports.length===0?<p className="rounded-2xl border border-dashed border-black/10 p-10 text-center text-sm text-ink/65">{t('Không có báo cáo nào đang chờ.')}</p>:reports.map(report=><article key={report.id} className="rounded-2xl border border-black/[0.06] bg-white/70 p-4"><div className="flex flex-col gap-4 sm:flex-row sm:items-start"><span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-red-50 text-red-700"><Flag size={16}/></span><div className="min-w-0 flex-1"><p className="text-sm font-bold text-ink">{report.targetName||t('Người dùng bị báo cáo')}</p><p className="mt-1 text-xs text-ink/65">{t('Người báo cáo:')}{' '}{report.fromName||report.from}</p><p className="mt-3 whitespace-pre-wrap rounded-xl bg-black/[0.025] p-3 text-sm text-ink/70">{report.content?reportReasonWithoutSubject(report.reason):report.reason}</p>{report.content&&<ReportedContentPreview content={report.content} ownerId={report.target}/>}<p className="mt-2 text-xs text-ink/65">{new Date(report.createdAt).toLocaleString(appLocale())}{' '}{t('· ID đối tượng:')}{' '}{report.target}</p></div><div className="flex shrink-0 flex-wrap gap-2 sm:flex-col"><button type="button" disabled={busyId===report.id} onClick={()=>onResolve(report.id,{status:'resolved'})} className="inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{busyId===report.id?<Loader2 size={13} className="animate-spin"/>:<CheckCircle2 size={13}/>}{t('Đã xử lý')}</button><button type="button" disabled={busyId===report.id} title={t('Ẩn mọi bài đăng và thu hồi liên kết bình chọn công khai của người này. Bình chọn hoặc ảnh đại diện bị báo cáo cũng được gỡ.')} onClick={()=>onResolve(report.id,{status:'resolved',hidePosts:true})} className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-xs font-bold text-red-700 disabled:opacity-50"><EyeOff size={13}/>{t('Gỡ nội dung')}</button>{canSuspend&&<button type="button" disabled={busyId===report.id} onClick={()=>onResolve(report.id,{status:'resolved',suspend:true})} className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"><Ban size={13}/>{t('Khoá tài khoản')}</button>}<button type="button" disabled={busyId===report.id} onClick={()=>onResolve(report.id,{status:'dismissed'})} className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-ink/65 hover:bg-black/[0.04] disabled:opacity-50">{t('Bỏ qua')}</button></div></div></article>)}</div></section>
}

function Overview({summary,onUsers,canExportPayments}:{summary:AdminSummary;onUsers:()=>void;canExportPayments:boolean}){
  const cards=[[t('Tổng người dùng'),summary.users,Users],[t('Đang hoạt động'),summary.activeUsers,CheckCircle2],[t('Tài khoản KOC'),summary.kocUsers,Crown],[t('Đang bị khoá'),summary.suspendedUsers,Ban]] as const
  return <div className="space-y-5"><section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([label,value,Icon])=><article key={label} className="rounded-[24px] border border-black/[0.06] bg-panel p-5 shadow-sm"><span className="grid size-10 place-items-center rounded-2xl bg-sage-100 text-sage-700"><Icon size={18}/></span><p className="mt-5 text-3xl font-bold text-ink">{value}</p><p className="mt-1 text-xs font-semibold text-ink/65">{label}</p></article>)}</section><section className="rounded-[28px] border border-black/[0.06] bg-panel p-6 shadow-sm"><h2 className="font-display text-xl font-bold text-ink">{t('Phân quyền hiện tại')}</h2><div className="mt-5 grid gap-3 sm:grid-cols-3"><Stat label={t('Quản trị viên')} value={summary.admins}/><Stat label={t('Kiểm duyệt viên')} value={summary.moderators}/><Stat label="KOC" value={summary.kocUsers}/></div><div className="mt-5 flex flex-wrap gap-2"><button onClick={onUsers} className="rounded-full bg-ink px-5 py-2.5 text-xs font-bold text-white">{t('Quản lý người dùng')}</button>{canExportPayments&&<a href="/api/billing/ledger.xlsx" download className="inline-flex items-center gap-2 rounded-full border border-black/10 bg-white px-5 py-2.5 text-xs font-bold text-ink hover:bg-black/[0.03]"><Download size={14}/>{t('Tải sổ giao dịch Excel')}</a>}</div></section></div>
}
function Stat({label,value}:{label:string;value:number}){return <div className="rounded-2xl bg-black/[0.025] p-4"><p className="text-xl font-bold text-ink">{value}</p><p className="mt-1 text-xs text-ink/65">{label}</p></div>}

function UsersPanel({currentUser,users,query,role,status,busyId,onQuery,onRole,onStatus,onUpdate}:{currentUser:AuthUser;users:AdminUser[];query:string;role:UserRole|'';status:UserStatus|'';busyId:string;onQuery:(value:string)=>void;onRole:(value:UserRole|'')=>void;onStatus:(value:UserStatus|'')=>void;onUpdate:(user:AdminUser,changes:AdminUserChanges)=>void}){
  return <section className="rounded-[28px] border border-black/[0.06] bg-panel p-5 shadow-sm sm:p-6"><div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-sage-700">{t('Tài khoản')}</p><h2 className="mt-1 font-display text-xl font-bold text-ink">{t('Quản lý người dùng')}</h2></div><div className="mt-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_180px]"><label className="relative"><span className="sr-only">{t('Tìm người dùng')}</span><Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/50"/><input value={query} onChange={event=>onQuery(event.target.value)} placeholder={t('Tên hoặc email…')} className="w-full rounded-2xl border border-black/10 bg-white py-2.5 pl-10 pr-3 text-sm text-ink outline-none focus:ring-2 focus:ring-sage-400"/></label><select aria-label={t('Lọc role')} value={role} onChange={event=>onRole(event.target.value as UserRole|'')} className="rounded-2xl border border-black/10 bg-white px-3 py-2.5 text-sm text-ink"><option value="">{t('Tất cả role')}</option>{Object.entries(roleLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><select aria-label={t('Lọc trạng thái')} value={status} onChange={event=>onStatus(event.target.value as UserStatus|'')} className="rounded-2xl border border-black/10 bg-white px-3 py-2.5 text-sm text-ink"><option value="">{t('Tất cả trạng thái')}</option><option value="active">{t('Đang hoạt động')}</option><option value="suspended">{t('Đã khoá')}</option></select></div>
    <div className="mt-5 space-y-3">{users.length===0?<p className="rounded-2xl border border-dashed border-black/10 p-10 text-center text-sm text-ink/65">{t('Không tìm thấy người dùng.')}</p>:users.map(target=><article key={target.id} className="flex flex-col gap-4 rounded-2xl border border-black/[0.06] bg-white/70 p-4 xl:flex-row xl:items-center"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-sage-100 font-bold text-sage-800">{target.displayName.slice(0,1).toUpperCase()}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-ink">{target.displayName}{target.id===currentUser.id&&<span className="ml-2 text-xs text-sage-700">{t('(Bạn)')}</span>}</p><p className="truncate text-xs text-ink/65">{target.email}</p><p className="mt-1 text-xs text-ink/65">{t('Hoạt động:')}{' '}{target.lastSeenAt?new Date(target.lastSeenAt).toLocaleString(appLocale()):t('Chưa ghi nhận')}</p></div><select aria-label={t('Gói của {0}', target.email)} value={target.subscriptionPlan} disabled={currentUser.role!=='admin'||target.role==='admin'||busyId===target.id} onChange={event=>onUpdate(target,{subscriptionPlan:event.target.value as SubscriptionPlanId})} className="rounded-xl border border-black/10 bg-white px-3 py-2 text-xs font-bold text-ink disabled:opacity-50">{Object.entries(planLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><CreditEditor target={target} disabled={currentUser.role!=='admin'||busyId===target.id} onSave={creditBalance=>onUpdate(target,{creditBalance})}/><div className="flex flex-wrap gap-2">{target.role==='koc'&&<button type="button" aria-pressed={target.kocTrusted} aria-label={t('KOC tin cậy của {0}', target.email)} title={currentUser.role==='admin'?t('Bài của KOC tin cậy tự đăng, chỉ bị kiểm tra ngẫu nhiên sau'):t('Chỉ quản trị viên đổi được')} disabled={currentUser.role!=='admin'||busyId===target.id} onClick={()=>onUpdate(target,{kocTrusted:!target.kocTrusted})} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold disabled:opacity-50 ${target.kocTrusted?'bg-violet-50 text-violet-700':'border border-black/10 bg-white text-ink/70'}`}><BadgeCheck size={13}/>{target.kocTrusted?t('KOC tin cậy'):t('Chưa tin cậy')}</button>}<select aria-label={t('Role của {0}', target.email)} value={target.role} disabled={currentUser.role!=='admin'||target.id===currentUser.id||busyId===target.id} onChange={event=>onUpdate(target,{role:event.target.value as UserRole})} className="rounded-xl border border-black/10 bg-white px-3 py-2 text-xs text-ink disabled:opacity-50">{Object.entries(roleLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><button disabled={currentUser.role!=='admin'||target.id===currentUser.id||busyId===target.id} onClick={()=>onUpdate(target,{status:target.status==='active'?'suspended':'active'})} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold disabled:opacity-40 ${target.status==='active'?'bg-red-50 text-red-700':'bg-emerald-50 text-emerald-700'}`}>{busyId===target.id?<Loader2 size={13} className="animate-spin"/>:target.status==='active'?<Ban size={13}/>:<CheckCircle2 size={13}/>} {target.status==='active'?t('Khoá'):t('Mở khoá')}</button></div></article>)}</div>
  </section>
}

function CreditEditor({target,disabled,onSave}:{target:AdminUser;disabled:boolean;onSave:(value:number)=>void}){
  const [value,setValue]=useState(String(target.creditBalance))
  useEffect(()=>setValue(String(target.creditBalance)),[target.creditBalance])
  if(target.role==='admin')return <div className="inline-flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800"><Coins size={14}/>{t('Không giới hạn')}</div>
  const parsed=Number(value)
  const valid=Number.isSafeInteger(parsed)&&parsed>=0&&parsed<=1_000_000
  return <div className="flex items-center gap-1.5 rounded-xl border border-black/[0.07] bg-white p-1.5"><Coins size={14} className="ml-1 text-amber-600"/><label><span className="sr-only">{t('Credit của')}{' '}{target.email}</span><input type="number" min="0" max="1000000" step="1" value={value} disabled={disabled} onChange={event=>setValue(event.target.value)} className="w-16 bg-transparent px-1 text-center text-xs font-bold text-ink outline-none disabled:opacity-50"/></label><button type="button" aria-label={t('Lưu credit của {0}', target.email)} disabled={disabled||!valid||parsed===target.creditBalance} onClick={()=>onSave(parsed)} className="grid size-7 place-items-center rounded-lg bg-ink text-white transition hover:bg-black disabled:bg-black/10 disabled:text-ink/25"><Save size={12}/></button></div>
}

const auditLabels:Record<AdminAuditEntry['action'],string>={'user.role_changed':t('Thay đổi role'),'user.status_changed':t('Thay đổi trạng thái'),'user.credits_changed':t('Thay đổi credit'),'user.plan_changed':t('Thay đổi gói'),'user.posts_hidden':t('Ẩn bài đăng'),'report.resolved':t('Xử lý báo cáo'),'report.dismissed':t('Bỏ qua báo cáo'),'koc_post.approved':t('Duyệt bài KOC'),'koc_post.rejected':t('Từ chối bài KOC'),'koc_post.unpublished':t('Gỡ bài KOC'),'koc_post.sample_passed':t('Bài KOC đạt kiểm tra mẫu'),'shop_product.approved':t('Duyệt sản phẩm'),'shop_product.rejected':t('Từ chối sản phẩm'),'user.koc_trust_changed':t('Đổi KOC tin cậy'),'feature_flag.changed':t('Đổi cờ tính năng'),'billing.ledger_exported':t('Tải sổ giao dịch')}
const auditDetail=(details:Record<string,string>)=>details.from!==undefined||details.to!==undefined?`${details.from??''} → ${details.to??''}`:details.reason??details.note??''
function AuditPanel({entries}:{entries:AdminAuditEntry[]}){return <section className="rounded-[28px] border border-black/[0.06] bg-panel p-5 shadow-sm sm:p-6"><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-sage-700">{t('Bảo mật')}</p><h2 className="mt-1 font-display text-xl font-bold text-ink">{t('Lịch sử thao tác')}</h2><div className="mt-5 space-y-2">{entries.length===0?<p className="rounded-2xl border border-dashed border-black/10 p-10 text-center text-sm text-ink/65">{t('Chưa có thay đổi quản trị.')}</p>:entries.map(entry=><article key={entry.id} className="flex gap-3 rounded-2xl bg-black/[0.025] p-4"><span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sage-100 text-sage-700"><UserCog size={15}/></span><div className="min-w-0"><p className="text-xs font-bold text-ink">{auditLabels[entry.action]}</p><p className="mt-1 text-xs text-ink/65">{entry.actorEmail}{auditDetail(entry.details)?` · ${auditDetail(entry.details)}`:''}</p><p className="mt-1 text-xs text-ink/65">{t('Đối tượng')}{' '}{entry.targetId} · {new Date(entry.createdAt).toLocaleString(appLocale())}</p></div></article>)}</div></section>}
function AccessDenied({onBack}:{onBack:()=>void}){return <main className="grid min-h-[70vh] place-items-center p-6"><div className="max-w-md rounded-[28px] border border-black/[0.06] bg-panel p-8 text-center shadow-soft"><ShieldCheck size={34} className="mx-auto text-ink/50"/><h1 className="mt-4 text-xl font-bold text-ink">{t('Không có quyền truy cập')}</h1><p className="mt-2 text-sm text-ink/65">{t('Tài khoản này không thuộc nhóm quản trị hoặc kiểm duyệt.')}</p><button onClick={onBack} className="mt-6 rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white">{t('Về trang chủ')}</button></div></main>}

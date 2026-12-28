import type { AdminAuditEntry, AdminSummary, AdminUser, SubscriptionPlanId, UserRole, UserStatus } from '../../server/admin/types'

/** Số người dùng mỗi trang ở trang quản trị (máy chủ giới hạn tối đa 100). */
export const ADMIN_USER_PAGE=50
import type { KocPost, KocPostReview, KocProductReview, KocQueuePost, KocQueueProduct } from '../../server/koc/types'
import type { ShopProduct } from '../../server/shop/types'
import type { ModerationReport } from '../../server/social/social-service'
import type { FeatureFlagView, FeatureKey } from '../../server/features/types'
import { apiFetch } from './api-client'
import { t, tServer } from '../i18n'

const request=async<T>(path:string,init:RequestInit={}):Promise<T>=>{
  const response=await apiFetch('/api/admin'+path,init)
  const data=await response.json().catch(()=>({}))
  if(!response.ok)throw new Error(tServer((data as {message?:string}).message)??t('Không thể tải dữ liệu quản trị.'))
  return data as T
}

export type ModerationDecision={status:'resolved'|'dismissed';note?:string;hidePosts?:boolean;suspend?:boolean}
export type AdminUserChanges={role?:UserRole;status?:UserStatus;creditBalance?:number;subscriptionPlan?:SubscriptionPlanId;kocTrusted?:boolean}
/** pending = bài chờ duyệt; sampled = bài KOC tin cậy đã tự đăng, được lấy mẫu để kiểm tra lại. */
export type KocPostQueue='pending'|'sampled'

export const adminApi={
  summary:()=>request<AdminSummary>('/summary',{cache:'no-store'}),
  users:(filters:{q?:string;role?:UserRole|'';status?:UserStatus|'';offset?:number})=>{
    const params=new URLSearchParams()
    params.set('limit',String(ADMIN_USER_PAGE))
    if(filters.offset)params.set('offset',String(filters.offset))
    if(filters.q)params.set('q',filters.q)
    if(filters.role)params.set('role',filters.role)
    if(filters.status)params.set('status',filters.status)
    return request<AdminUser[]>('/users?'+params.toString(),{cache:'no-store'})
  },
  updateUser:(id:string,changes:AdminUserChanges)=>request<AdminUser>('/users/'+encodeURIComponent(id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(changes)}),
  audit:()=>request<AdminAuditEntry[]>('/audit',{cache:'no-store'}),
  moderationReports:()=>request<{items:ModerationReport[]}>('/moderation/reports',{cache:'no-store'}).then(result=>result.items),
  resolveModerationReport:async(id:string,decision:ModerationDecision)=>{
    const response=await apiFetch('/api/admin/moderation/reports/'+encodeURIComponent(id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(decision)})
    if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(tServer((data as {message?:string}).message)??t('Không thể xử lý báo cáo.'))}
  },
  kocPostQueue:(queue:KocPostQueue)=>request<{items:KocQueuePost[]}>('/koc/posts?queue='+queue,{cache:'no-store'}).then(result=>result.items),
  reviewKocPost:(id:string,review:KocPostReview)=>request<KocPost>('/koc/posts/'+encodeURIComponent(id)+'/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(review)}),
  productQueue:()=>request<{items:KocQueueProduct[]}>('/koc/products?status=pending',{cache:'no-store'}).then(result=>result.items),
  featureFlags:()=>request<{items:FeatureFlagView[]}>('/feature-flags',{cache:'no-store'}).then(result=>result.items),
  setFeatureFlag:(key:FeatureKey,enabled:boolean)=>request<{items:FeatureFlagView[]}>('/feature-flags/'+encodeURIComponent(key),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled})}).then(result=>result.items),
  reviewProduct:(id:string,review:KocProductReview)=>request<ShopProduct>('/koc/products/'+encodeURIComponent(id)+'/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(review)}),
}

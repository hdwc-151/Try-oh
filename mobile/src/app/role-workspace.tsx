import { useRouter } from 'expo-router'
import { useQuery } from '@tanstack/react-query'
import { Linking, ScrollView } from 'react-native'
import { apiRequest, webBaseUrl } from '@/services/api-client'
import { AppText } from '@/components/app-text'
import { AppButton } from '@/components/app-button'
import { useAuth } from '@/providers/auth-provider'
import { spacing } from '@/theme'
import type { SocialSnapshot } from '@/types/api'

export default function RoleWorkspace() {
  const {user} = useAuth()
  const router = useRouter()
  const me = useQuery({queryKey:['account-role',user?.id], queryFn:()=>apiRequest<{user:{role:string}}>('/api/auth/me')})
  const role = me.data?.user.role
  const creator = role==='koc'||role==='admin'
  const staff = role==='moderator'||role==='admin'
  const moderation=useQuery({queryKey:['workspace-reports',user?.id],enabled:staff,queryFn:()=>apiRequest<{items:unknown[]}>('/api/admin/moderation/reports')})
  const summary=useQuery({queryKey:['workspace-summary',user?.id],enabled:role==='admin',queryFn:()=>apiRequest<{users:number;kocUsers:number}>('/api/admin/summary')})
  const social=useQuery({queryKey:['social'],enabled:creator,queryFn:()=>apiRequest<SocialSnapshot>('/api/social')})
  return <ScrollView contentContainerStyle={{padding:spacing.lg,gap:spacing.md}}>
    {staff && <>
      <AppText variant="headline">Quản trị và kiểm duyệt</AppText>
      {summary.data && <AppText>{summary.data.users} tài khoản · {summary.data.kocUsers} nhà sáng tạo</AppText>}
      {moderation.data && <AppText>{moderation.data.items.length} báo cáo chờ xử lý</AppText>}
      {(summary.isError||moderation.isError)&&<AppText>Chưa tải được số liệu quản trị.</AppText>}
      <AppButton title="Mở bảng quản trị web" onPress={()=>void Linking.openURL(webBaseUrl+'/admin')}/>
    </>}
    {creator && <>
      <AppText variant="headline">Studio KOC/KOL</AppText>
      {social.data && <AppText>{social.data.followerCount} người theo dõi · {(social.data.creatorFeed ?? []).filter(p=>p.owner.id===user?.id).length} bài trong bảng tin</AppText>}
      <AppButton title="Tạo bình chọn" onPress={()=>router.push('/poll-create')}/>
      <AppButton title="Xem người theo dõi" variant="secondary" onPress={()=>router.push({pathname:'/follows',params:{tab:'followers'}})}/>
      <AppButton title="Mở Studio web" variant="secondary" onPress={()=>void Linking.openURL(webBaseUrl+'/koc')}/>
    </>}
    {!creator && !staff && <AppText>{me.isError?'Không xác nhận được quyền tài khoản.':me.isPending?'Đang tải quyền tài khoản…':'Không gian này dành cho tài khoản sáng tạo hoặc quản trị.'}</AppText>}
  </ScrollView>
}

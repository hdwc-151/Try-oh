import { useState } from 'react'
import { ScrollView, View, Share, Pressable, Switch } from 'react-native'
import { Image } from 'expo-image'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppText } from '@/components/app-text'
import { AppButton } from '@/components/app-button'
import { apiRequest, protectedImageSource, webBaseUrl } from '@/services/api-client'
import { useAuth } from '@/providers/auth-provider'
import type { PageResponse, SavedOutfit } from '@/types/api'
import { spacing, colors } from '@/theme'

type Entry = {slug:string;expires:number}
export default function SharePoll() {
  const {session}=useAuth()
  const cache=useQueryClient()
  const key=['public-poll-links',session?.user.id]
  const links=useQuery({queryKey:key,queryFn:()=>apiRequest<{items:Entry[]}>('/api/shared-polls')})
  const outfits=useInfiniteQuery({queryKey:['share-poll-options',session?.user.id],initialPageParam:0,
    queryFn:({pageParam})=>apiRequest<PageResponse<SavedOutfit>>('/api/generations/outfits?limit=40&offset='+pageParam),
    getNextPageParam:p=>p.nextOffset??undefined})
  const [ids,setIds]=useState<string[]>([])
  const [blind,setBlind]=useState(true)
  const [consent,setConsent]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function change(slug?:string) {
    setBusy(true);setError('')
    try{
      if(slug) await apiRequest('/api/shared-polls/'+slug,{method:'DELETE'})
      else {
        await apiRequest('/api/shared-polls',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({a:ids[0],b:ids[1],blind,shareImages:consent})})
        setIds([]);setConsent(false)
      }
      await cache.invalidateQueries({queryKey:key})
    }catch(e){setError(e instanceof Error?e.message:'Chưa cập nhật được liên kết.')}finally{setBusy(false)}
  }
  return <ScrollView contentContainerStyle={{gap:spacing.md,padding:spacing.lg}}>
    <AppText variant="headline">Chọn ảnh A và B</AppText>
    {outfits.isError && <AppButton title="Tải lại outfit" onPress={()=>void outfits.refetch()}/>}
    {outfits.data?.pages[0]?.items.length===0 && <AppText>Lưu hai outfit trước khi tạo bình chọn.</AppText>}
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{outfits.data?.pages.flatMap(p=>p.items).map((o,i)=>
      <Pressable key={o.id} accessibilityLabel={'Outfit '+(i+1)} accessibilityRole="button" accessibilityState={{selected:ids.includes(o.id)}} disabled={busy||(!ids.includes(o.id)&&ids.length===2)}
        style={{borderWidth:ids.includes(o.id)?2:1,borderColor:colors.separator,padding:3}}
        onPress={()=>setIds(ids.includes(o.id)?ids.filter(id=>id!==o.id):[...ids,o.id])}>
        <Image source={protectedImageSource(o.frontImageUrl,session?.access_token,160)} contentFit="contain" style={{width:76,height:96}}/>
        <AppText variant="caption">{ids.includes(o.id)?(ids[0]===o.id?'Bộ A':'Bộ B'):'Outfit '+(i+1)}</AppText>
      </Pressable>)}</View>
    {outfits.hasNextPage && <AppButton title="Xem thêm" onPress={()=>void outfits.fetchNextPage()}/>}
    <AppText>Ẩn kết quả tới khi khách bỏ phiếu</AppText><Switch accessibilityLabel="Ẩn kết quả trước khi bỏ phiếu" value={blind} onValueChange={setBlind}/>
    <AppText>Cho bất kỳ ai có liên kết xem hai ảnh trong 24 giờ</AppText><Switch accessibilityLabel="Cho phép chia sẻ hai ảnh" value={consent} onValueChange={setConsent}/>
    <AppButton title="Tạo liên kết" disabled={busy||ids.length!==2||!consent} onPress={()=>void change()}/>
    {links.isError&&<AppButton title="Tải lại liên kết" onPress={()=>void links.refetch()}/>}
    {links.data?.items.map(link=><View key={link.slug} style={{gap:6}}>
      <AppText>Hết hạn {new Date(link.expires).toLocaleString('vi-VN')}</AppText>
      <AppButton title="Chia sẻ liên kết" onPress={()=>void Share.share({message:webBaseUrl+'/p/'+link.slug}).catch(()=>setError('Chưa chia sẻ được liên kết.'))}/>
      <AppButton title="Thu hồi" variant="secondary" disabled={busy} onPress={()=>void change(link.slug)}/>
    </View>)}
    {!!error&&<AppText>{error}</AppText>}
  </ScrollView>
}

import { useState } from 'react'
import { ScrollView, View, TextInput, Pressable } from 'react-native'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AppText } from '@/components/app-text'
import { AppButton } from '@/components/app-button'
import { useAuth } from '@/providers/auth-provider'
import { apiRequest } from '@/services/api-client'
import { colors, radius, spacing } from '@/theme'
import type { OutfitScoreComparison } from '../../../server/starter/score-comparison'

type Item = { id: string; name: string; category: string; dominantHex: string }
type Closet = { catalog: Item[]; revision: number; itemIds: string[]; occasions: { id: string; contexts: {id: string; label: string}[] }[]; cities: {id: string; name: string}[] }
type Result = {
  itemIds: string[]
  changed: boolean
  evaluation: { formattedScore: string; reason: string; vetoReason?: string }
  comparison?: OutfitScoreComparison
}
function Choice({ label, selected, disabled = false, onPress }: {label: string; selected: boolean; disabled?: boolean; onPress: () => void}) {
  return <Pressable accessibilityRole="button" accessibilityState={{selected, disabled}} disabled={disabled} onPress={onPress}
    style={{backgroundColor: selected ? colors.label : colors.surface, borderWidth: 1, borderColor: colors.separator, borderRadius: radius.full, paddingHorizontal: 12, minHeight: 44, justifyContent: 'center'}}>
    <AppText variant="caption" style={{color: selected ? colors.background : colors.label}}>{label}</AppText>
  </Pressable>
}
const row = { flexDirection: 'row', gap: 8, flexWrap: 'wrap' } as const
const post = (body: unknown, method = 'POST') => ({method, headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)})

export default function StarterClosetScreen() {
  const { user } = useAuth()
  const cache = useQueryClient()
  const key = ['starter-closet', user?.id]
  const query = useQuery({queryKey: key, queryFn: () => apiRequest<Closet>('/api/starter-closet'), enabled: Boolean(user), staleTime: 0})
  if (!query.data) return <AppButton title={query.isError ? 'Tải lại tủ cá nhân' : 'Đang tải tủ cá nhân…'} disabled={!query.isError} onPress={() => void query.refetch()}/>
  return <ClosetEditor key={user?.id + '-' + query.data.revision} closet={query.data} saved={next => cache.setQueryData(key,next)} reload={() => void query.refetch()}/>
}

function ClosetEditor({closet, saved, reload}: {closet: Closet; saved: (value: Closet) => void; reload: () => void}) {
  const { user } = useAuth()
  const catalog = closet.catalog.filter(i => !closet.revision || closet.itemIds.includes(i.id))
  const [draft, setDraft] = useState<string[] | null>(null)
  const [ids, setIds] = useState(() => ['top','bottom'].map(category => catalog.find(i => i.category === category)!.id))
  const [locked, setLocked] = useState<string[]>([])
  const [occasion, setOccasion] = useState('')
  const [temp, setTemp] = useState('')
  const [city, setCity] = useState('')
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState('')
  const [suggestion, setSuggestion] = useState<{ previous: string[]; comparison: OutfitScoreComparison; temperatureC?: number } | null>(null)
  const live = useQuery({queryKey:['weather',city], enabled: Boolean(city), queryFn: ({signal}) => apiRequest<{temperature:number}>('/api/weather/'+city,{signal}), staleTime: 30 * 60_000})
  const parsed = temp.trim() ? Number(temp.replace(',', '.')) : NaN
  const validTemp = Number.isFinite(parsed) && Math.abs(parsed) <= 60
  const temperatureC = city ? live.data?.temperature : validTemp ? parsed : undefined
  const compared = suggestion && suggestion.temperatureC === temperatureC ? suggestion : null
  const input = {itemIds: ids, lockedIds: locked, occasion, temperatureC}
  const score = useQuery({queryKey:['starter-preview',user?.id,closet.revision,input], queryFn:({signal}) => apiRequest<Result>('/api/starter-closet/preview',{...post(input),signal})})
  async function run(fn: () => Promise<void>) {
    setBusy(true); setMessage('')
    try { await fn() } catch (err) {setMessage(err instanceof Error ? err.message : 'Thao tác chưa thành công.')}
    finally {setBusy(false)}
  }
  return <ScrollView contentContainerStyle={{padding:spacing.lg,gap:spacing.md}}>
    <AppText variant="caption">{closet.revision
      ? `Tủ mẫu · ${closet.itemIds.length}/${closet.catalog.length} món đã chọn`
      : `Tủ mẫu · ${closet.catalog.length} món để thử phối`}</AppText>
    <AppButton title={closet.revision ? 'Chỉnh các món tôi có' : 'Chọn các món tôi có'} disabled={busy} onPress={() => setDraft(closet.itemIds)}/>
    {draft && <View style={{gap:8}}><AppText>Chọn ít nhất 4 món, gồm một áo và một quần hoặc váy.</AppText>
      <View style={row}>{closet.catalog.map(i => <Choice key={i.id} label={i.name} selected={draft.includes(i.id)} onPress={() => setDraft(draft.includes(i.id) ? draft.filter(id=>id!==i.id) : [...draft,i.id])}/>)}</View>
      <AppButton title="Lưu vào tài khoản" disabled={busy} onPress={() => void run(async () => {
        const next = await apiRequest<Closet>('/api/starter-closet',post({itemIds:draft, revision:closet.revision},'PUT'));saved(next)
      })}/>
      <AppButton title="Hủy và tải lại" variant="secondary" onPress={() => {setDraft(null);setMessage('');reload()}}/>
    </View>}
    <AppText variant="headline">Nhu cầu mặc</AppText>
    <View style={row}>{[{id:'',label:'Phối tự do'},...closet.occasions.flatMap(g=>g.contexts)].map(o=>
      <Choice key={o.id} label={o.label} selected={occasion===o.id} disabled={busy} onPress={() => {setOccasion(o.id); setSuggestion(null)}}/>)}</View>
    <AppText variant="headline">Thời tiết</AppText>
    <View style={row}>{[{id:'',name:'Tự nhập'},...closet.cities].map(c=><Choice key={c.id} label={c.name} selected={city===c.id} disabled={busy} onPress={() => {setCity(c.id); setSuggestion(null)}}/>)}</View>
    {city ? <AppText>{live.data ? live.data.temperature+' °C · Open-Meteo' : live.isError ? 'Chưa có dự báo. Bạn có thể tự nhập.' : 'Đang tải dự báo…'}</AppText> :
      <TextInput accessibilityLabel="Nhiệt độ nơi mặc" placeholder="Nhập °C (tùy chọn)" value={temp} editable={!busy} onChangeText={value => {setTemp(value); setSuggestion(null)}} keyboardType="numbers-and-punctuation" style={{padding:12,borderColor:colors.separator,borderWidth:1,color:colors.label}}/>}
    {!city && temp && !validTemp ? <AppText>Nhập giá trị từ −60 đến 60 °C. Điểm đang dùng mức mặc định.</AppText> : null}
    <AppText variant="headline">Phối đồ</AppText>
    <View style={row}>{catalog.map(i=><Choice key={i.id} label={i.name} selected={ids.includes(i.id)} disabled={busy} onPress={()=>{
      const previous = catalog.find(x=>x.category===i.category && ids.includes(x.id))
      if(previous && locked.includes(previous.id)) return
      const rest=ids.filter(id=>id!==previous?.id)
      setSuggestion(null)
      setIds(previous?.id===i.id && !['top','bottom'].includes(i.category) ? rest : [...rest,i.id])
    }}/>)}</View>
    <View style={row}>{catalog.filter(i=>ids.includes(i.id)).map(i=><Choice key={i.id} label={'Giữ '+i.name} selected={locked.includes(i.id)} disabled={busy} onPress={()=>{
      setSuggestion(null)
      setLocked(locked.includes(i.id)?locked.filter(x=>x!==i.id):[...locked,i.id])
    }}/>)}</View>
    {score.data ? <AppText>{score.data.evaluation.formattedScore}/100 · {score.data.evaluation.vetoReason || score.data.evaluation.reason}</AppText> : score.isError && <AppText>Chưa tải được điểm phối.</AppText>}
    <AppButton title="Gợi ý bộ khác" disabled={busy} onPress={()=>void run(async()=>{
      const next=await apiRequest<Result>('/api/starter-closet/preview',post({...input,suggest:true}))
      if (next.changed) {
        setSuggestion(next.comparison ? { previous: ids, comparison: next.comparison, temperatureC } : null)
        setIds(next.itemIds)
      } else setMessage('Chưa có cách phối khác với các món đã giữ.')
    })}/>
    {compared && <View style={{gap:spacing.sm, padding:spacing.md, backgroundColor:colors.surface, borderRadius:radius.lg, borderWidth:1, borderColor:colors.separator}}>
      <AppText accessibilityRole="header" variant="headline">So sánh hai bộ phối</AppText>
      <View style={{flexDirection:'row', gap:spacing.md}}>
        <View style={{flex:1}}>
          <AppText variant="headline">Bộ A · {compared.comparison.before}/100</AppText>
          <AppText variant="subhead">{catalog.filter(item => compared.previous.includes(item.id)).map(item => item.name).join(' · ')}</AppText>
        </View>
        <View style={{flex:1}}>
          <AppText variant="headline">Bộ B · {compared.comparison.after}/100</AppText>
          <AppText variant="subhead">{catalog.filter(item => ids.includes(item.id)).map(item => item.name).join(' · ')}</AppText>
        </View>
      </View>
      {compared.comparison.vetoReason && <AppText variant="subhead">{compared.comparison.vetoReason}</AppText>}
      {compared.comparison.criteria.length > 0 && <AppText variant="caption">Chênh lệch điểm của bộ B so với A</AppText>}
      {compared.comparison.criteria.map(({label, change}) => <View key={label} style={{flexDirection:'row', gap:spacing.sm, justifyContent:'space-between'}}>
        <AppText variant="subhead" style={{flexShrink:1}}>{label}</AppText><AppText variant="subhead">{change}</AppText>
      </View>)}
      <AppButton title="Dùng lại bộ A" variant="secondary" disabled={busy} onPress={() => {
        setIds(compared.previous)
        setSuggestion(null)
        setMessage('Đã chọn lại bộ A.')
      }}/>
    </View>}
    {!!message && <AppText accessibilityLiveRegion="polite">{message}</AppText>}
  </ScrollView>
}

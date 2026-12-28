import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PollCard, PollComposer } from './Voting'
import type { SocialSnapshot, SocialPoll } from '../../../server/social/types'
const me={id:'a',name:'An',username:'an_test',avatar:'🌿'}
const friend={id:'b',name:'Bình',username:'binh_test',avatar:'🌸'}
const outfits=[{id:'one',frontImageUrl:'/one.png',backImageUrl:null,official:false},{id:'two',frontImageUrl:'/two.png',backImageUrl:null,official:false}]
const data:SocialSnapshot={me:{...me,birthDate:null,inviteCode:'code',invitePolicy:'known',defaultVisibility:'private',profileVisibility:'friends'},friends:[friend],incoming:[],outgoing:[],groups:[],polls:[],blocked:[],notifications:[],policies:[],posts:[],creatorFeed:[],creators:[],followingIds:[],followerCount:0,following:[]}
const poll:SocialPoll={id:'poll',owner:me,title:'Đi chơi mặc gì?',createdAt:Date.now(),expiresAt:Date.now()+3600000,closed:false,outfits,recipients:[friend],votes:[],myVote:null,winnerId:null,audience:'friends'}
describe('Voting UI',()=>{
 it('requires 2 outfits and an audience; shows a review before POST',async()=>{
  const act=vi.fn().mockResolvedValue(true),done=vi.fn()
  render(<PollComposer data={data} outfits={outfits} act={act} onDone={done} onCreateOutfit={()=>{}} onSearch={()=>[]}/>)
  expect(screen.getByRole('button',{name:'Xem lại'})).toBeDisabled()
  fireEvent.click(screen.getByRole('checkbox',{name:'Outfit 1'}))
  expect(screen.getByRole('button',{name:'Xem lại'})).toBeDisabled()
  fireEvent.click(screen.getByRole('checkbox',{name:'Outfit 2'}))
  fireEvent.click(screen.getByRole('radio',{name:/Bạn bè cụ thể/}))
  expect(screen.getByRole('button',{name:'Xem lại'})).toBeDisabled()
  fireEvent.click(screen.getByRole('button',{name:/Bình/}))
  fireEvent.click(screen.getByRole('button',{name:'3 giờ'}))
  fireEvent.click(screen.getByRole('button',{name:'Xem lại'}))
  expect(act).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Gửi bình chọn'}))
  await waitFor(()=>expect(done).toHaveBeenCalled())
  expect(act).toHaveBeenCalledWith('poll-create',{outfitIds:['one','two'],title:'',hours:3,audience:'specific',recipientIds:['b']})
 })
 it('shows privacy instead of viewer count and lets the owner change it',async()=>{
  const act=vi.fn().mockResolvedValue(true)
  render(<PollCard poll={poll} me="a" act={act} onZoom={()=>{}} friends={[friend]}/>)
  expect(screen.queryByText(/người được xem/)).not.toBeInTheDocument()
  expect(screen.getByTitle('Quyền riêng tư')).toHaveTextContent('Bạn bè')
  fireEvent.click(screen.getByRole('button',{name:'Đổi quyền riêng tư'}))
  expect(screen.queryByRole('radio',{name:/Công khai/})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('radio',{name:/Bạn bè cụ thể/}))
  // Chưa chọn ai thì nút Lưu bị khoá; chọn Bình rồi mới lưu.
  expect(screen.getByRole('button',{name:'Lưu'})).toBeDisabled()
  fireEvent.click(screen.getByRole('button',{name:/Bình/}))
  fireEvent.click(screen.getByRole('button',{name:'Lưu'}))
  await waitFor(()=>expect(act).toHaveBeenCalledWith('poll-audience',{id:'poll',audience:'specific',recipientIds:['b']}))
 })
 it('hides the privacy label from non-owners',()=>{
  render(<PollCard poll={{...poll,audience:undefined}} me="b" act={vi.fn()} onZoom={()=>{}}/>)
  expect(screen.queryByTitle('Quyền riêng tư')).not.toBeInTheDocument()
 })
 it('lets a voter change choices before expiration and shows voter identities',()=>{
  const act=vi.fn().mockResolvedValue(true)
  render(<PollCard poll={{...poll,myVote:'one',votes:[{user:friend,outfitId:'one'}]}} me="b" act={act} onZoom={()=>{}}/>)
  expect(screen.getByRole('button',{name:'✓ Đang chọn'})).toHaveAttribute('aria-pressed','true')
  expect(screen.getByTitle('@binh_test')).toHaveTextContent('Bình')
  fireEvent.click(screen.getByRole('button',{name:'Chọn bộ này'}))
  expect(act).toHaveBeenCalledWith('vote',{id:'poll',outfitId:'two'})
 })
 it('hides vote buttons when the viewer cannot vote (KOL/KOC)',()=>{
  render(<PollCard poll={poll} me="b" act={vi.fn()} onZoom={()=>{}} canVote={false}/>)
  expect(screen.queryByRole('button',{name:'Chọn bộ này'})).not.toBeInTheDocument()
 })
 it('does not let a KOL/KOC owner change poll privacy',()=>{
  render(<PollCard poll={poll} me="a" act={vi.fn()} onZoom={()=>{}} friends={[friend]} canVote={false}/>)
  expect(screen.getByTitle('Quyền riêng tư')).toHaveTextContent('Bạn bè')
  expect(screen.queryByRole('button',{name:'Đổi quyền riêng tư'})).not.toBeInTheDocument()
 })
 it('closed polls do not allow voting',()=>{
  render(<PollCard poll={{...poll,closed:true}} me="b" act={vi.fn()} onZoom={()=>{}}/>)
  expect(screen.queryByRole('button',{name:'Chọn bộ này'})).not.toBeInTheDocument()
 })
})

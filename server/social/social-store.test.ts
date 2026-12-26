// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { AuthStore } from '../auth/auth-store.js'
import { SqliteUserDataRepository } from '../user-data/sqlite-user-data-repository.js'
import { SqliteGarmentRepository } from '../garments/sqlite-garment-repository.js'
import { DAILY_POLL_LIMIT_MESSAGE, GROUP_LIMIT_MESSAGE, GROUP_MEMBER_LIMIT_MESSAGE, MAX_DAILY_POLLS_PER_OWNER, MAX_GROUP_MEMBERS, MAX_GROUPS_PER_OWNER, MAX_OPEN_POLLS_PER_OWNER, OPEN_POLL_LIMIT_MESSAGE } from './limits.js'
import { SocialStore } from './social-store.js'
import Database from 'better-sqlite3'
describe('Social access and voting',()=>{
 let dir:string,dbPath:string,auth:AuthStore,outfits:SqliteUserDataRepository,garments:SqliteGarmentRepository,social:SocialStore
 beforeEach(()=>{
  dir=mkdtempSync(path.join(tmpdir(),'fitting-social-test-'))
  dbPath=path.join(dir,'test.sqlite')
  auth=new AuthStore(dbPath);outfits=new SqliteUserDataRepository(dbPath);garments=new SqliteGarmentRepository(dbPath)
  for(const id of ['alice','bob','carol','outsider','creator','boss'])auth.createUser({id,email:id+'@test.local',displayName:id,passwordHash:'test',passwordSalt:'test',createdAt:new Date().toISOString(),role:id==='creator'?'koc':id==='boss'?'admin':'user'})
  social=new SocialStore(dbPath,outfits)
  social.snapshot('alice')
  for(const id of ['one','two'])outfits.saveOutfit('alice',{id,frontImageUrl:'/uploads/'+id+'.png',frontImageKey:id+'.png',backImageUrl:null,backImageKey:null,garmentIds:[],createdAt:new Date().toISOString()})
 })
 afterEach(()=>{vi.useRealTimers();social.close();auth.close();outfits.close();garments.close();rmSync(dir,{recursive:true,force:true})})
 const connect=(a:string,b:string)=>{
  const code=social.snapshot(b).me.inviteCode
  social.act(a,'request',{targetId:b,inviteCode:code})
  const req=social.snapshot(b).incoming.find(r=>r.from.id===a)!
  social.act(b,'request-response',{id:req.id,decision:'accept'})
 }
 const poll=()=>{
  connect('alice','bob');connect('alice','carol')
  return social.act('alice','poll-create',{outfitIds:['one','two'],recipientIds:['bob','carol'],hours:1,title:'Chọn giúp mình'}).polls[0]!
 }
   it('applies directional history to feeds, profiles and media of a new friend',async()=>{
    const alice='alice',bob='bob'
    const now=Date.now(), day=86400000
    const clock=vi.spyOn(Date,'now')
    try {
      const post=(user:string,key:string)=>social.act(user,'post-create',{visibility:'friends',caption:key,imageUrls:['/uploads/'+key]})
      clock.mockReturnValue(now-16*day)
      await post(alice,'old.png')
      clock.mockReturnValue(now-15*day)
      await post(alice,'edge.png');await post(bob,'other.png')
      clock.mockReturnValue(now)
      const code=(await social.snapshot(bob)).me.inviteCode
      await social.act(alice,'request',{targetId:bob,inviteCode:code,sharePast15d:true})
      const req=(await social.snapshot(bob)).incoming[0]!
      await social.act(bob,'request-response',{id:req.id,decision:'accept'})
      expect((await social.snapshot(bob)).posts.map(p=>p.caption)).toContain('edge.png')
      expect((await social.profile(bob,alice)).posts.map(p=>p.caption)).not.toContain('old.png')
      expect(await social.canReadImage(bob,'old.png')).toBe(false)
      expect(await social.canReadImage(bob,'edge.png')).toBe(true)
      expect(await social.canReadImage(alice,'other.png')).toBe(false)
      await social.act(bob,'unfriend',{targetId:alice})
      expect(await social.canReadImage(bob,'edge.png')).toBe(false)
    } finally {clock.mockRestore()}
  })
it('requires invite codes for unknown ages and protects private profile data',()=>{
  expect(social.snapshot('alice').me.defaultVisibility).toBe('private')
  expect(()=>social.act('bob','request',{targetId:'alice'})).toThrow()
  connect('alice','bob')
  const person=social.profile('bob','alice').person
  expect(person).not.toHaveProperty('birthDate');expect(person).not.toHaveProperty('inviteCode')
  expect(social.profile('bob','alice').outfits).toHaveLength(0)
  expect(social.profile('outsider','alice').locked).toBe(true)
 })
 const setStatus=(id:string,status:string)=>{const db=new Database(dbPath);db.prepare('UPDATE users SET status=? WHERE id=?').run(status,id);db.close()}
 it('applies a new default visibility only to outfits saved afterwards',()=>{
  connect('alice','bob')
  const settings=(defaultVisibility:'private'|'friends')=>social.act('alice','settings',{username:'alice_style',invitePolicy:'known',defaultVisibility})
  const shared=()=>social.profile('bob','alice').outfits.map(outfit=>outfit.id).sort()
  social.act('alice','outfit-policy',{outfitId:'two',visibility:'friends',groupIds:[]})
  expect(settings('friends').policies.find(policy=>policy.outfitId==='one')?.visibility).toBe('private')
  expect(shared()).toEqual(['two'])
  outfits.saveOutfit('alice',{id:'three',frontImageUrl:'/uploads/three.png',frontImageKey:'three.png',backImageUrl:null,backImageKey:null,garmentIds:[],createdAt:new Date().toISOString()})
  expect(shared()).toEqual(['three','two'])
  settings('private')
  expect(shared()).toEqual(['three','two'])
 })
 it('keeps friends posts and outfits of admins and promoted KOCs away from strangers',()=>{
  social.act('boss','post-create',{imageUrls:['/uploads/boss.webp'],caption:'Của admin',visibility:'friends',groupIds:[]})
  outfits.saveOutfit('boss',{id:'boss-one',frontImageUrl:'/uploads/boss-one.png',frontImageKey:'boss-one.png',backImageUrl:null,backImageKey:null,garmentIds:[],createdAt:new Date().toISOString()})
  expect(social.profile('outsider','boss')).toMatchObject({posts:[],outfits:[]})
  expect(social.canReadImage('outsider','boss.webp')).toBe(false)
  expect(social.canReadImage('outsider','boss-one.png')).toBe(false)
 })
 it('shows group posts only from after both people joined, and starts over on a re-join',()=>{
  connect('alice','carol');connect('bob','carol');connect('carol','outsider')
  const start=Date.now(),clock=vi.spyOn(Date,'now')
  try{
   clock.mockReturnValue(start)
   const group=social.act('carol','group-save',{name:'Nhóm',memberIds:['alice','bob']}).groups[0]!
   expect(group).not.toHaveProperty('joinedAt')
   const post=(key:string)=>social.act('alice','post-create',{imageUrls:['/uploads/'+key],caption:key,visibility:'groups',groupIds:[group.id]})
   const captions=(viewer:string)=>social.snapshot(viewer).posts.map(item=>item.caption).sort()
   const save=()=>social.act('carol','group-save',{id:group.id,name:'Nhóm',memberIds:['alice','bob','outsider']})
   post('first.webp')
   clock.mockReturnValue(start+1000)
   save()
   expect(captions('bob')).toEqual(['first.webp'])
   expect(captions('outsider')).toEqual([])
   expect(social.canReadImage('outsider','first.webp')).toBe(false)
   social.act('alice','group-leave',{id:group.id})
   clock.mockReturnValue(start+2000)
   save()
   expect(captions('bob')).toEqual([])
   post('second.webp')
   expect(captions('bob')).toEqual(['second.webp'])
   expect(captions('outsider')).toEqual(['second.webp'])
  }finally{clock.mockRestore()}
 })
 it('stops a group poll for someone who is no longer in the group',()=>{
  connect('alice','bob');connect('alice','carol')
  const group=social.act('alice','group-save',{name:'Nhóm',memberIds:['bob','carol']}).groups[0]!
  social.act('alice','image-poll-create',{imageUrls:['/uploads/a.webp','/uploads/b.webp'],title:'Nhóm chọn',hours:1,visibility:'groups',groupIds:[group.id]})
  expect(social.canReadImage('bob','a.webp')).toBe(true)
  social.act('alice','group-save',{id:group.id,name:'Nhóm',memberIds:['carol']})
  expect(social.snapshot('bob').polls).toEqual([])
  expect(social.canReadImage('bob','a.webp')).toBe(false)
  expect(social.snapshot('carol').polls).toHaveLength(1)
 })
 it('hides a suspended account from others, including public links, and restores it later',async()=>{
  poll()
  social.act('alice','settings',{username:'alice_style',avatar:'/uploads/avatar.webp',invitePolicy:'known'})
  social.act('alice','post-create',{imageUrls:['/uploads/post.webp'],caption:'Bài',visibility:'friends',groupIds:[]})
  const {slug}=(await outfits.publicPolls.create('alice','one','two',1,false))!
  const keys=['avatar.webp','post.webp','one.png']
  const readable=()=>keys.map(key=>social.canReadImage('bob',key))
  expect(readable()).toEqual([true,true,true])
  setStatus('alice','suspended')
  expect(readable()).toEqual([false,false,false])
  expect(social.snapshot('bob')).toMatchObject({posts:[],polls:[]})
  expect(await outfits.publicPolls.get(slug,'guest')).toBeNull()
  setStatus('alice','active')
  expect(readable()).toEqual([true,true,true])
  expect(await outfits.publicPolls.image(slug,'A')).not.toBeNull()
 })
 it('takes down reported content and revokes public links; private outfits revoke theirs too',async()=>{
  const p=poll()
  social.act('alice','settings',{username:'alice_style',avatar:'/uploads/avatar.webp',invitePolicy:'known'})
  await outfits.publicPolls.create('alice','one','two',1,false)
  social.act('alice','outfit-policy',{outfitId:'one',visibility:'friends',groupIds:[]})
  expect(await outfits.publicPolls.list('alice')).toHaveLength(1)
  social.act('bob','report',{targetId:'alice',reason:`[Bình chọn ${p.id}] Không phù hợp`})
  social.act('carol','report',{targetId:'alice',reason:'[Trang cá nhân] Ảnh không phù hợp'})
  const reports=social.moderationReports()
  const id=(from:string)=>reports.find(report=>report.from===from)!.id
  expect(social.takeDownReported(id('bob'))).toEqual({postsHidden:0,pollEnded:true,avatarCleared:false,linksRevoked:1})
  expect(social.snapshot('carol').polls).toEqual([])
  expect(social.takeDownReported(id('carol'))).toMatchObject({avatarCleared:true})
  expect(social.avatarOf('alice')).toBe('')
  expect(social.takeDownReported('ghost')).toBeNull()
  await outfits.publicPolls.create('alice','one','two',1,false)
  social.act('alice','outfit-policy',{outfitId:'one',visibility:'private',groupIds:[]})
  expect(await outfits.publicPolls.list('alice')).toEqual([])
 })
 it('caps groups per owner, members per group and open polls',()=>{
  const message=(fn:()=>unknown)=>{try{fn()}catch(caught){return (caught as {publicMessage?:string}).publicMessage}return null}
  connect('alice','bob')
  for(let index=0;index<MAX_GROUPS_PER_OWNER;index+=1)social.act('alice','group-save',{name:'Nhóm '+index,memberIds:[]})
  expect(message(()=>social.act('alice','group-save',{name:'Thừa',memberIds:[]}))).toBe(GROUP_LIMIT_MESSAGE)
  const tooMany=Array.from({length:MAX_GROUP_MEMBERS},(_,index)=>'friend-'+index)
  expect(message(()=>social.act('alice','group-save',{name:'Đông',memberIds:tooMany}))).toBe(GROUP_MEMBER_LIMIT_MESSAGE)
  const create=()=>social.act('alice','poll-create',{outfitIds:['one','two'],audience:'friends',hours:1})
  for(let index=0;index<MAX_OPEN_POLLS_PER_OWNER;index+=1)create()
  expect(message(create)).toBe(OPEN_POLL_LIMIT_MESSAGE)
 })
 it('counts ended polls towards the daily limit',()=>{
  connect('alice','bob')
  const now=Date.now();const clock=vi.spyOn(Date,'now').mockReturnValue(now)
  const create=()=>social.act('alice','poll-create',{outfitIds:['one','two'],audience:'friends',hours:1}).polls.find(p=>!p.closed)!
  try{
   for(let index=0;index<MAX_DAILY_POLLS_PER_OWNER;index+=1)social.act('alice','poll-close',{id:create().id})
   expect(create).toThrow(expect.objectContaining({statusCode:429,publicMessage:DAILY_POLL_LIMIT_MESSAGE}))
   clock.mockReturnValue(now+25*3600000)
   expect(create()).toBeTruthy()
  }finally{clock.mockRestore()}
 })
 it('only recipients vote; vote changes replace rather than accumulate',()=>{
  const p=poll()
  expect(social.snapshot('outsider').polls).toHaveLength(0)
  expect(()=>social.act('outsider','vote',{id:p.id,outfitId:'one'})).toThrow()
  social.act('bob','vote',{id:p.id,outfitId:'one'})
  expect(social.snapshot('carol').polls[0]!.votes).toHaveLength(0)
  social.act('bob','vote',{id:p.id,outfitId:'two'})
  social.act('carol','vote',{id:p.id,outfitId:'one'})
  expect(social.snapshot('bob').polls[0]!.votes).toHaveLength(2)
  expect(social.snapshot('alice').polls[0]!.votes.find(v=>v.user.id==='bob')?.outfitId).toBe('two')
 })
 it('revokes poll and media access on unfriend, even after reconnect',()=>{
  const p=poll()
  expect(social.canReadImage('bob','one.png')).toBe(true)
  expect(social.canReadImage('outsider','one.png')).toBe(false)
  social.act('alice','unfriend',{targetId:'bob'})
  expect(social.snapshot('bob').polls).toHaveLength(0)
  expect(social.canReadImage('bob','one.png')).toBe(false)
  connect('alice','bob')
  expect(()=>social.act('bob','vote',{id:p.id,outfitId:'one'})).toThrow()
 })
 it('blocks requests and removes notifications without notifying blocked user',()=>{
  poll();social.act('alice','block',{targetId:'bob'})
  expect(social.snapshot('bob').notifications).toHaveLength(0)
  expect(social.search('bob','user_alice')).toHaveLength(0)
  expect(()=>social.act('bob','request',{targetId:'alice',inviteCode:social.snapshot('alice').me.inviteCode})).toThrow()
 })
 it('searches by display name or username and ranks exact usernames first',()=>{
  auth.createUser({id:'viet',email:'viet@test.local',displayName:'Nguyễn Nam',passwordHash:'test',passwordSalt:'test',createdAt:new Date().toISOString()})
  social.snapshot('viet')
  social.act('alice','settings',{username:'alice_style',invitePolicy:'known'})
  social.act('carol','settings',{username:'alice_style_daily',invitePolicy:'known'})
  // Chỉ tìm trong bạn bè: người lạ không hiện.
  expect(social.search('bob','@ALICE_STYLE')).toEqual([])
  connect('bob','alice');connect('bob','carol');connect('bob','viet');connect('alice','carol')
  expect(social.search('bob','@ALICE_STYLE').map(person=>person.id)).toEqual(['alice','carol'])
  expect(social.search('bob','ice').map(person=>person.id)).toContain('alice')
  expect(social.search('bob','nguyen nam').map(person=>person.id)).toContain('viet')
  expect(social.search('alice','alice')).not.toContainEqual(expect.objectContaining({id:'alice'}))
  expect(social.search('bob','a')).toEqual([])
 })
 it('group membership gates media; leaving revokes access',()=>{
  connect('alice','bob');connect('alice','carol')
  const group=social.act('alice','group-save',{name:'Close',memberIds:['bob']}).groups[0]!
  social.act('alice','outfit-policy',{outfitId:'one',visibility:'groups',groupIds:[group.id]})
  expect(social.canReadImage('bob','one.png')).toBe(true)
  expect(social.canReadImage('carol','one.png')).toBe(false)
  expect(()=>social.act('bob','group-save',{id:group.id,name:'Steal',memberIds:[]})).toThrow()
  social.act('bob','group-leave',{id:group.id})
  expect(social.canReadImage('bob','one.png')).toBe(false)
 })
 it('expiration prevents votes and emits results once; owner saves winning outfit',()=>{
  const p=poll();social.act('bob','vote',{id:p.id,outfitId:'two'})
  expect(()=>social.act('alice','poll-winner',{id:p.id,outfitId:'two'})).toThrow()
  vi.useFakeTimers();vi.setSystemTime(p.expiresAt+1)
  expect(()=>social.act('bob','vote',{id:p.id,outfitId:'one'})).toThrow()
  const count=social.snapshot('bob').notifications.length
  expect(social.snapshot('bob').notifications).toHaveLength(count)
  expect(()=>social.act('alice','poll-winner',{id:p.id,outfitId:'one'})).toThrow()
  expect(social.act('alice','poll-winner',{id:p.id,outfitId:'two'}).policies.find(o=>o.outfitId==='two')?.official).toBe(true)
 })
 it('private reset and deletion revoke prior poll media access',()=>{
  poll()
  social.act('alice','outfit-policy',{outfitId:'one',visibility:'private'})
  expect(social.snapshot('bob').polls).toHaveLength(0)
  expect(social.canReadImage('bob','one.png')).toBe(false)
 })
 it('rejects more than 3 outfits, invalid audience and changes to others polls',()=>{
  const p=poll()
  expect(()=>social.act('alice','poll-create',{outfitIds:['one','two','three','four'],recipientIds:['bob'],hours:24})).toThrow()
  expect(()=>social.act('alice','poll-create',{outfitIds:['one'],recipientIds:['outsider'],hours:24})).toThrow()
  expect(()=>social.act('bob','poll-delete',{id:p.id})).toThrow()
 })
 it('ẩn bài/bình chọn với người báo cáo, xoá thông báo của mình, bình chọn kết thúc chỉ chủ thấy',()=>{
  const p=poll()
  social.act('alice','post-create',{imageUrls:['/uploads/r.webp'],caption:'Báo cáo thử',visibility:'friends',groupIds:[]})
  const post=social.snapshot('bob').posts[0]!
  expect(social.act('bob','report',{targetId:'alice',reason:'Spam quảng cáo',postId:post.id}).posts).toHaveLength(0)
  expect(social.act('bob','report',{targetId:'alice',reason:'Spam quảng cáo',pollId:p.id}).polls).toHaveLength(0)
  expect(social.snapshot('carol').posts).toHaveLength(1)
  expect(social.snapshot('carol').polls).toHaveLength(1)
  const notice=social.snapshot('carol').notifications[0]!
  social.act('bob','notification-delete',{id:notice.id})
  expect(social.snapshot('carol').notifications.map(n=>n.id)).toContain(notice.id)
  expect(social.act('carol','notification-delete',{id:notice.id}).notifications.map(n=>n.id)).not.toContain(notice.id)
  social.act('alice','poll-close',{id:p.id})
  expect(social.snapshot('carol').polls).toEqual([])
  expect(social.snapshot('alice').polls.map(x=>x.id)).toEqual([p.id])
  expect(social.act('carol','notification-delete',{}).notifications).toEqual([])
 })
 it('stores reports and limits minor invitation settings',()=>{
  const result=social.act('alice','settings',{username:'alice_1',birthDate:'2015-01-01',invitePolicy:'everyone'})
  expect(result.me.invitePolicy).toBe('known')
  expect(()=>social.act('bob','report',{targetId:'alice',reason:'Unsafe content'})).not.toThrow()
  const code=result.me.inviteCode;social.act('alice','rotate-invite',{})
  expect(()=>social.resolveInvite('bob',code)).toThrow()
 })
 it('accepts only stored image URLs for avatars and grants authenticated image access',()=>{
  expect(()=>social.act('alice','settings',{username:'alice_style',avatar:'🌿',invitePolicy:'known'})).toThrow()
  social.act('alice','settings',{username:'alice_style',avatar:'/uploads/avatar.webp',invitePolicy:'known'})
  expect(social.canReadImage('bob','avatar.webp')).toBe(true)
 })
 it('applies post privacy to both the feed and protected image route',()=>{
  connect('alice','bob')
  social.act('alice','post-create',{imageUrls:['/uploads/private.webp'],caption:'Riêng tư',visibility:'private',groupIds:[]})
  expect(social.snapshot('bob').posts).toHaveLength(0)
  expect(social.canReadImage('bob','private.webp')).toBe(false)
  social.act('alice','post-create',{imageUrls:['/uploads/friends.webp'],caption:'Bạn bè',visibility:'friends',groupIds:[]})
  expect(social.snapshot('bob').posts.map(post=>post.caption)).toContain('Bạn bè')
  expect(social.canReadImage('bob','friends.webp')).toBe(true)
  expect(social.snapshot('outsider').posts).toHaveLength(0)
 })
 it('shows creator posts only after following',()=>{
  social.publishCreatorPost({id:'koc-post-1',ownerId:'creator',caption:'Look mới',imageUrls:['/uploads/creator.webp'],createdAt:Date.now()})
  expect(social.snapshot('alice').creatorFeed).toHaveLength(0)
  const followed=social.act('alice','follow',{targetId:'creator'})
  expect(followed.creatorFeed[0]?.caption).toBe('Look mới')
  expect(followed.creators.find(item=>item.person.id==='creator')).not.toHaveProperty('followerCount')
  expect(social.canReadImage('alice','creator.webp')).toBe(true)
  social.act('alice','follow',{targetId:'boss'})
  connect('alice','boss')
  const poll=social.act('boss','image-poll-create',{imageUrls:['/uploads/koc-a.webp','/uploads/koc-b.webp'],title:'Chọn look',hours:24,visibility:'friends'}).polls[0]!
  expect(social.snapshot('alice').polls.some(item=>item.id===poll.id)).toBe(true)
  expect(()=>social.act('alice','vote',{id:poll.id,outfitId:poll.outfits[0]!.id})).not.toThrow()
 })
 it('creates a post or poll once when the app sends the same client id again',()=>{
  connect('alice','bob')
  const clientId='0b9c1f4e-6a55-4d0e-9f0b-2f4a7c1d8e90'
  const send=()=>social.act('alice','post-create',{clientId,imageUrls:['/uploads/a.webp'],caption:'Một lần',visibility:'friends'})
  send()
  expect(send().posts.filter(item=>item.caption==='Một lần').map(item=>item.id)).toEqual([clientId])
  const poll=()=>social.act('alice','image-poll-create',{clientId,imageUrls:['/uploads/a.webp','/uploads/b.webp'],recipientIds:['bob'],title:'Một lần',hours:24,visibility:'friends'})
  poll()
  expect(poll().polls.filter(item=>item.title==='Một lần')).toHaveLength(1)
  expect(()=>social.act('bob','post-create',{clientId,imageUrls:['/uploads/c.webp'],visibility:'friends'})).toThrow()
 })
 it('creates a poll directly from uploaded images',()=>{
  connect('alice','bob')
  const result=social.act('alice','image-poll-create',{imageUrls:['/uploads/a.webp','/uploads/b.webp'],recipientIds:['bob'],title:'Chọn ảnh',hours:24,visibility:'friends'})
  const created=result.polls.find(item=>item.title==='Chọn ảnh')!
  expect(created.outfits.map(item=>item.frontImageUrl)).toEqual(['/uploads/a.webp','/uploads/b.webp'])
  expect(social.canReadImage('bob','a.webp')).toBe(true)
  expect(social.canReadImage('outsider','a.webp')).toBe(false)
 })
 it('shows follower totals only to their owner, with no follower list or removal',()=>{
  social.act('alice','follow',{targetId:'creator'})
  social.act('bob','follow',{targetId:'creator'})
  expect(social.snapshot('alice').following.map(p=>p.id)).toEqual(['creator'])
  expect(social.snapshot('alice').followerCount).toBe(0)
  const own=social.snapshot('creator')
  expect(own.followerCount).toBe(2)
  expect(own.creators.find(item=>item.person.id==='creator')?.followerCount).toBe(2)
  expect(own.creators.find(item=>item.person.id==='boss')).not.toHaveProperty('followerCount')
  expect(social.snapshot('alice').creators.find(item=>item.person.id==='creator')).not.toHaveProperty('followerCount')
  expect(social.profile('creator','creator').followerCount).toBe(2)
  expect(social.profile('alice','creator')).not.toHaveProperty('followerCount')
  expect(social.profile('outsider','creator')).not.toHaveProperty('followerCount')
  expect('followers' in social).toBe(false)
  expect(()=>social.act('creator','remove-follower',{targetId:'bob'})).toThrow('Thao tác không hợp lệ.')
  expect(social.snapshot('creator').followerCount).toBe(2)
  expect(social.snapshot('bob').following.map(p=>p.id)).toEqual(['creator'])
 })
 it('blocks KOL/KOC from friends, follows, groups, polls and votes on the server, but not admins',()=>{
  const denied={statusCode:403,publicMessage:'Tài khoản KOL/KOC không dùng được tính năng này.'}
  const error=(fn:()=>unknown)=>{try{fn()}catch(caught){return caught}return null}
  social.act('alice','follow',{targetId:'boss'})
  connect('carol','boss')
  const bossPoll=social.act('boss','image-poll-create',{imageUrls:['/uploads/a.webp','/uploads/b.webp'],title:'Admin hỏi',hours:24,visibility:'friends'}).polls[0]!
  expect(error(()=>social.act('creator','request',{targetId:'alice',inviteCode:social.snapshot('alice').me.inviteCode}))).toMatchObject(denied)
  expect(error(()=>social.act('creator','group-save',{name:'Nhóm',memberIds:[]}))).toMatchObject(denied)
  expect(error(()=>social.act('creator','follow',{targetId:'boss'}))).toMatchObject(denied)
  expect(error(()=>social.act('creator','poll-create',{outfitIds:['one','two'],audience:'friends',hours:1}))).toMatchObject(denied)
  expect(error(()=>social.act('creator','image-poll-create',{imageUrls:['/uploads/c.webp','/uploads/d.webp'],hours:1,visibility:'friends'}))).toMatchObject(denied)
  expect(error(()=>social.act('creator','vote',{id:bossPoll.id,outfitId:bossPoll.outfits[0]!.id}))).toMatchObject(denied)
  expect(error(()=>social.act('creator','poll-audience',{id:bossPoll.id,audience:'friends'}))).toMatchObject(denied)
  // Lời mời gửi trước khi tài khoản thành KOC: KOC chỉ từ chối được.
  const setRole=(id:string,role:string)=>{const db=new Database(dbPath);db.prepare('UPDATE users SET role=? WHERE id=?').run(role,id);db.close()}
  setRole('creator','user')
  social.act('alice','request',{targetId:'creator',inviteCode:social.snapshot('creator').me.inviteCode})
  setRole('creator','koc')
  const incoming=social.snapshot('creator').incoming[0]!
  expect(error(()=>social.act('creator','request-response',{id:incoming.id,decision:'accept'}))).toMatchObject(denied)
  const declined=social.act('creator','request-response',{id:incoming.id,decision:'decline'})
  expect(declined.incoming).toEqual([]);expect(declined.friends).toEqual([])
  expect(social.snapshot('creator').following).toEqual([])
  expect(social.snapshot('creator').groups).toEqual([])
  // Admin vẫn dùng đủ tính năng.
  social.act('boss','follow',{targetId:'creator'})
  social.act('boss','request',{targetId:'bob',inviteCode:social.snapshot('bob').me.inviteCode})
  social.act('alice','request',{targetId:'boss',inviteCode:social.snapshot('boss').me.inviteCode})
  social.act('boss','request-response',{id:social.snapshot('boss').incoming[0]!.id,decision:'accept'})
  expect(social.snapshot('boss').friends.map(p=>p.id).sort()).toEqual(['alice','carol'])
  expect(social.act('boss','group-save',{name:'Admin',memberIds:['alice']}).groups).toHaveLength(1)
  const alicePoll=social.act('alice','image-poll-create',{imageUrls:['/uploads/e.webp','/uploads/f.webp'],recipientIds:['boss'],title:'Hỏi admin',hours:1,visibility:'friends'}).polls.find(item=>item.title==='Hỏi admin')!
  expect(social.act('boss','vote',{id:alicePoll.id,outfitId:alicePoll.outfits[0]!.id}).polls.find(item=>item.id===alicePoll.id)?.myVote).toBe(alicePoll.outfits[0]!.id)
 })
 it('keeps KOL/KOC out of friendships and polls, including ones made before the role change',()=>{
  const notFriendable={statusCode:403,publicMessage:'Tài khoản KOL/KOC không nhận lời mời kết bạn.'}
  const error=(fn:()=>unknown)=>{try{fn()}catch(caught){return caught}return null}
  const setRole=(id:string,role:string)=>{const db=new Database(dbPath);db.prepare('UPDATE users SET role=? WHERE id=?').run(role,id);db.close()}
  expect(error(()=>social.act('alice','request',{targetId:'creator',inviteCode:social.snapshot('creator').me.inviteCode}))).toMatchObject(notFriendable)
  // Lời mời KOC gửi khi còn là người dùng thường: người nhận không chấp nhận được nữa.
  setRole('creator','user')
  social.act('creator','request',{targetId:'carol',inviteCode:social.snapshot('carol').me.inviteCode})
  connect('alice','creator')
  const oldPoll=social.act('alice','poll-create',{outfitIds:['one','two'],audience:'friends',hours:1,title:'Trước khi thành KOC'}).polls[0]!
  setRole('creator','koc')
  expect(error(()=>social.act('carol','request-response',{id:social.snapshot('carol').incoming[0]!.id,decision:'accept'}))).toMatchObject(notFriendable)
  expect(social.snapshot('creator').polls.map(p=>p.id)).not.toContain(oldPoll.id)
  expect(social.snapshot('alice').polls.find(p=>p.id===oldPoll.id)?.recipients.map(p=>p.id)).toEqual([])
  connect('alice','bob')
  const fresh=social.act('alice','poll-create',{outfitIds:['one','two'],audience:'friends',hours:1,title:'Sau khi thành KOC'}).polls.find(p=>p.title==='Sau khi thành KOC')!
  expect(fresh.recipients.map(p=>p.id)).toEqual(['bob'])
  const image=social.act('alice','image-poll-create',{imageUrls:['/uploads/g.webp','/uploads/h.webp'],hours:1,visibility:'friends',recipientIds:['bob','creator'],title:'Ảnh'}).polls.find(p=>p.title==='Ảnh')!
  expect(image.recipients.map(p=>p.id)).toEqual(['bob'])
  expect(social.snapshot('creator').notifications.filter(n=>n.kind==='poll')).toHaveLength(0)
 })
 it('opens creator profiles publicly while keeping regular profiles friends-only',()=>{
  social.publishCreatorPost({id:'koc-post-2',ownerId:'creator',caption:'Look mới',imageUrls:['/uploads/look.webp'],createdAt:Date.now()})
  social.act('alice','follow',{targetId:'creator'})
  const view=social.profile('outsider','creator')
  expect(view.person.creator).toBe(true)
  expect(view).not.toHaveProperty('followerCount')
  expect(view).not.toHaveProperty('followingCount')
  expect(view.following).toBe(false)
  expect(view.posts.map(post=>post.caption)).toEqual(['Look mới'])
  expect(social.profile('alice','creator').following).toBe(true)
  expect(social.profile('outsider','alice').locked).toBe(true)
  social.act('outsider','block',{targetId:'creator'})
  expect(()=>social.profile('outsider','creator')).toThrow()
 })
 it('gates regular profiles by owner setting and limits outfit polls to 1–24 hours',()=>{
  expect(social.profile('outsider','alice').locked).toBe(true)
  social.act('alice','settings',{username:'alice_style',invitePolicy:'known',profileVisibility:'everyone'})
  expect(social.profile('outsider','alice').locked).toBe(false)
  connect('alice','bob');connect('alice','carol')
  const r=social.act('alice','poll-create',{outfitIds:['one','two'],audience:'friends_except',excludedIds:['carol'],hours:6,title:'Ghi chú'})
  const p=r.polls.find(item=>item.title==='Ghi chú')!
  expect(p.recipients.map(x=>x.id)).toEqual(['bob'])
  expect(social.profile('bob','alice').polls.map(x=>x.id)).toEqual([p.id])
  expect(social.profile('carol','alice').polls).toEqual([])
  expect(()=>social.act('alice','poll-create',{outfitIds:['one','two'],audience:'friends',hours:72})).toThrow()
  expect(p.audience).toBe('friends_except')
  expect(social.snapshot('bob').polls.find(item=>item.id===p.id)!.audience).toBeUndefined()
  const changed=social.act('alice','poll-audience',{id:p.id,audience:'friends'}).polls.find(item=>item.id===p.id)!
  expect(changed.audience).toBe('friends')
  expect(changed.recipients.map(x=>x.id).sort()).toEqual(['bob','carol'])
  expect(social.snapshot('carol').notifications.some(n=>n.kind==='poll'&&n.targetId===p.id)).toBe(true)
  expect(()=>social.act('bob','poll-audience',{id:p.id,audience:'friends'})).toThrow()
 })
 it('removes orphaned social data when an account is deleted',()=>{
  social.publishCreatorPost({id:'koc-post-3',ownerId:'creator',caption:'Tài khoản cũ',imageUrls:['/uploads/deleted.webp'],createdAt:Date.now()})
  social.act('alice','follow',{targetId:'creator'})
  const cleanup=new Database(dbPath)
  cleanup.prepare('DELETE FROM users WHERE id = ?').run('creator')
  cleanup.close()
  const snapshot=social.snapshot('alice')
  expect(snapshot.creatorFeed).toEqual([])
  expect(snapshot.creators.some(item=>item.person.id==='creator')).toBe(false)
  expect(snapshot.followingIds).not.toContain('creator')
 })
 it('sends KOC posts through review: post-create is blocked, publish and remove go through the service',()=>{
  expect(()=>social.act('creator','post-create',{imageUrls:['/uploads/direct.webp'],caption:'Đăng thẳng',visibility:'friends',groupIds:[]})).toThrow('Tài khoản KOL/KOC không dùng được tính năng này.')
  social.act('boss','post-create',{imageUrls:['/uploads/admin.webp'],caption:'Admin vẫn đăng được',visibility:'friends',groupIds:[]})
  const createdAt=Date.now()-1000
  social.publishCreatorPost({id:'koc-post-4',ownerId:'creator',caption:'Đã duyệt',imageUrls:['/uploads/approved.webp'],createdAt})
  social.publishCreatorPost({id:'koc-post-4',ownerId:'creator',caption:'Đã duyệt',imageUrls:['/uploads/approved.webp'],createdAt})
  social.act('alice','follow',{targetId:'creator'})
  const feed=social.snapshot('alice').creatorFeed.filter(post=>post.id==='koc-post-4')
  expect(feed).toHaveLength(1)
  expect(feed[0]).toMatchObject({caption:'Đã duyệt',visibility:'public',groupIds:[],createdAt})
  expect(social.canReadImage('outsider','approved.webp')).toBe(true)
  social.removeCreatorPost('koc-post-4')
  social.removeCreatorPost('koc-post-4')
  expect(social.snapshot('alice').creatorFeed.some(post=>post.id==='koc-post-4')).toBe(false)
  expect(social.canReadImage('outsider','approved.webp')).toBe(false)
 })
 it('delivers review notifications to the recipient regardless of requests, polls or blocks',()=>{
  social.act('creator','block',{targetId:'boss'})
  social.notify('creator','boss','koc-post-approved','p1')
  social.notify('creator','boss','koc-post-rejected','p2')
  social.notify('creator','boss','product-approved','x1')
  social.notify('creator','boss','product-rejected','x2')
  social.notify('ghost','boss','product-approved','x3')
  const notifications=social.snapshot('creator').notifications
  expect(notifications.map(n=>[n.kind,n.targetId,n.text])).toEqual([
   ['product-rejected','x2','Sản phẩm bạn đề xuất bị từ chối.'],
   ['product-approved','x1','Sản phẩm bạn đề xuất đã được duyệt.'],
   ['koc-post-rejected','p2','Bài đăng KOC của bạn bị từ chối. Xem lý do trong KOC Studio.'],
   ['koc-post-approved','p1','Bài đăng KOC của bạn đã được duyệt.'],
  ])
  const read=social.act('creator','notification-read',{id:notifications[0]!.id})
  expect(read.notifications.find(n=>n.id===notifications[0]!.id)?.read).toBe(true)
  expect(social.snapshot('boss').notifications).toEqual([])
 })
 it('shows "Lấy cảm hứng từ" on shared outfits only when credited, published and nobody is blocked with the KOC',()=>{
  const db=new Database(dbPath)
  db.exec("CREATE TABLE IF NOT EXISTS koc_posts (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, status TEXT NOT NULL)")
  db.prepare("INSERT INTO koc_posts VALUES ('post-1','creator','published')").run()
  outfits.saveOutfit('alice',{id:'one',frontImageUrl:'/uploads/one.png',frontImageKey:'one.png',backImageUrl:null,backImageKey:null,garmentIds:[],createdAt:new Date().toISOString(),kocItems:[],inspirationPostId:'post-1',inspirationCredit:true})
  const created=poll()
  const optionOne=(viewer:string)=>social.snapshot(viewer).polls.find(p=>p.id===created.id)?.outfits.find(o=>o.id==='one')
  const creatorName=social.snapshot('creator').me.username
  expect(optionOne('bob')?.inspiration).toEqual({postId:'post-1',koc:{id:'creator',name:'creator',username:creatorName}})
  expect(social.snapshot('bob').polls[0]!.outfits.find(o=>o.id==='two')?.inspiration).toBeUndefined()
  // Hồ sơ cũng dùng cùng quy tắc.
  expect(social.profile('bob','alice').outfits.find(o=>o.id==='one')?.inspiration?.postId).toBe('post-1')
  // Tắt ghi nguồn, bài chờ duyệt lại: không hiện.
  outfits.setInspirationCredit('alice','one',false)
  expect(optionOne('bob')?.inspiration).toBeUndefined()
  outfits.setInspirationCredit('alice','one',true)
  db.prepare("UPDATE koc_posts SET status='pending' WHERE id='post-1'").run()
  expect(optionOne('bob')?.inspiration).toBeUndefined()
  db.prepare("UPDATE koc_posts SET status='published' WHERE id='post-1'").run()
  // Người xem chặn KOC: chỉ người đó không thấy. KOC chặn chủ bộ đồ: không ai thấy.
  social.act('bob','block',{targetId:'creator'})
  expect(optionOne('bob')?.inspiration).toBeUndefined()
  expect(optionOne('carol')?.inspiration?.koc.id).toBe('creator')
  social.act('creator','block',{targetId:'alice'})
  expect(optionOne('carol')?.inspiration).toBeUndefined()
  expect(optionOne('alice')?.inspiration).toBeUndefined()
  db.close()
 })
 it('exposes follows and two-way blocks for the inspiration feed, plus public people without emails',()=>{
  social.act('alice','follow',{targetId:'creator'})
  social.act('bob','block',{targetId:'alice'})
  social.act('alice','block',{targetId:'carol'})
  const relations=social.relations('alice')
  expect(relations.followingIds).toEqual(['creator'])
  expect([...relations.blockedIds].sort()).toEqual(['bob','carol'])
  expect(social.relations('outsider')).toEqual({followingIds:[],blockedIds:[]})
  const people=social.publicPeople(['creator','ghost'])
  expect(Object.keys(people)).toEqual(['creator'])
  expect(people.creator).toMatchObject({id:'creator',name:'creator',koc:true,creator:true})
  expect(JSON.stringify(people)).not.toContain('@test.local')
 })
 it('reports which KOC posts are still on the feed after an admin hides or removes them',()=>{
  social.publishCreatorPost({id:'koc-a',ownerId:'creator',caption:'A',imageUrls:['/uploads/a.webp'],createdAt:Date.now()})
  social.publishCreatorPost({id:'koc-b',ownerId:'creator',caption:'B',imageUrls:['/uploads/b.webp'],createdAt:Date.now()})
  expect(social.visibleCreatorPostIds(['koc-a','koc-b','ghost'])).toEqual(['koc-a','koc-b'])
  social.removeCreatorPost('koc-a')
  expect(social.visibleCreatorPostIds(['koc-a','koc-b'])).toEqual(['koc-b'])
  social.hideUserPosts('creator')
  expect(social.visibleCreatorPostIds(['koc-b'])).toEqual([])
  expect(social.visibleCreatorPostIds([])).toEqual([])
 })
})

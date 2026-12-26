// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthStore, type PublicUser } from '../auth/auth-store.js'
import { AdminService } from './admin-service.js'
import { SqliteAdminRepository } from './sqlite-admin-repository.js'

describe('AdminService authorization',()=>{
  let directory:string
  let auth:AuthStore
  let repository:SqliteAdminRepository
  let service:AdminService
  let admin:PublicUser
  let member:PublicUser

  beforeEach(async()=>{
    directory=mkdtempSync(path.join(tmpdir(),'fitsy-admin-'))
    const databasePath=path.join(directory,'test.sqlite')
    auth=new AuthStore(databasePath)
    admin=auth.createUser({id:'admin',email:'owner@example.com',displayName:'Owner',passwordHash:'hash',passwordSalt:'salt',createdAt:new Date().toISOString(),role:'admin'})
    member=auth.createUser({id:'member',email:'member@example.com',displayName:'Member',passwordHash:'hash',passwordSalt:'salt',createdAt:new Date().toISOString()})
    repository=new SqliteAdminRepository(databasePath)
    service=new AdminService(repository,['owner@example.com'])
    admin=await service.resolveAuthenticatedUser(admin)
    member=await service.resolveAuthenticatedUser(member)
  })

  afterEach(()=>{repository.close();auth.close();rmSync(directory,{recursive:true,force:true})})

  it('bootstraps only configured emails and rejects ordinary users',async()=>{
    expect(admin.role).toBe('admin')
    expect(member.role).toBe('user')
    await expect(service.summary(member)).rejects.toMatchObject({statusCode:403})
    await expect(service.summary(admin)).resolves.toMatchObject({users:2,admins:1})
  })

  it('does not grant admin from an allowlisted email without trusted app metadata',async()=>{
    const impostor=auth.createUser({id:'impostor',email:'another-owner@example.com',displayName:'Impostor',passwordHash:'hash',passwordSalt:'salt',createdAt:new Date().toISOString()})
    const guarded=new AdminService(repository,['another-owner@example.com'])
    await expect(guarded.resolveAuthenticatedUser(impostor)).resolves.toMatchObject({role:'user'})
  })

  it('prevents self privilege changes and records changes to other accounts',async()=>{
    await expect(service.updateUser(admin,admin.id,{role:'user'})).rejects.toMatchObject({statusCode:400})
    await expect(service.updateUser(admin,member.id,{role:'koc'})).resolves.toMatchObject({role:'koc'})
    const audit=await service.audit(admin)
    expect(audit[0]).toMatchObject({action:'user.role_changed',actorId:'admin',targetId:'member',details:{from:'user',to:'koc'}})
  })

  it('blocks suspended accounts at authentication time',async()=>{
    await service.updateUser(admin,member.id,{status:'suspended'})
    await expect(service.resolveAuthenticatedUser(member)).rejects.toMatchObject({statusCode:403})
  })

  it('lets an admin set user credits and records the change',async()=>{
    await expect(service.updateUser(admin,member.id,{creditBalance:4})).resolves.toMatchObject({creditBalance:4})
    const audit=await service.audit(admin)
    expect(audit[0]).toMatchObject({action:'user.credits_changed',targetId:'member',details:{from:'10',to:'4'}})
  })

  it('lets an admin assign a plan, grants its credits and records the change',async()=>{
    await expect(service.updateUser(admin,member.id,{subscriptionPlan:'plus'})).resolves.toMatchObject({subscriptionPlan:'plus',creditBalance:60})
    const audit=await service.audit(admin)
    expect(audit[0]).toMatchObject({action:'user.plan_changed',targetId:'member',details:{from:'free',to:'plus'}})
  })
  it('lets only an admin mark a KOC as trusted, audits it and reports it through isKocTrusted',async()=>{
    expect(member).not.toHaveProperty('kocTrusted')
    expect(repository.getUser(member.id)).toMatchObject({kocTrusted:false})
    // Chỉ tài khoản KOC mới được đánh dấu; giá trị phải là boolean.
    await expect(service.updateUser(admin,member.id,{kocTrusted:true})).rejects.toMatchObject({statusCode:400})
    await expect(service.updateUser(admin,member.id,{kocTrusted:'yes'})).rejects.toMatchObject({statusCode:400})
    await service.updateUser(admin,member.id,{role:'koc'})
    const moderator=auth.createUser({id:'mod',email:'mod@example.com',displayName:'Mod',passwordHash:'hash',passwordSalt:'salt',createdAt:new Date().toISOString(),role:'moderator'})
    await expect(service.updateUser(await service.resolveAuthenticatedUser(moderator),member.id,{kocTrusted:true})).rejects.toMatchObject({statusCode:403})
    expect(await service.isKocTrusted(member.id)).toBe(false)
    await expect(service.updateUser(admin,member.id,{kocTrusted:true})).resolves.toMatchObject({role:'koc',kocTrusted:true})
    expect(await service.isKocTrusted(member.id)).toBe(true)
    expect((await service.audit(admin)).find(entry=>entry.action==='user.koc_trust_changed')).toMatchObject({targetId:'member',details:{from:'false',to:'true'}})
    // Không đổi gì thì không ghi nhật ký.
    await service.updateUser(admin,member.id,{kocTrusted:true})
    expect((await service.audit(admin)).filter(entry=>entry.action==='user.koc_trust_changed')).toHaveLength(1)
    // Hết là KOC thì không còn được tin cậy, dù cờ vẫn lưu.
    await service.updateUser(admin,member.id,{role:'user'})
    expect(await service.isKocTrusted(member.id)).toBe(false)
    await service.updateUser(admin,member.id,{kocTrusted:false})
    // Nhật ký sắp theo thời điểm (mili giây), nên tìm theo nội dung thay vì vị trí.
    expect((await service.audit(admin)).filter(entry=>entry.action==='user.koc_trust_changed').map(entry=>entry.details)).toEqual(expect.arrayContaining([{from:'false',to:'true'},{from:'true',to:'false'}]))
    expect(await service.isKocTrusted('missing')).toBe(false)
  })

  it('records audit entries for other modules',async()=>{
    await service.recordAudit(admin,'shop_product.approved','product-1',{from:'pending',to:'active'})
    expect((await service.audit(admin))[0]).toMatchObject({action:'shop_product.approved',actorId:'admin',actorEmail:'owner@example.com',targetId:'product-1',details:{from:'pending',to:'active'}})
  })

  it('lets a moderator search by name or exact email only',async()=>{
    const moderator:PublicUser={...member,id:'mod',email:'mod@example.com',role:'moderator'}
    const found=async(actor:PublicUser,search:string)=>(await service.users(actor,{search})).map(user=>user.id)
    expect(await found(moderator,'member@')).toEqual([])
    expect(await found(moderator,'%example%')).toEqual([])
    expect(await found(moderator,'Member@example.com')).toEqual(['member'])
    expect(await found(moderator,'Memb')).toEqual(['member'])
    expect((await service.users(moderator,{search:'Memb'}))[0]?.email).toBe('me•••@example.com')
    expect(await found(admin,'member@')).toEqual(['member'])
  })

  it('refuses to demote an admin that ADMIN_EMAILS would promote again, but still suspends them',async()=>{
    const other=auth.createUser({id:'other',email:'other@example.com',displayName:'Other',passwordHash:'hash',passwordSalt:'salt',createdAt:new Date().toISOString(),role:'admin'})
    const listed=new AdminService(repository,['owner@example.com','other@example.com'],0)
    await listed.resolveAuthenticatedUser(other)
    await expect(listed.updateUser(admin,'other',{role:'user'})).rejects.toMatchObject({statusCode:409,message:expect.stringContaining('ADMIN_EMAILS')})
    expect(repository.getUser('other')).toMatchObject({role:'admin'})
    await expect(listed.updateUser(admin,'other',{status:'suspended'})).resolves.toMatchObject({status:'suspended'})
    await listed.updateUser(admin,'other',{status:'active'})
    const unlisted=new AdminService(repository,['owner@example.com'],0)
    await expect(unlisted.updateUser(admin,'other',{role:'user'})).resolves.toMatchObject({role:'user'})
  })

  it('gives a re-created account only the free credits it had left',async()=>{
    const guarded=new AdminService(repository,[],0,'test-secret')
    await service.updateUser(admin,member.id,{creditBalance:2})
    await guarded.rememberDeletedAccount(member)
    auth.deleteUser(member.id)
    const create=(id:string,email:string)=>auth.createUser({id,email,displayName:'Again',passwordHash:'hash',passwordSalt:'salt',createdAt:new Date(Date.now()+1_000).toISOString()})
    const signIn=async(user:PublicUser)=>{await guarded.resolveAuthenticatedUser(user);return repository.getUser(user.id)!.creditBalance}
    const fresh=await signIn(create('stranger','stranger@example.com'))
    expect(await signIn(create('again','member+new@example.com'))).toBe(fresh-3)
    expect(await signIn(create('third','member+two@example.com'))).toBe(fresh-5)
    // Đăng nhập lại không trừ thêm lần nữa.
    expect(await signIn({...member,id:'again',email:'member+new@example.com'})).toBe(fresh-3)
  })

  it('gives no new free credits to an address its account has moved away from',async()=>{
    const guarded=new AdminService(repository,[],0,'test-secret')
    await guarded.rememberReleasedEmail(member)
    const moved=auth.updateEmail(member.id,'moved@example.com')
    await guarded.rememberDeletedAccount(moved)
    auth.deleteUser(member.id)
    const again=auth.createUser({id:'again',email:'member@example.com',displayName:'Again',passwordHash:'hash',passwordSalt:'salt',createdAt:new Date(Date.now()+1_000).toISOString()})
    const before=repository.getUser('again')!.creditBalance
    await guarded.resolveAuthenticatedUser(again)
    expect(repository.getUser('again')!.creditBalance).toBe(before-5)
  })

  it('hides reports about staff from moderators and keeps them open for admins',async()=>{
    await service.updateUser(admin,member.id,{role:'moderator'})
    const moderator:PublicUser={...member,role:'moderator'}
    const reports=[['about-me','member'],['about-admin','admin'],['about-user','someone']].map(([id,target])=>({id:id!,target:target!,from:'reporter',reason:'Spam',createdAt:1}))
    const social={moderationReports:()=>reports,resolveModerationReport:vi.fn(()=>true)}
    expect((await service.moderationReports(moderator,social)).map(report=>report.id)).toEqual(['about-user'])
    expect(await service.moderationReports(admin,social)).toHaveLength(3)
    await expect(service.moderationReports({...member,role:'user'},social)).rejects.toMatchObject({statusCode:403})
    await expect(service.moderate(moderator,social,'about-me',{status:'dismissed'})).rejects.toMatchObject({statusCode:404})
    expect(social.resolveModerationReport).not.toHaveBeenCalled()
    await service.moderate(admin,social,'about-me',{status:'dismissed'})
    expect(social.resolveModerationReport).toHaveBeenCalledTimes(1)
  })

  it('shares one profile sync between concurrent requests of the same user',async()=>{
    const fresh=new AdminService(repository,['owner@example.com'])
    const sync=vi.spyOn(repository,'syncUser')
    const users=await Promise.all(Array.from({length:6},()=>fresh.resolveAuthenticatedUser(member)))
    expect(sync).toHaveBeenCalledTimes(1)
    expect(new Set(users.map(user=>user.id))).toEqual(new Set(['member']))
  })

  it('answers 401 when the account behind a still-valid token was deleted',async()=>{
    const fresh=new AdminService(repository,['owner@example.com'])
    const missing=Object.assign(new Error('insert or update on table "profiles" violates foreign key constraint "profiles_id_fkey"'),{code:'23503',constraint:'profiles_id_fkey'})
    vi.spyOn(repository,'syncUser').mockRejectedValueOnce(missing)
    await expect(fresh.resolveAuthenticatedUser(member)).rejects.toMatchObject({statusCode:401})
  })

  it('still reports other database failures as server errors',async()=>{
    const fresh=new AdminService(repository,['owner@example.com'])
    const outage=Object.assign(new Error('connection terminated'),{code:'57P01'})
    vi.spyOn(repository,'syncUser').mockRejectedValueOnce(outage)
    await expect(fresh.resolveAuthenticatedUser(member)).rejects.toBe(outage)
  })
})

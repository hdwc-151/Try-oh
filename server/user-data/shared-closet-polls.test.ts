import { afterEach, beforeEach, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { PostgresUserDataRepository } from './postgres-user-data-repository.js'
import { DAILY_POLL_LINK_LIMIT_MESSAGE, LIVE_POLL_LINK_LIMIT_MESSAGE, MAX_BALLOTS_PER_LINK, MAX_DAILY_POLL_LINKS, MAX_LIVE_POLL_LINKS } from '../social/limits.js'

let db: TestDatabase
const owner='10000000-0000-4000-8000-000000000001'
const other='10000000-0000-4000-8000-000000000002'
const ids=['20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002'] as const
beforeEach(async()=>{db=await createTestDatabase();await db.createUser(owner,'owner@test.local');await db.createUser(other,'other@test.local')})
afterEach(async()=>db.close())
it('retains a saved title across devices and imports an old device label only once', async () => {
  const web = new PostgresUserDataRepository(db.pool)
  const phone = new PostgresUserDataRepository(db.pool)
  const id = ids[0]
  await web.saveOutfit(owner, {id, createdAt: new Date().toISOString(), frontImageKey: 'front', frontImageUrl: '/uploads/front', backImageKey: null, backImageUrl: null, garmentIds: []})
  expect(await web.renameOutfit(owner, id, 'Đi làm', true)).toBe(true)
  expect(await phone.renameOutfit(owner, id, 'Tên cũ', true)).toBe(false)
  expect((await phone.listSavedOutfits(owner))[0]?.title).toBe('Đi làm')
  expect(await phone.renameOutfit(other, id, 'Tài khoản khác')).toBe(false)
  expect(await phone.renameOutfit(owner, 'imported-1710000000000', 'Bộ cũ')).toBe(false)
  expect(await phone.renameOutfit(owner, id, '')).toBe(true)
  expect(await web.renameOutfit(owner, id, 'Tên cũ', true)).toBe(false)
  expect((await web.listSavedOutfits(owner))[0]?.title).toBe('')
})
it('shows only the selected photos until expiry and replaces a guest vote atomically',async()=>{
  const repo=new PostgresUserDataRepository(db.pool), store=repo.publicPolls
  for(const id of ids)await repo.saveOutfit(owner,{id,createdAt:new Date().toISOString(),frontImageKey:id+'.png',frontImageUrl:'/uploads/'+id+'.png',backImageKey:null,backImageUrl:null,garmentIds:[]})
  expect(await store.create(other,...ids,1,true)).toBeNull()
  expect(await store.create(owner,'imported-1710000000000',ids[1],1,true)).toBeNull()
  const {slug}= (await store.create(owner,...ids,1,true))!
  expect(await store.image(slug,'A')).toEqual({kind:'stored',key:ids[0]+'.png'})
  expect((await store.get(slug,'guest'))?.totals).toBeNull()
  await Promise.all([store.vote(slug,'guest','A'),store.vote(slug,'guest','A')])
  await store.vote(slug,'guest','A','fire')
  await store.vote(slug,'guest','B','fit')
  expect((await store.get(slug,'guest'))?.reactions).toEqual({fit:1})
  expect((await store.get(slug,'second'))?.reactions).toEqual({})
  expect((await store.get(slug,'guest'))?.totals).toEqual({A:0,B:1})
  expect((await store.get(slug,'second'))?.totals).toBeNull()
  expect(await store.revoke(other,slug)).toBe(false)
  await db.db.query('UPDATE public_poll_links SET expires=0 WHERE slug=$1',[slug])
  expect(await store.vote(slug,'late','A')).toBe(false)
  expect(await store.image(slug,'A')).toBeNull()
  // Hết hạn: liên kết công khai không còn lộ kết quả; chủ xem số phiếu trong danh sách của mình.
  expect(await store.get(slug,'late')).toMatchObject({expired:true,totals:null})
  expect((await store.list(owner)).find(row=>row.slug===slug)?.totals).toEqual({A:0,B:1})
  expect(await store.revoke(owner,slug)).toBe(true)
  expect(await store.get(slug,'guest')).toBeNull()
  const update = 'UPDATE saved_outfits SET front_image_key=NULL,front_image_url=$2 WHERE id=$1'
  await db.db.query(update,[ids[0],'https://example.invalid/remote.png'])
  expect(await store.create(owner,...ids,1,true)).toBeNull()
  await db.db.query(update,[ids[0],'/api/mock-images/front.svg?seed=abcdef123456'])
  const second=(await store.create(owner,...ids,1,true))!
  expect(await store.image(second.slug,'A')).toEqual({kind:'demo',seed:'abcdef123456'})
  await repo.deleteSavedOutfit(owner,ids[0])
  expect(await store.get(second.slug,'guest')).toBeNull()
})
it('caps live links, links per day and ballots per link',async()=>{
  const repo=new PostgresUserDataRepository(db.pool), store=repo.publicPolls
  for(const id of ids)await repo.saveOutfit(owner,{id,createdAt:new Date().toISOString(),frontImageKey:id+'.png',frontImageUrl:'/uploads/'+id+'.png',backImageKey:null,backImageUrl:null,garmentIds:[]})
  // Gửi song song vẫn không vượt được giới hạn.
  const created=await Promise.allSettled(Array.from({length:MAX_LIVE_POLL_LINKS+1},()=>store.create(owner,...ids,24,true)))
  expect(created.filter(result=>result.status==='fulfilled')).toHaveLength(MAX_LIVE_POLL_LINKS)
  await expect(store.create(owner,...ids,24,true)).rejects.toMatchObject({statusCode:409,publicMessage:LIVE_POLL_LINK_LIMIT_MESSAGE})
  const expire=()=>db.db.query('UPDATE public_poll_links SET expires=$1',[Date.now()-1000])
  for(let count=MAX_LIVE_POLL_LINKS;count<MAX_DAILY_POLL_LINKS;count+=1){
    await expire()
    expect(await store.create(owner,...ids,24,true)).not.toBeNull()
  }
  await expire()
  await expect(store.create(owner,...ids,24,true)).rejects.toMatchObject({statusCode:429,publicMessage:DAILY_POLL_LINK_LIMIT_MESSAGE})
  await db.db.query('DELETE FROM public_poll_links')

  const {slug}=(await store.create(owner,...ids,1,true))!
  await db.db.query("INSERT INTO public_poll_ballots(slug,voter,choice) SELECT $1,'khach-'||n,'A' FROM generate_series(1,$2::int) AS n",[slug,MAX_BALLOTS_PER_LINK])
  expect(await store.hasVoted(slug,'khach-1')).toBe(true)
  expect(await store.hasVoted(slug,'moi')).toBe(false)
  expect(await store.vote(slug,'moi','B')).toBe(false)
  expect(await store.vote(slug,'khach-1','B')).toBe(true)
  expect((await store.list(owner))[0]?.totals).toEqual({A:MAX_BALLOTS_PER_LINK-1,B:1})
})

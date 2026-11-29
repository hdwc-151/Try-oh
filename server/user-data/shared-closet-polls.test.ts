import { afterEach, beforeEach, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { PostgresUserDataRepository } from './postgres-user-data-repository.js'

let db: TestDatabase
const owner='10000000-0000-4000-8000-000000000001'
const other='10000000-0000-4000-8000-000000000002'
const ids=['20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002'] as const
beforeEach(async()=>{db=await createTestDatabase();await db.createUser(owner,'owner@test.local');await db.createUser(other,'other@test.local')})
afterEach(async()=>db.close())
it('applies one concurrent update and reads it through a second repository',async()=>{
  const web=new PostgresUserDataRepository(db.pool), mobile=new PostgresUserDataRepository(db.pool)
  const updates=await Promise.all([web.saveStarterCloset(owner,['one'],0),mobile.saveStarterCloset(owner,['two'],0)])
  expect(updates.filter(Boolean)).toHaveLength(1)
  const selected=await mobile.getStarterCloset(owner)
  expect(selected.revision).toBe(1)
  expect(await web.getStarterCloset(owner)).toEqual(selected)
  expect((await mobile.getStarterCloset(other)).revision).toBe(0)
})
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
  expect((await store.get(slug,'late'))?.totals).toEqual({A:0,B:1})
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

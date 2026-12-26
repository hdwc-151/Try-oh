import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { KocQueuePost, KocQueueProduct } from '../../../server/koc/types'
import { adminApi } from '../../services/admin-api'
import { AdminPage } from './AdminPage'

vi.mock('../../services/admin-api',()=>({adminApi:{summary:vi.fn(),users:vi.fn(),audit:vi.fn(),updateUser:vi.fn(),moderationReports:vi.fn(),resolveModerationReport:vi.fn(),kocPostQueue:vi.fn(),reviewKocPost:vi.fn(),productQueue:vi.fn(),reviewProduct:vi.fn()}}))

const admin={id:'admin',email:'owner@example.com',displayName:'Owner',createdAt:'2026-01-01T00:00:00.000Z',role:'admin' as const,status:'active' as const,creditBalance:10,subscriptionPlan:'free' as const}
const member={id:'member',email:'member@example.com',displayName:'Member',createdAt:'2026-01-02T00:00:00.000Z',lastSeenAt:null,role:'user' as const,status:'active' as const,creditBalance:10,subscriptionPlan:'free' as const,kocTrusted:false}
const kocMember={...member,id:'koc1',email:'koc@example.com',displayName:'Linh KOC',role:'koc' as const}

const pendingProduct={id:'p-pending',title:'Áo khoác jean',priceVnd:350000,imageUrl:'https://down-vn.img.susercontent.com/file/jean',status:'pending' as const,ownerId:'koc1',ownedByAdmin:false,buyUrl:'/go/p-pending'}
const activeProduct={...pendingProduct,id:'p-active',title:'Quần tây ống rộng',status:'active' as const,ownerId:'admin',ownedByAdmin:true,buyUrl:'/go/p-active'}
const basePost:KocQueuePost={id:'post-1',ownerId:'koc1',title:'Đi làm thứ Hai',caption:'Phối nhẹ nhàng',imageUrls:['/api/social/images/a.webp'],styleTags:['cong-so'],occasionTags:['di-lam'],status:'pending',reviewMode:'full',sampled:false,sampleCheckedAt:null,rightsConfirmed:true,affiliateDisclosed:true,scheduledAt:null,submittedAt:'2026-12-01T00:00:00.000Z',publishedAt:null,reviewedAt:null,rejectionReason:null,createdAt:'2026-12-01T00:00:00.000Z',updatedAt:'2026-12-01T00:00:00.000Z',items:[{position:0,imageIndex:0,label:'Quần',productId:'p-active',matchLevel:'exact',category:'bottoms',product:activeProduct}],owner:{id:'koc1',name:'Linh KOC',email:'koc@example.com',trusted:false},reportHidden:false,reports:[]}
const sampledPost:KocQueuePost={...basePost,id:'post-2',title:'Cuối tuần dạo phố',status:'published',reviewMode:'sampled',sampled:true,publishedAt:'2026-12-02T00:00:00.000Z',owner:{...basePost.owner,trusted:true}}
const queueProduct:KocQueueProduct={id:'p-pending',ownerId:'koc1',platform:'shopee',title:'Áo khoác jean',priceVnd:350000,imageUrl:null,affiliateUrl:'https://s.shopee.vn/abc',subId:null,status:'pending',reviewNote:null,reviewedBy:null,reviewedAt:null,createdAt:'2026-12-01T00:00:00.000Z',updatedAt:'2026-12-01T00:00:00.000Z',ownerName:'Linh KOC',ownerEmail:'koc@example.com'}
const checklistLabels=['Màu sắc','Kiểu dáng','Chất liệu','Thương hiệu']
const allChecked={color:true,style:true,material:true,brand:true}

describe('AdminPage',()=>{
  beforeEach(()=>{
    vi.mocked(adminApi.summary).mockResolvedValue({users:2,activeUsers:2,suspendedUsers:0,kocUsers:0,moderators:0,admins:1})
    vi.mocked(adminApi.users).mockResolvedValue([{...admin,lastSeenAt:null,kocTrusted:false},member,kocMember])
    vi.mocked(adminApi.audit).mockResolvedValue([])
    vi.mocked(adminApi.moderationReports).mockResolvedValue([])
    vi.mocked(adminApi.updateUser).mockResolvedValue({...member,role:'koc'})
    vi.mocked(adminApi.kocPostQueue).mockImplementation(async queue=>queue==='pending'?[basePost]:[sampledPost])
    vi.mocked(adminApi.productQueue).mockResolvedValue([queueProduct])
    vi.mocked(adminApi.reviewKocPost).mockResolvedValue(basePost)
    vi.mocked(adminApi.reviewProduct).mockResolvedValue({...queueProduct,status:'active'})
  })

  it('loads real admin data and updates another user role',async()=>{
    render(<AdminPage user={admin} onNavigate={vi.fn()}/>)
    expect(await screen.findByText('Tổng người dùng')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Người dùng'}))
    const roleSelect=await screen.findByRole('combobox',{name:'Role của member@example.com'})
    fireEvent.change(roleSelect,{target:{value:'koc'}})
    await waitFor(()=>expect(adminApi.updateUser).toHaveBeenCalledWith('member',{role:'koc'}))
  })

  it('does not call admin APIs for an ordinary account',async()=>{
    vi.clearAllMocks()
    render(<AdminPage user={{...admin,role:'user'}} onNavigate={vi.fn()}/>)
    expect(screen.getByText('Không có quyền truy cập')).toBeInTheDocument()
    await new Promise(resolve=>setTimeout(resolve,0))
    expect(adminApi.summary).not.toHaveBeenCalled()
  })

  it('lets an admin set the remaining credits of a user',async()=>{
    render(<AdminPage user={admin} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:'Người dùng'}))
    const input=await screen.findByRole('spinbutton',{name:'Credit của member@example.com'})
    fireEvent.change(input,{target:{value:'4'}})
    fireEvent.click(screen.getByRole('button',{name:'Lưu credit của member@example.com'}))
    await waitFor(()=>expect(adminApi.updateUser).toHaveBeenCalledWith('member',{creditBalance:4}))
  })

  it('only approves a pending KOC post after the full checklist',async()=>{
    render(<AdminPage user={admin} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:/Duyệt bài KOC \(2\)/}))
    const card=await screen.findByRole('article',{name:'Bài KOC Đi làm thứ Hai'})
    const approve=within(card).getByRole('button',{name:'Duyệt và đăng'})
    expect(approve).toBeDisabled()
    for(const label of checklistLabels.slice(0,3))fireEvent.click(within(card).getByRole('checkbox',{name:label}))
    expect(approve).toBeDisabled()
    fireEvent.click(within(card).getByRole('checkbox',{name:'Thương hiệu'}))
    expect(approve).toBeEnabled()
    fireEvent.click(approve)
    await waitFor(()=>expect(adminApi.reviewKocPost).toHaveBeenCalledWith('post-1',{decision:'approve',checklist:allChecked}))
  })

  it('keeps approval off while a tagged product is still pending and approves the product inline',async()=>{
    vi.mocked(adminApi.kocPostQueue).mockImplementation(async queue=>queue==='pending'?[{...basePost,items:[{...basePost.items[0],productId:'p-pending',product:pendingProduct}]}]:[])
    render(<AdminPage user={{...admin,role:'moderator'}} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:/Duyệt bài KOC/}))
    const card=await screen.findByRole('article',{name:'Bài KOC Đi làm thứ Hai'})
    for(const label of checklistLabels)fireEvent.click(within(card).getByRole('checkbox',{name:label}))
    expect(within(card).getByRole('button',{name:'Duyệt và đăng'})).toBeDisabled()
    fireEvent.click(within(card).getByRole('button',{name:'Duyệt sản phẩm Áo khoác jean'}))
    // Gửi kèm tên/ảnh người duyệt đang thấy để máy chủ không duyệt bản KOC vừa sửa.
    await waitFor(()=>expect(adminApi.reviewProduct).toHaveBeenCalledWith('p-pending',{decision:'approve',expected:{title:'Áo khoác jean',imageUrl:'https://down-vn.img.susercontent.com/file/jean'}}))
  })

  it('requires a reason before rejecting a pending KOC post',async()=>{
    render(<AdminPage user={admin} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:/Duyệt bài KOC/}))
    const card=await screen.findByRole('article',{name:'Bài KOC Đi làm thứ Hai'})
    fireEvent.click(within(card).getByRole('button',{name:'Từ chối'}))
    const reason=within(card).getByRole('textbox',{name:'Lý do từ chối (KOC sẽ thấy)'})
    const send=within(card).getByRole('button',{name:'Gửi từ chối'})
    fireEvent.change(reason,{target:{value:'Sai'}})
    expect(send).toBeDisabled()
    fireEvent.change(reason,{target:{value:'Ảnh sản phẩm khác màu'}})
    vi.mocked(adminApi.kocPostQueue).mockResolvedValue([])
    fireEvent.click(send)
    await waitFor(()=>expect(adminApi.reviewKocPost).toHaveBeenCalledWith('post-1',{decision:'reject',reason:'Ảnh sản phẩm khác màu'}))
    await waitFor(()=>expect(screen.queryByRole('article',{name:'Bài KOC Đi làm thứ Hai'})).not.toBeInTheDocument())
  })

  it('passes or unpublishes posts in the sampled queue',async()=>{
    render(<AdminPage user={admin} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:/Duyệt bài KOC/}))
    fireEvent.click(await screen.findByRole('button',{name:'Duyệt mẫu (1)'}))
    let card=await screen.findByRole('article',{name:'Bài KOC Cuối tuần dạo phố'})
    expect(within(card).getByText('KOC tin cậy')).toBeInTheDocument()
    for(const label of checklistLabels)fireEvent.click(within(card).getByRole('checkbox',{name:label}))
    fireEvent.click(within(card).getByRole('button',{name:'Đạt yêu cầu'}))
    await waitFor(()=>expect(adminApi.reviewKocPost).toHaveBeenCalledWith('post-2',{decision:'approve',checklist:allChecked}))

    card=await screen.findByRole('article',{name:'Bài KOC Cuối tuần dạo phố'})
    fireEvent.click(within(card).getByRole('button',{name:'Gỡ bài'}))
    fireEvent.change(within(card).getByRole('textbox',{name:'Lý do gỡ bài (KOC sẽ thấy)'}),{target:{value:'Sản phẩm không khớp ảnh'}})
    fireEvent.click(within(card).getByRole('button',{name:'Gỡ bài và báo KOC'}))
    await waitFor(()=>expect(adminApi.reviewKocPost).toHaveBeenCalledWith('post-2',{decision:'reject',reason:'Sản phẩm không khớp ảnh'}))
  })

  it('says a scheduled sampled post has not gone out yet',async()=>{
    vi.mocked(adminApi.kocPostQueue).mockImplementation(async queue=>queue==='pending'?[]:[{...sampledPost,status:'scheduled',publishedAt:null,scheduledAt:'2026-12-20T03:00:00.000Z'}])
    render(<AdminPage user={admin} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:/Duyệt bài KOC/}))
    fireEvent.click(await screen.findByRole('button',{name:'Duyệt mẫu (1)'}))
    const card=await screen.findByRole('article',{name:'Bài KOC Cuối tuần dạo phố'})
    expect(within(card).getByText(/^Sẽ tự đăng lúc/)).toBeInTheDocument()
    expect(within(card).queryByText(/Đã tự đăng/)).not.toBeInTheDocument()
  })

  it('tells the reviewer to reject a post whose product was rejected',async()=>{
    vi.mocked(adminApi.kocPostQueue).mockImplementation(async queue=>queue==='pending'?[{...basePost,items:[{...basePost.items[0],product:{...activeProduct,status:'rejected'}}]}]:[])
    render(<AdminPage user={admin} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:/Duyệt bài KOC/}))
    const card=await screen.findByRole('article',{name:'Bài KOC Đi làm thứ Hai'})
    for(const label of checklistLabels)fireEvent.click(within(card).getByRole('checkbox',{name:label}))
    expect(within(card).getByText(/Hãy từ chối bài để KOC đổi sản phẩm/)).toBeInTheDocument()
    expect(within(card).queryByRole('button',{name:/Duyệt sản phẩm/})).not.toBeInTheDocument()
    expect(within(card).getByRole('button',{name:'Duyệt và đăng'})).toBeDisabled()
  })

  it('shows the server error on the card when a review fails',async()=>{
    vi.mocked(adminApi.reviewKocPost).mockRejectedValueOnce(new Error('Còn sản phẩm chưa được duyệt.'))
    render(<AdminPage user={admin} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:/Duyệt bài KOC/}))
    const card=await screen.findByRole('article',{name:'Bài KOC Đi làm thứ Hai'})
    for(const label of checklistLabels)fireEvent.click(within(card).getByRole('checkbox',{name:label}))
    fireEvent.click(within(card).getByRole('button',{name:'Duyệt và đăng'}))
    expect(await within(card).findByText('Còn sản phẩm chưa được duyệt.')).toBeInTheDocument()
  })

  it('shows why a post was hidden by reports, with per-item counts, reasons and notes but no reporter',async()=>{
    const hidden:KocQueuePost={...basePost,id:'post-3',title:'Bị báo sai',reviewMode:'full',publishedAt:'2026-11-30T00:00:00.000Z',reportHidden:true,
      items:[...basePost.items,{position:1,imageIndex:0,label:'Áo len',productId:'p-active',matchLevel:'similar',category:null,product:activeProduct}],
      reports:[{position:0,label:'Quần',count:3,reasons:{'wrong-color':2,'other':1},notes:['Quần ngoài đời màu be chứ không phải trắng']},{position:5,label:'Túi cũ',count:1,reasons:{'wrong-brand':1},notes:[]}]}
    vi.mocked(adminApi.kocPostQueue).mockImplementation(async queue=>queue==='pending'?[hidden]:[])
    render(<AdminPage user={admin} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:/Duyệt bài KOC/}))
    const card=await screen.findByRole('article',{name:'Bài KOC Bị báo sai'})
    expect(within(card).getByText('Tạm ẩn do báo cáo')).toBeInTheDocument()
    expect(within(card).getByText('Quần/Váy')).toBeInTheDocument()
    const reported=within(card).getByText('Quần').closest('li') as HTMLElement
    expect(within(reported).getByText('3 lượt báo sản phẩm không đúng')).toBeInTheDocument()
    expect(within(reported).getByText('Sai màu · 2')).toBeInTheDocument()
    expect(within(reported).getByText('Lý do khác · 1')).toBeInTheDocument()
    expect(within(reported).getByText(/màu be chứ không phải trắng/)).toBeInTheDocument()
    const clean=within(card).getByText('Áo len').closest('li') as HTMLElement
    expect(within(clean).queryByText(/lượt báo/)).not.toBeInTheDocument()
    // Báo cáo của món không còn trong bài vẫn hiện.
    expect(within(card).getByText('Túi cũ')).toBeInTheDocument()
    expect(within(card).getByText('Sai thương hiệu · 1')).toBeInTheDocument()
    for(const label of checklistLabels)fireEvent.click(within(card).getByRole('checkbox',{name:label}))
    fireEvent.click(within(card).getByRole('button',{name:'Duyệt và đăng lại'}))
    await waitFor(()=>expect(adminApi.reviewKocPost).toHaveBeenCalledWith('post-3',{decision:'approve',checklist:allChecked}))
  })

  it('does not show the hidden banner for an ordinary pending post',async()=>{
    render(<AdminPage user={admin} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:/Duyệt bài KOC/}))
    const card=await screen.findByRole('article',{name:'Bài KOC Đi làm thứ Hai'})
    expect(within(card).queryByText('Tạm ẩn do báo cáo')).not.toBeInTheDocument()
    expect(within(card).queryByText(/lượt báo/)).not.toBeInTheDocument()
  })

  it('approves and rejects proposed products',async()=>{
    render(<AdminPage user={admin} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:/Duyệt sản phẩm \(1\)/}))
    let card=await screen.findByRole('article',{name:'Sản phẩm Áo khoác jean'})
    expect(within(card).getByRole('link',{name:/Xem trên Shopee/})).toHaveAttribute('href','https://s.shopee.vn/abc')
    fireEvent.click(within(card).getByRole('button',{name:'Duyệt'}))
    await waitFor(()=>expect(adminApi.reviewProduct).toHaveBeenCalledWith('p-pending',{decision:'approve',expected:{title:'Áo khoác jean',imageUrl:null}}))

    card=await screen.findByRole('article',{name:'Sản phẩm Áo khoác jean'})
    fireEvent.click(within(card).getByRole('button',{name:'Từ chối'}))
    const send=within(card).getByRole('button',{name:'Gửi từ chối'})
    expect(send).toBeDisabled()
    fireEvent.change(within(card).getByRole('textbox',{name:'Lý do từ chối (KOC sẽ thấy)'}),{target:{value:'Link không đúng sản phẩm'}})
    fireEvent.click(send)
    await waitFor(()=>expect(adminApi.reviewProduct).toHaveBeenCalledWith('p-pending',{decision:'reject',note:'Link không đúng sản phẩm',expected:{title:'Áo khoác jean',imageUrl:null}}))
  })

  it('shows empty review queues',async()=>{
    vi.mocked(adminApi.kocPostQueue).mockResolvedValue([])
    vi.mocked(adminApi.productQueue).mockResolvedValue([])
    render(<AdminPage user={admin} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:'Duyệt bài KOC'}))
    expect(await screen.findByText('Không có bài nào đang chờ duyệt.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Duyệt sản phẩm'}))
    expect(await screen.findByText('Không có sản phẩm nào đang chờ duyệt.')).toBeInTheDocument()
  })

  it('lets an admin mark a KOC as trusted',async()=>{
    render(<AdminPage user={admin} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:'Người dùng'}))
    const toggle=await screen.findByRole('button',{name:'KOC tin cậy của koc@example.com'})
    expect(toggle).toHaveAttribute('aria-pressed','false')
    expect(screen.queryByRole('button',{name:'KOC tin cậy của member@example.com'})).not.toBeInTheDocument()
    fireEvent.click(toggle)
    await waitFor(()=>expect(adminApi.updateUser).toHaveBeenCalledWith('koc1',{kocTrusted:true}))
  })

  it('does not let a moderator change the trusted flag',async()=>{
    render(<AdminPage user={{...admin,role:'moderator'}} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:'Người dùng'}))
    expect(await screen.findByRole('button',{name:'KOC tin cậy của koc@example.com'})).toBeDisabled()
  })
})

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { KocItemProduct, KocPost, KocPostStats, KocStats, KocStatsDay } from '../../../server/koc/types'
import type { SocialPost } from '../../../server/social/types'
import { setFeatureFlags } from '../../lib/features'
import { kocApi } from '../../services/koc-api'
import { shopApi } from '../../services/shop-api'
import { socialApi } from '../../services/social-api'
import { KocStudioPage } from './KocStudioPage'

// Theo dõi đang tạm ẩn mặc định; các test này kiểm tra lúc đã bật lại.
beforeAll(() => setFeatureFlags({ follow: true }))
vi.mock('../../services/social-api',()=>({socialApi:{snapshot:vi.fn(),act:vi.fn(),clearCache:vi.fn()}}))
vi.mock('../../services/koc-api',()=>({kocApi:{listPosts:vi.fn(),listProducts:vi.fn(),createPost:vi.fn(),updatePost:vi.fn(),submitPost:vi.fn(),withdrawPost:vi.fn(),deletePost:vi.fn(),stats:vi.fn(),postStats:vi.fn()}}))
vi.mock('../../services/shop-api',async(importOriginal)=>({...(await importOriginal<typeof import('../../services/shop-api')>()),shopApi:{create:vi.fn()}}))

const user={id:'user-1',email:'user@example.com',displayName:'Nam',createdAt:'2026-01-01T00:00:00.000Z',role:'user' as const,status:'active' as const}
const koc={...user,role:'koc' as const}
const snapshot={me:{id:'user-1',name:'Nam',username:'nam',avatar:'',birthDate:null,inviteCode:'code',invitePolicy:'known' as const,defaultVisibility:'private' as const, profileVisibility: 'friends' as const},friends:[],incoming:[],outgoing:[],groups:[],polls:[],blocked:[],notifications:[],policies:[],posts:[],creatorFeed:[] as SocialPost[],followingIds:[],followerCount:0,following:[],creators:[{person:{id:'koc-1',name:'KOC Lan',username:'lan',avatar:'',creator:true},following:false}]}

const product=(over:Partial<KocItemProduct>={}):KocItemProduct=>({id:'prod-1',title:'Áo sơ mi trắng',priceVnd:250000,imageUrl:null,status:'active',ownerId:'admin-1',ownedByAdmin:true,buyUrl:'/go/prod-1',...over})
const post=(over:Partial<KocPost>={}):KocPost=>({id:'p-1',ownerId:'user-1',title:'Outfit thứ Hai',caption:'',imageUrls:['/img/1.webp'],styleTags:[],occasionTags:[],status:'draft',reviewMode:null,sampled:false,sampleCheckedAt:null,rightsConfirmed:false,affiliateDisclosed:false,scheduledAt:null,submittedAt:null,publishedAt:null,reviewedAt:null,rejectionReason:null,createdAt:'2026-12-01T00:00:00.000Z',updatedAt:'2026-12-01T00:00:00.000Z',items:[],...over})
const legacy:SocialPost={id:'legacy-1',owner:{id:'user-1',name:'Nam',username:'nam',avatar:'',creator:true,koc:true},caption:'Bài cũ trước đây',imageUrls:['/img/old.webp'],visibility:'public',groupIds:[],createdAt:Date.parse('2026-10-01T00:00:00.000Z'),creator:true}

const day=(date:string,over:Partial<KocStatsDay>={}):KocStatsDay=>({day:date,views:0,itemSaves:0,remixes:0,clicks:0,newFollowers:null,...over})
const emptyStats=(days:7|30=7):KocStats=>({days,since:'2026-11-30',totals:{views:0,itemSaves:0,remixes:0,clicks:0},newFollowers:null,daily:Array.from({length:days},(_,index)=>day(`2026-12-${String(index+1).padStart(2,'0')}`)),topPosts:[]})

const tab=(name:RegExp)=>screen.getByRole('tab',{name})
const upload=()=>{
  const input=screen.getByLabelText('Chọn ảnh outfit')
  fireEvent.change(input,{target:{files:[new File(['x'],'look.png',{type:'image/png'})]}})
}

beforeAll(()=>{
  Object.assign(URL,{createObjectURL:vi.fn(()=>'blob:look'),revokeObjectURL:vi.fn()})
})

describe('KocStudioPage',()=>{
  beforeEach(()=>{
    vi.clearAllMocks()
    vi.mocked(socialApi.snapshot).mockResolvedValue(snapshot)
    vi.mocked(socialApi.act).mockResolvedValue({...snapshot,followingIds:['koc-1'],creators:[{...snapshot.creators[0],following:true}]})
    vi.mocked(kocApi.listPosts).mockResolvedValue({items:[]})
    vi.mocked(kocApi.stats).mockImplementation(async(days)=>emptyStats(days))
    vi.mocked(kocApi.listProducts).mockResolvedValue([product(),product({id:'prod-2',title:'Quần jean ống rộng',status:'pending',ownerId:'user-1',ownedByAdmin:false,buyUrl:'/go/prod-2'})])
  })
  afterEach(()=>{ window.history.replaceState(null,'','/') })

  it('shows creators and follows from the real social API',async()=>{
    render(<KocStudioPage user={user} onNavigate={vi.fn()}/>)
    expect(await screen.findByText('KOC Lan')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Theo dõi'}))
    expect(socialApi.act).toHaveBeenCalledWith('follow',{targetId:'koc-1'})
    expect(screen.queryByText(/người theo dõi/)).not.toBeInTheDocument()
    expect(kocApi.listPosts).not.toHaveBeenCalled()
  })

  it('shows a KOC their follower total and status tabs with counts, including legacy posts',async()=>{
    vi.mocked(socialApi.snapshot).mockResolvedValue({...snapshot,followerCount:7,creators:[],creatorFeed:[legacy,{...legacy,id:'p-pub',caption:'Bản xã hội của bài KOC'}]})
    vi.mocked(kocApi.listPosts).mockResolvedValue({items:[
      post({id:'p-draft',title:'Nháp 1'}),
      post({id:'p-pending',title:'Chờ 1',status:'pending',submittedAt:'2026-12-02T00:00:00.000Z'}),
      post({id:'p-pub',title:'Đã đăng 1',status:'published',publishedAt:'2026-12-03T00:00:00.000Z'}),
      post({id:'p-rej',title:'Từ chối 1',status:'rejected',rejectionReason:'Ảnh mờ'}),
    ],legacyCount:1})
    render(<KocStudioPage user={koc} onNavigate={vi.fn()}/>)
    expect(await screen.findByText('7')).toBeInTheDocument()
    expect(await screen.findByText('Bài cũ trước đây')).toBeInTheDocument()
    expect(tab(/Tất cả/)).toHaveTextContent('5')
    expect(tab(/Nháp/)).toHaveTextContent('1')
    expect(tab(/Đã lên lịch/)).toHaveTextContent('0')
    expect(tab(/Đã đăng/)).toHaveTextContent('2')
    // Bài KOC đã đăng không bị tính trùng là bài cũ.
    expect(screen.queryByText('Bản xã hội của bài KOC')).not.toBeInTheDocument()
    expect(screen.queryByRole('button',{name:/Tạo bình chọn/})).not.toBeInTheDocument()

    fireEvent.click(tab(/Đã đăng/))
    expect(tab(/Đã đăng/)).toHaveAttribute('aria-selected','true')
    expect(screen.getByRole('article',{name:/Đã đăng 1/})).toBeInTheDocument()
    expect(screen.queryByRole('article',{name:/Nháp 1/})).not.toBeInTheDocument()
    expect(screen.getByText('Bài cũ trước đây')).toBeInTheDocument()

    fireEvent.keyDown(tab(/Đã đăng/),{key:'ArrowRight'})
    expect(tab(/Bị từ chối/)).toHaveAttribute('aria-selected','true')
    expect(screen.getByText('Ảnh mờ')).toBeInTheDocument()
    expect(screen.queryByText('Bài cũ trước đây')).not.toBeInTheDocument()
  })

  it('shows an error with retry when posts fail to load',async()=>{
    vi.mocked(kocApi.listPosts).mockRejectedValueOnce(new Error('Mất kết nối.'))
    render(<KocStudioPage user={koc} onNavigate={vi.fn()}/>)
    expect(await screen.findByText(/Mất kết nối\./)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Thử lại'}))
    expect(await screen.findByText(/Bạn chưa có bài nào/)).toBeInTheDocument()
  })

  it('creates a draft with images and a labelled item',async()=>{
    vi.mocked(kocApi.createPost).mockImplementation(async(_files,input)=>post({id:'p-new',title:input.title,items:[{position:0,imageIndex:0,label:'Áo khoác',productId:null,matchLevel:'exact',category:null,product:null}]}))
    render(<KocStudioPage user={koc} onNavigate={vi.fn()}/>)
    await screen.findByText(/Bạn chưa có bài nào/)
    fireEvent.click(screen.getByRole('button',{name:/Tạo bài/}))
    fireEvent.click(screen.getByRole('button',{name:/Tiếp tục/}))
    expect(screen.getByText('Hãy thêm ít nhất một ảnh.')).toBeInTheDocument()
    upload()
    expect(screen.getByAltText('Ảnh 1')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:/Tiếp tục/}))
    fireEvent.click(screen.getByRole('button',{name:/Thêm món/}))
    fireEvent.click(screen.getByRole('button',{name:/Lưu nháp/}))
    expect(screen.getByText(/Mỗi món cần có tên/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Tên món 1'),{target:{value:'Áo khoác'}})
    fireEvent.click(screen.getByRole('button',{name:/Lưu nháp/}))
    await waitFor(()=>expect(kocApi.createPost).toHaveBeenCalledTimes(1))
    const [files,input]=vi.mocked(kocApi.createPost).mock.calls[0]
    expect(files).toHaveLength(1)
    expect(input.items).toEqual([{imageIndex:0,label:'Áo khoác',productId:null,matchLevel:'exact',category:null}])
    expect(await screen.findByText('Đã lưu nháp.')).toBeInTheDocument()
    expect(tab(/Nháp/)).toHaveTextContent('1')
    expect(screen.queryByRole('heading',{name:/Bước/})).not.toBeInTheDocument()
  })

  it('picks a product, searches, proposes a new one and sets the match level',async()=>{
    vi.mocked(shopApi.create).mockResolvedValue({id:'prod-new',ownerId:'user-1',title:'Túi tote',priceVnd:null,imageUrl:null,affiliateUrl:'https://s.shopee.vn/x',subId:null,status:'pending',clickCount:0,createdAt:'2026-12-05T00:00:00.000Z'} as unknown as Awaited<ReturnType<typeof shopApi.create>>)
    vi.mocked(kocApi.createPost).mockImplementation(async()=>post({id:'p-new'}))
    render(<KocStudioPage user={koc} onNavigate={vi.fn()}/>)
    await screen.findByText(/Bạn chưa có bài nào/)
    fireEvent.click(screen.getByRole('button',{name:/Tạo bài/}))
    upload()
    fireEvent.click(screen.getByRole('button',{name:/Tiếp tục/}))
    fireEvent.click(screen.getByRole('button',{name:/Thêm món/}))
    fireEvent.change(screen.getByLabelText('Tên món 1'),{target:{value:'Quần'}})
    fireEvent.click(screen.getByRole('button',{name:'Chọn sản phẩm cho món 1'}))
    const picker=await screen.findByRole('list',{name:'Sản phẩm gắn được'})
    expect(within(picker).getByText('Chờ duyệt')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox',{name:'Tìm sản phẩm'}),{target:{value:'quan jean'}})
    expect(within(picker).queryByText('Áo sơ mi trắng')).not.toBeInTheDocument()
    fireEvent.click(within(picker).getByRole('button',{name:/Quần jean ống rộng/}))
    expect(screen.getByText('Quần jean ống rộng')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio',{name:'Món tương tự'}))
    expect(screen.getByRole('radio',{name:'Món tương tự'})).toBeChecked()
    const category=within(screen.getByRole('listitem',{name:'Món 1'})).getByRole('combobox',{name:'Loại món'})
    expect(category).toHaveValue('')
    expect(within(category).getAllByRole('option').map(option=>option.textContent)).toEqual(['Không chọn','Áo','Áo khoác','Quần/Váy','Đồ một mảnh','Giày','Phụ kiện'])
    fireEvent.change(category,{target:{value:'bottoms'}})

    fireEvent.click(screen.getByRole('button',{name:/Thêm món/}))
    fireEvent.change(screen.getByLabelText('Tên món 2'),{target:{value:'Túi'}})
    fireEvent.click(screen.getByRole('button',{name:'Chọn sản phẩm cho món 2'}))
    fireEvent.click(await screen.findByRole('button',{name:/Đề xuất sản phẩm mới/}))
    fireEvent.change(screen.getByLabelText('Link tiếp thị Shopee'),{target:{value:'https://s.shopee.vn/x'}})
    fireEvent.change(screen.getByLabelText('Tên sản phẩm'),{target:{value:'Túi tote'}})
    fireEvent.click(screen.getByRole('button',{name:/Thêm và chọn/}))
    await waitFor(()=>expect(shopApi.create).toHaveBeenCalledWith({affiliateUrl:'https://s.shopee.vn/x',title:'Túi tote',priceVnd:undefined,imageUrl:undefined}))
    expect(await screen.findByText('Túi tote')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button',{name:/Lưu nháp/}))
    await waitFor(()=>expect(kocApi.createPost).toHaveBeenCalled())
    expect(vi.mocked(kocApi.createPost).mock.calls[0][1].items).toEqual([
      {imageIndex:0,label:'Quần',productId:'prod-2',matchLevel:'similar',category:'bottoms'},
      {imageIndex:0,label:'Túi',productId:'prod-new',matchLevel:'exact',category:null},
    ])
  })

  it('blocks submit with clear messages, then submits and shows trusted copy when published',async()=>{
    vi.mocked(kocApi.createPost).mockImplementation(async(_files,input)=>post({id:'p-new',title:input.title}))
    vi.mocked(kocApi.submitPost).mockResolvedValue(post({id:'p-new',title:'Outfit đi chơi',status:'published',reviewMode:'sampled',publishedAt:'2026-12-06T00:00:00.000Z'}))
    render(<KocStudioPage user={koc} onNavigate={vi.fn()}/>)
    await screen.findByText(/Bạn chưa có bài nào/)
    fireEvent.click(screen.getByRole('button',{name:/Tạo bài/}))
    upload()
    fireEvent.click(screen.getByRole('button',{name:/Gửi duyệt/}))
    expect(screen.getByRole('heading',{name:/Bước 2\/3/})).toBeInTheDocument()
    expect(screen.getByText('Hãy gắn ít nhất một món đồ.')).toBeInTheDocument()
    expect(screen.getByText(/Còn 2 lỗi ở bước khác/)).toBeInTheDocument()
    expect(kocApi.createPost).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button',{name:/Thêm món/}))
    fireEvent.change(screen.getByLabelText('Tên món 1'),{target:{value:'Áo'}})
    fireEvent.click(screen.getByRole('button',{name:'Chọn sản phẩm cho món 1'}))
    fireEvent.click(await screen.findByRole('button',{name:/Áo sơ mi trắng/}))
    fireEvent.click(screen.getByRole('button',{name:/Gửi duyệt/}))
    expect(screen.getByRole('heading',{name:/Bước 3\/3/})).toBeInTheDocument()
    expect(screen.getByText('Hãy đặt tiêu đề cho bài.')).toBeInTheDocument()
    expect(screen.getByText(/Hãy tích cả hai ô xác nhận/)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Tiêu đề'),{target:{value:'Outfit đi chơi'}})
    fireEvent.click(screen.getByRole('button',{name:'Đi chơi'}))
    fireEvent.click(screen.getByLabelText('Tôi có quyền sử dụng các ảnh này'))
    fireEvent.click(screen.getByLabelText(/Tôi công bố bài có link tiếp thị liên kết/))
    fireEvent.click(screen.getByRole('button',{name:/Gửi duyệt/}))
    await waitFor(()=>expect(kocApi.submitPost).toHaveBeenCalledWith('p-new'))
    expect(vi.mocked(kocApi.createPost).mock.calls[0][1]).toMatchObject({title:'Outfit đi chơi',occasionTags:['di-choi'],rightsConfirmed:true,affiliateDisclosed:true,scheduledAt:null})
    expect(await screen.findByText(/KOC tin cậy nên bài đã được đăng ngay/)).toBeInTheDocument()
    expect(tab(/Đã đăng/)).toHaveAttribute('aria-selected','true')
  })

  it('shows the server error and keeps the editor open when submit is refused',async()=>{
    const draft=post({id:'p-1',title:'Outfit',rightsConfirmed:true,affiliateDisclosed:true,items:[{position:0,imageIndex:0,label:'Áo',productId:'prod-1',matchLevel:'exact',category:null,product:product()}]})
    vi.mocked(kocApi.listPosts).mockResolvedValue({items:[draft]})
    vi.mocked(kocApi.updatePost).mockResolvedValue(draft)
    vi.mocked(kocApi.submitPost).mockRejectedValue(new Error('Sản phẩm này không gắn được.'))
    render(<KocStudioPage user={koc} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:'Sửa bài Outfit'}))
    fireEvent.click(screen.getByRole('button',{name:/Gửi duyệt/}))
    expect(await screen.findByText('Sản phẩm này không gắn được.')).toBeInTheDocument()
    expect(kocApi.updatePost).toHaveBeenCalledWith('p-1',expect.objectContaining({title:'Outfit'}))
    expect(screen.getByRole('heading',{name:/Bước/})).toBeInTheDocument()
  })

  it('shows the rejection reason and lets the KOC edit the post',async()=>{
    const rejected=post({id:'p-rej',title:'Outfit dạo phố',status:'rejected',rejectionReason:'Sản phẩm không khớp màu áo.',items:[{position:0,imageIndex:0,label:'Áo',productId:'prod-1',matchLevel:'exact',category:null,product:product()}]})
    vi.mocked(kocApi.listPosts).mockResolvedValue({items:[rejected]})
    vi.mocked(kocApi.updatePost).mockResolvedValue({...rejected,status:'draft',title:'Outfit dạo phố mới'})
    render(<KocStudioPage user={koc} onNavigate={vi.fn()}/>)
    expect(await screen.findByText('Sản phẩm không khớp màu áo.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:'Sửa bài Outfit dạo phố'}))
    expect(screen.getAllByText('Sản phẩm không khớp màu áo.')).toHaveLength(2)
    expect(screen.getByText(/Ảnh không đổi được/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button',{name:/Bước 3/}))
    fireEvent.change(screen.getByLabelText('Tiêu đề'),{target:{value:'Outfit dạo phố mới'}})
    fireEvent.click(screen.getByRole('button',{name:/Lưu nháp/}))
    await waitFor(()=>expect(kocApi.updatePost).toHaveBeenCalledWith('p-rej',expect.objectContaining({title:'Outfit dạo phố mới',items:[{imageIndex:0,label:'Áo',productId:'prod-1',matchLevel:'exact',category:null}]})))
    expect(kocApi.createPost).not.toHaveBeenCalled()
    expect(await screen.findByText('Đã lưu nháp.')).toBeInTheDocument()
    expect(tab(/Nháp/)).toHaveTextContent('1')
  })

  it('keeps the saved item type when editing and lets the KOC clear it',async()=>{
    const draft=post({id:'p-cat',title:'Outfit có loại',items:[{position:0,imageIndex:0,label:'Giày trắng',productId:'prod-1',matchLevel:'exact',category:'shoes',product:product()}]})
    vi.mocked(kocApi.listPosts).mockResolvedValue({items:[draft]})
    vi.mocked(kocApi.updatePost).mockResolvedValue(draft)
    render(<KocStudioPage user={koc} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:'Sửa bài Outfit có loại'}))
    fireEvent.click(screen.getByRole('button',{name:/Bước 2/}))
    const category=screen.getByRole('combobox',{name:'Loại món'})
    expect(category).toHaveValue('shoes')
    fireEvent.click(screen.getByRole('button',{name:/Lưu nháp/}))
    await waitFor(()=>expect(kocApi.updatePost).toHaveBeenCalledTimes(1))
    expect(vi.mocked(kocApi.updatePost).mock.calls[0][1].items[0]).toMatchObject({category:'shoes'})
    // Mở lại bài rồi bỏ chọn loại món.
    fireEvent.click(await screen.findByRole('button',{name:'Sửa bài Outfit có loại'}))
    fireEvent.click(screen.getByRole('button',{name:/Bước 2/}))
    fireEvent.change(screen.getByRole('combobox',{name:'Loại món'}),{target:{value:''}})
    fireEvent.click(screen.getByRole('button',{name:/Lưu nháp/}))
    await waitFor(()=>expect(kocApi.updatePost).toHaveBeenCalledTimes(2))
    expect(vi.mocked(kocApi.updatePost).mock.calls[1][1].items[0]).toMatchObject({category:null})
  })

  it('withdraws a pending post back to draft',async()=>{
    const pending=post({id:'p-pend',title:'Outfit chờ',status:'pending',submittedAt:'2026-12-02T00:00:00.000Z'})
    vi.mocked(kocApi.listPosts).mockResolvedValue({items:[pending]})
    vi.mocked(kocApi.withdrawPost).mockResolvedValue({...pending,status:'draft'})
    render(<KocStudioPage user={koc} onNavigate={vi.fn()}/>)
    fireEvent.click(await screen.findByRole('button',{name:'Rút lại bài Outfit chờ'}))
    await waitFor(()=>expect(kocApi.withdrawPost).toHaveBeenCalledWith('p-pend'))
    expect(await screen.findByText(/Đã rút bài về nháp/)).toBeInTheDocument()
    expect(tab(/Chờ duyệt/)).toHaveTextContent('0')
    expect(screen.getByRole('button',{name:'Sửa bài Outfit chờ'})).toBeInTheDocument()
  })

  it('deletes a legacy post through the social API after confirmation',async()=>{
    vi.mocked(socialApi.snapshot).mockResolvedValue({...snapshot,creatorFeed:[legacy]})
    vi.mocked(socialApi.act).mockResolvedValue({...snapshot,creatorFeed:[]})
    render(<KocStudioPage user={koc} onNavigate={vi.fn()}/>)
    await screen.findByText('Bài cũ trước đây')
    fireEvent.click(screen.getByRole('button',{name:'Xoá bài đăng'}))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button',{name:'Xoá'}))
    await waitFor(()=>expect(socialApi.act).toHaveBeenCalledWith('post-delete',{id:'legacy-1'}))
    await waitFor(()=>expect(screen.queryByText('Bài cũ trước đây')).not.toBeInTheDocument())
  })

  it('opens the post from the /koc?post deep link and shows a preview',async()=>{
    window.history.replaceState(null,'','/koc?post=p-sch')
    vi.mocked(kocApi.listPosts).mockResolvedValue({items:[
      post({id:'p-d',title:'Nháp'}),
      post({id:'p-sch',title:'Hẹn giờ',status:'scheduled',scheduledAt:'2026-12-20T03:00:00.000Z',items:[{position:0,imageIndex:0,label:'Váy',productId:'prod-1',matchLevel:'similar',category:'onepiece',product:product({title:'Váy hoa'})}]}),
    ]})
    render(<KocStudioPage user={koc} onNavigate={vi.fn()}/>)
    await waitFor(()=>expect(tab(/Đã lên lịch/)).toHaveAttribute('aria-selected','true'))
    const card=screen.getByRole('article',{name:/Hẹn giờ/})
    await waitFor(()=>expect(card).toHaveFocus())
    fireEvent.click(within(card).getByRole('button',{name:/Xem trước/}))
    const dialog=screen.getByRole('dialog',{name:/người xem sẽ thấy/i})
    expect(within(dialog).getByText('Món tương tự')).toBeInTheDocument()
    expect(within(dialog).getByText(/Váy hoa/)).toBeInTheDocument()
    expect(within(dialog).getByText(/Đồ một mảnh/)).toBeInTheDocument()
    fireEvent.keyDown(window,{key:'Escape'})
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows anonymous stats with a range toggle, a chart with a table view and the top posts',async()=>{
    const published=post({id:'p-pub',title:'Outfit cuối tuần',status:'published',publishedAt:'2026-12-03T00:00:00.000Z'})
    vi.mocked(kocApi.listPosts).mockResolvedValue({items:[published]})
    vi.mocked(kocApi.stats).mockImplementation(async(days)=>({...emptyStats(days),totals:{views:12,itemSaves:3,remixes:2,clicks:5},newFollowers:4,
      daily:emptyStats(days).daily.map((item,index)=>index===2?{...item,views:12,newFollowers:4}:{...item,newFollowers:0}),
      topPosts:[{postId:'p-pub',title:'Outfit cuối tuần',coverUrl:'/img/1.webp',status:'published',views:12,itemSaves:3,remixes:2,clicks:5}]}))
    const postStats:KocPostStats={postId:'p-pub',days:7,since:'2026-11-30',totals:{views:12,itemSaves:3,remixes:2,clicks:5},daily:emptyStats().daily,
      items:[{position:0,label:'Áo',productTitle:'Áo sơ mi trắng',itemSaves:3,remixes:2,clicks:5}]}
    vi.mocked(kocApi.postStats).mockResolvedValue(postStats)
    render(<KocStudioPage user={koc} onNavigate={vi.fn()}/>)

    const section=await screen.findByRole('region',{name:'Số liệu'})
    expect(await within(section).findByText('12',{selector:'b'})).toBeInTheDocument()
    expect(within(section).getByText('Người theo dõi mới',{selector:'p'})).toBeInTheDocument()
    expect(within(section).getByRole('img',{name:/Lượt xem theo ngày, cao nhất 12/})).toBeInTheDocument()
    fireEvent.click(within(section).getByRole('button',{name:'Xem dạng bảng'}))
    expect(within(section).getByRole('table')).toHaveTextContent('03/12')
    fireEvent.click(within(section).getByRole('button',{name:'30 ngày'}))
    await waitFor(()=>expect(kocApi.stats).toHaveBeenLastCalledWith(30))

    fireEvent.click(within(section).getByRole('button',{name:'Chi tiết số liệu bài Outfit cuối tuần'}))
    const dialog=await screen.findByRole('dialog',{name:'Outfit cuối tuần'})
    expect(await within(dialog).findByText('Áo sơ mi trắng')).toBeInTheDocument()
    expect(kocApi.postStats).toHaveBeenCalledWith('p-pub',7)
    fireEvent.click(within(dialog).getByRole('button',{name:'Từ đầu'}))
    await waitFor(()=>expect(kocApi.postStats).toHaveBeenLastCalledWith('p-pub','all'))
    fireEvent.keyDown(document,{key:'Escape'})
    await waitFor(()=>expect(screen.queryByRole('dialog',{name:'Outfit cuối tuần'})).not.toBeInTheDocument())

    // Thẻ bài đã đăng có nút "Số liệu"; bài chưa đăng thì không.
    expect(within(screen.getByRole('article',{name:/Outfit cuối tuần/})).getByRole('button',{name:'Xem số liệu bài Outfit cuối tuần'})).toBeInTheDocument()
  })

  it('shows an empty state and a retry when stats fail',async()=>{
    vi.mocked(kocApi.stats).mockRejectedValueOnce(new Error('Chưa tải được số liệu.'))
    render(<KocStudioPage user={koc} onNavigate={vi.fn()}/>)
    const section=await screen.findByRole('region',{name:'Số liệu'})
    fireEvent.click(await within(section).findByRole('button',{name:'Thử lại'}))
    expect(await within(section).findByText(/Chưa có lượt tương tác nào trong 7 ngày qua/)).toBeInTheDocument()
  })
})

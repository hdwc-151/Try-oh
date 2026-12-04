import { Eye, EyeOff, FileSpreadsheet, ImageOff, Link2, Loader2, MousePointerClick, Pencil, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { rankClosetMatches } from '../../../server/closet-search/match'
import { SearchField } from '../../shared/components/SearchField'
import { ConfirmDialog } from '../../shared/components/ConfirmDialog'
import { formatVnd, shopApi, type ManagedShopProduct, type ShopImportResult, type ShopProduct } from '../../services/shop-api'
import type { AuthUser } from '../../types/auth'

const emptyForm = { affiliateUrl: '', title: '', priceVnd: '', imageUrl: '', subId: '' }

export function ShopPage({ user }: { user: AuthUser }) {
  const isManager = user.role === 'admin' || user.role === 'koc'
  const [products, setProducts] = useState<ShopProduct[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  const reload = useCallback(async () => {
    try {
      setProducts(await shopApi.list())
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tải được cửa hàng.')
    }
  }, [])

  useEffect(() => { void reload() }, [reload])

  const matches = products ? rankClosetMatches(products, query, product => product.title) : []
  return (
    <main className="mx-auto w-full max-w-[1120px] px-3 py-5 sm:px-6 sm:py-8">
      <header className="mb-6">
        <p className="text-[10px] font-bold uppercase tracking-[.18em] text-sage-700">Fitsy shop</p>
        <h1 className="font-display text-2xl font-bold sm:text-3xl">Cửa hàng</h1>
        <p className="mt-1 text-sm text-ink/55">Món đồ được tuyển chọn trên Shopee. Giá chỉ để tham khảo, giá thật xem trên Shopee.</p>
      </header>

      {isManager && <ShopManager onChanged={() => void reload()} />}
      {Boolean(products?.length) && (
        <div className="mb-5 max-w-xl">
          <SearchField label="Tìm trong cửa hàng" placeholder="Tìm sản phẩm theo tên…" value={query} onChange={setQuery} />
          {query.trim() && <p role="status" className="mt-2 text-xs text-ink/70">{matches.length} sản phẩm phù hợp</p>}
        </div>
      )}

      {error && <p role="alert" className="mb-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {!products ? (
        !error && <div className="grid min-h-64 place-items-center text-ink/40"><Loader2 className="animate-spin" /></div>
      ) : products.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-black/10 bg-white/60 p-10 text-center text-sm text-ink/45">
          <ShoppingBag className="mx-auto mb-3 text-ink/25" />
          Cửa hàng chưa có sản phẩm nào.
        </div>
      ) : matches.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-black/15 p-6 text-center text-sm">Chưa tìm thấy sản phẩm phù hợp với từ khóa.</p>
      ) : (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {matches.map(product => <ProductCard key={product.id} product={product} />)}
        </section>
      )}
    </main>
  )
}

function ProductImage({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return <div className="grid aspect-square w-full place-items-center bg-sand-100 text-ink/25"><ImageOff size={28} /></div>
  }
  return <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="aspect-square w-full object-cover" />
}

function ProductCard({ product }: { product: ShopProduct }) {
  const price = formatVnd(product.priceVnd)
  return (
    <article className="flex flex-col overflow-hidden rounded-[22px] border border-black/[0.08] bg-white shadow-xs transition hover:border-black/15 hover:shadow-md">
      <ProductImage src={product.imageUrl} alt={product.title} />
      <div className="flex flex-1 flex-col p-3">
        <h2 className="line-clamp-2 text-sm font-semibold leading-snug text-ink">{product.title}</h2>
        {price && <p className="mt-1.5 text-base font-bold text-[#ee4d2d]">{price}</p>}
        <div className="mt-auto pt-3">
          <a
            href={product.buyUrl}
            target="_blank"
            rel="noopener noreferrer sponsored"
            className="flex w-full items-center justify-center gap-1.5 rounded-full bg-[#ee4d2d] py-2 text-xs font-bold text-white transition hover:bg-[#d73211] active:scale-95"
          >
            <ShoppingBag size={14} /> Mua trên Shopee
          </a>
          <p className="mt-1.5 text-center text-[10px] text-ink/40">Liên kết tiếp thị</p>
        </div>
      </div>
    </article>
  )
}

function ShopManager({ onChanged }: { onChanged: () => void }) {
  const [items, setItems] = useState<ManagedShopProduct[] | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [importResult, setImportResult] = useState<ShopImportResult | null>(null)
  const [pendingDelete, setPendingDelete] = useState<ManagedShopProduct | null>(null)
  const [editing, setEditing] = useState<{ id: string; title: string; priceVnd: string; imageUrl: string } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const reload = useCallback(async () => {
    try {
      setItems(await shopApi.listManaged())
    } catch (cause) {
      setMessage({ tone: 'error', text: cause instanceof Error ? cause.message : 'Không tải được sản phẩm của bạn.' })
    }
  }, [])

  useEffect(() => { void reload() }, [reload])

  const run = async (key: string, action: () => Promise<string | void>) => {
    setBusy(key)
    setMessage(null)
    try {
      const text = await action()
      if (text) setMessage({ tone: 'ok', text })
      await reload()
      onChanged()
    } catch (cause) {
      setMessage({ tone: 'error', text: cause instanceof Error ? cause.message : 'Thao tác thất bại.' })
    } finally {
      setBusy('')
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void run('create', async () => {
      await shopApi.create(form)
      setForm(emptyForm)
      return 'Đã thêm sản phẩm.'
    })
  }

  const importFile = (file: File) => {
    setImportResult(null)
    void run('import', async () => {
      const result = await shopApi.importFile(file)
      setImportResult(result)
    })
  }

  const startEdit = (item: ManagedShopProduct) => setEditing({
    id: item.id,
    title: item.title,
    priceVnd: item.priceVnd === null ? '' : String(item.priceVnd),
    imageUrl: item.imageUrl ?? '',
  })

  const saveEdit = (event: FormEvent) => {
    event.preventDefault()
    if (!editing) return
    const { id, ...input } = editing
    void run(id, async () => {
      await shopApi.update(id, input)
      setEditing(null)
      return 'Đã lưu thay đổi.'
    })
  }

  const field = (key: keyof typeof emptyForm, label: string, placeholder: string, required = false) => (
    <label className="flex flex-col gap-1 text-xs font-semibold text-ink/60">
      {label}
      <input
        value={form[key]}
        required={required}
        placeholder={placeholder}
        onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))}
        className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-normal text-ink outline-none transition focus:border-sage-500"
      />
    </label>
  )

  return (
    <section className="mb-8 rounded-[26px] border border-black/[0.08] bg-white/70 p-4 shadow-xs sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">Quản lý sản phẩm</h2>
          <p className="text-xs text-ink/50">
            Lấy link trong Shopee Affiliate (Hoa hồng Sản phẩm → Lấy link, hoặc Custom Link). Đặt Sub_id để đối soát đơn trong Báo cáo chuyển đổi.
          </p>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) importFile(file)
          }}
        />
        <button
          type="button"
          disabled={busy === 'import'}
          onClick={() => fileInput.current?.click()}
          className="flex items-center gap-2 rounded-full border border-black/10 bg-white px-4 py-2 text-xs font-bold text-ink/80 transition hover:bg-black/5 active:scale-95 disabled:opacity-50"
        >
          {busy === 'import' ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />} Import Excel/CSV
        </button>
      </div>

      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="sm:col-span-2">{field('affiliateUrl', 'Link affiliate *', 'https://s.shopee.vn/...', true)}</div>
        <div className="sm:col-span-2 lg:col-span-3">{field('title', 'Tên sản phẩm *', 'Áo phao unisex dáng dài', true)}</div>
        {field('priceVnd', 'Giá (VNĐ)', '194000')}
        <div className="sm:col-span-2">{field('imageUrl', 'Link ảnh', 'https://down-vn.img.susercontent.com/file/...')}</div>
        {field('subId', 'Sub_id', 'fitsy')}
        <button
          type="submit"
          disabled={busy === 'create'}
          className="flex items-center justify-center gap-2 self-end rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-black active:scale-95 disabled:opacity-50"
        >
          {busy === 'create' ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Thêm
        </button>
      </form>

      {message && (
        <p role={message.tone === 'error' ? 'alert' : 'status'} className={`mt-3 rounded-xl px-3 py-2 text-xs ${message.tone === 'error' ? 'bg-red-50 text-red-700' : 'bg-sage-50 text-sage-800'}`}>
          {message.text}
        </p>
      )}
      {importResult && (
        <div role="status" className="mt-3 rounded-xl bg-sage-50 px-3 py-2 text-xs text-sage-900">
          Đã thêm {importResult.created} sản phẩm{importResult.duplicates ? `, bỏ qua ${importResult.duplicates} link trùng` : ''}
          {importResult.errors.length ? `, ${importResult.errors.length} dòng lỗi:` : '.'}
          {importResult.errors.length > 0 && (
            <ul className="mt-1 max-h-32 list-disc overflow-y-auto pl-5 text-red-700">
              {importResult.errors.map(item => <li key={item.row}>Dòng {item.row}: {item.message}</li>)}
            </ul>
          )}
        </div>
      )}

      <div className="mt-5">
        {!items ? (
          <div className="grid h-20 place-items-center text-ink/40"><Loader2 className="animate-spin" size={18} /></div>
        ) : items.length === 0 ? (
          <p className="text-center text-xs text-ink/45">Chưa có sản phẩm nào. Dán link ở trên hoặc import file.</p>
        ) : (
          <ul className="divide-y divide-black/[0.06]">
            {items.map(item => editing?.id === item.id ? (
              <li key={item.id} className="py-3">
                <form onSubmit={saveEdit} className="grid gap-2.5 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink/60 sm:col-span-2">
                    Tên sản phẩm
                    <input required value={editing.title} onChange={event => setEditing({ ...editing, title: event.target.value })} className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-normal text-ink outline-none transition focus:border-sage-500" />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink/60">
                    Giá (VNĐ)
                    <input value={editing.priceVnd} placeholder="194000" onChange={event => setEditing({ ...editing, priceVnd: event.target.value })} className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-normal text-ink outline-none transition focus:border-sage-500" />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink/60">
                    Link ảnh (down-vn.img.susercontent.com)
                    <input value={editing.imageUrl} placeholder="https://down-vn.img.susercontent.com/file/..." onChange={event => setEditing({ ...editing, imageUrl: event.target.value })} className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-normal text-ink outline-none transition focus:border-sage-500" />
                  </label>
                  <div className="flex justify-end gap-2 sm:col-span-2">
                    <button type="button" onClick={() => setEditing(null)} className="rounded-full border border-black/10 bg-white px-4 py-2 text-xs font-bold text-ink/70 transition hover:bg-black/5 active:scale-95">Huỷ</button>
                    <button type="submit" disabled={busy === item.id} className="flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-bold text-white transition hover:bg-black active:scale-95 disabled:opacity-50">
                      {busy === item.id && <Loader2 size={13} className="animate-spin" />} Lưu
                    </button>
                  </div>
                </form>
              </li>
            ) : (
              <li key={item.id} className={`flex items-center gap-3 py-2.5 ${item.status === 'hidden' ? 'opacity-55' : ''}`}>
                <div className="size-12 shrink-0 overflow-hidden rounded-xl"><ProductImage src={item.imageUrl} alt={item.title} /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{item.title}</p>
                  <p className="flex flex-wrap items-center gap-x-3 text-[11px] text-ink/45">
                    {formatVnd(item.priceVnd) && <span>{formatVnd(item.priceVnd)}</span>}
                    <span className="flex items-center gap-1"><MousePointerClick size={11} />{item.clickCount} click</span>
                    {item.subId && <span>Sub_id: {item.subId}</span>}
                    <a href={item.affiliateUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:text-ink"><Link2 size={11} />Link</a>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => startEdit(item)}
                  className="grid size-8 place-items-center rounded-full text-ink/50 transition hover:bg-black/5 hover:text-ink"
                  aria-label="Sửa sản phẩm"
                  title="Sửa tên, giá, ảnh"
                >
                  <Pencil size={16} />
                </button>
                <button
                  type="button"
                  disabled={busy === item.id}
                  onClick={() => void run(item.id, () => shopApi.setStatus(item.id, item.status === 'active' ? 'hidden' : 'active'))}
                  className="grid size-8 place-items-center rounded-full text-ink/50 transition hover:bg-black/5 hover:text-ink"
                  aria-label={item.status === 'active' ? 'Ẩn sản phẩm' : 'Hiện sản phẩm'}
                  title={item.status === 'active' ? 'Ẩn khỏi cửa hàng' : 'Hiện lại'}
                >
                  {item.status === 'active' ? <Eye size={16} /> : <EyeOff size={16} />}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDelete(item)}
                  className="grid size-8 place-items-center rounded-full text-ink/50 transition hover:bg-red-50 hover:text-red-600"
                  aria-label="Xoá sản phẩm"
                >
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Xoá sản phẩm"
        description={`Xoá "${pendingDelete?.title ?? ''}" khỏi cửa hàng? Số click đã đếm cũng bị xoá. Muốn giữ số liệu thì dùng nút ẩn.`}
        isBusy={busy === pendingDelete?.id}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          const target = pendingDelete
          if (!target) return
          void run(target.id, () => shopApi.remove(target.id)).then(() => setPendingDelete(null))
        }}
      />
    </section>
  )
}

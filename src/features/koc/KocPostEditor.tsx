import { ArrowLeft, ArrowRight, Eye, ImagePlus, Loader2, Plus, Save, Send, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  KOC_LIMITS,
  KOC_PUBLISHED_TEXT_LIMIT,
  KOC_OCCASION_TAGS,
  KOC_STYLE_TAGS,
  type KocItemProduct,
  type KocPost,
} from '../../../server/koc/types'
import { kocApi } from '../../services/koc-api'
import { formatVnd } from '../../services/shop-api'
import { KocPostPreview } from './KocPostPreview'
import { KocProductPicker, ProductStatusBadge, ProductThumb } from './KocProductPicker'
import {
  draftIssues,
  emptyForm,
  formFromPost,
  inputFromForm,
  isKocCategory,
  kocCategoryOptions,
  newItemKey,
  submitIssues,
  publishedTextLength,
  toLocalInput,
  type DraftForm,
  type DraftItem,
  type FormIssue,
} from './koc-post-utils'
import { t } from '../../i18n'

const steps = [
  { id: 1, label: t('Ảnh') },
  { id: 2, label: t('Gắn sản phẩm') },
  { id: 3, label: t('Nội dung') },
] as const

type Step = 1 | 2 | 3

type Props = {
  /** Bài đang sửa (nháp hoặc bị từ chối); bỏ trống khi tạo bài mới. */
  post: KocPost | null
  ownerName: string
  onSaved: (post: KocPost, outcome: 'draft' | 'submitted') => void
  onCancel: () => void
}

export function KocPostEditor({ post: initialPost, ownerName, onSaved, onCancel }: Props) {
  const [post, setPost] = useState<KocPost | null>(initialPost)
  const [step, setStep] = useState<Step>(1)
  const [files, setFiles] = useState<File[]>([])
  const [form, setForm] = useState<DraftForm>(() => (initialPost ? formFromPost(initialPost) : emptyForm()))
  const [products, setProducts] = useState<KocItemProduct[] | null>(null)
  const [productsError, setProductsError] = useState('')
  const [pickerFor, setPickerFor] = useState<string | null>(null)
  const [issues, setIssues] = useState<FormIssue[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'' | 'draft' | 'submit'>('')
  const [preview, setPreview] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)

  const previews = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files])
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews])
  const imageUrls = post ? post.imageUrls : previews

  const loadProducts = useCallback(() => {
    setProductsError('')
    setProducts(null)
    kocApi.listProducts()
      .then(setProducts)
      .catch((cause) => setProductsError(cause instanceof Error ? cause.message : t('Không tải được danh sách sản phẩm.')))
  }, [])
  useEffect(() => { loadProducts() }, [loadProducts])
  useEffect(() => { heading.current?.focus() }, [step])

  const patch = (next: Partial<DraftForm>) => setForm((current) => ({ ...current, ...next }))
  const patchItem = (key: string, next: Partial<DraftItem>) => setForm((current) => ({
    ...current,
    items: current.items.map((item) => (item.key === key ? { ...item, ...next } : item)),
  }))

  const chooseFiles = (list: FileList | null) => {
    const chosen = Array.from(list ?? []).filter((file) => file.type.startsWith('image/'))
    const next = [...files, ...chosen].slice(0, KOC_LIMITS.images)
    if (files.length + chosen.length > KOC_LIMITS.images) setError(t('Mỗi bài tối đa {0} ảnh.', KOC_LIMITS.images))
    else setError('')
    setFiles(next)
  }

  const removeFile = (index: number) => {
    setFiles((current) => current.filter((_, position) => position !== index))
    // Món nằm trên ảnh bị bỏ chuyển về ảnh 1; món ở ảnh sau lùi lên một.
    setForm((current) => ({
      ...current,
      items: current.items.map((item) => ({
        ...item,
        imageIndex: item.imageIndex === index ? 0 : item.imageIndex > index ? item.imageIndex - 1 : item.imageIndex,
      })),
    }))
  }

  const addItem = () => {
    if (form.items.length >= KOC_LIMITS.items) return
    const key = newItemKey()
    setForm((current) => ({
      ...current,
      items: [...current.items, { key, imageIndex: 0, label: '', productId: null, product: null, matchLevel: 'exact', category: null }],
    }))
    setPickerFor(null)
  }

  const toggleTag = (field: 'styleTags' | 'occasionTags', id: string) => {
    const limit = field === 'styleTags' ? KOC_LIMITS.styleTags : KOC_LIMITS.occasionTags
    setForm((current) => {
      const list = current[field]
      if (list.includes(id)) return { ...current, [field]: list.filter((tag) => tag !== id) }
      if (list.length >= limit) return current
      return { ...current, [field]: [...list, id] }
    })
  }

  const showIssues = (found: FormIssue[]) => {
    setIssues(found)
    if (found.length) setStep(found[0].step)
    return found.length === 0
  }

  /** Lưu (tạo mới hoặc cập nhật) rồi trả về bài mới nhất từ máy chủ. */
  const persist = async () => {
    const input = inputFromForm(form)
    const saved = post ? await kocApi.updatePost(post.id, input) : await kocApi.createPost(files, input)
    setPost(saved)
    return saved
  }

  const saveDraft = async () => {
    setError('')
    if (!showIssues(draftIssues(form, imageUrls.length))) return
    setBusy('draft')
    try {
      onSaved(await persist(), 'draft')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Không lưu được bài.'))
    } finally {
      setBusy('')
    }
  }

  const submit = async () => {
    setError('')
    if (!showIssues(submitIssues(form, imageUrls.length))) return
    setBusy('submit')
    try {
      const saved = await persist()
      onSaved(await kocApi.submitPost(saved.id), 'submitted')
    } catch (cause) {
      // Bài vẫn được lưu nháp nếu chỉ bước gửi duyệt bị từ chối.
      setError(cause instanceof Error ? cause.message : t('Không gửi duyệt được bài.'))
    } finally {
      setBusy('')
    }
  }

  const goNext = () => {
    if (step === 1 && imageUrls.length < 1) {
      showIssues([{ step: 1, message: t('Hãy thêm ít nhất một ảnh.') }])
      return
    }
    setIssues([])
    setStep((current) => (current < 3 ? ((current + 1) as Step) : current))
  }

  const now = new Date()
  const minSchedule = toLocalInput(now)
  const maxSchedule = toLocalInput(new Date(now.getTime() + KOC_LIMITS.scheduleDays * 24 * 60 * 60 * 1000))
  const field = 'mt-1 w-full rounded-2xl border border-black/10 bg-white px-4 py-2.5 text-sm text-ink outline-none focus:ring-2 focus:ring-sage-300'
  const stepIssues = issues.filter((issue) => issue.step === step)
  const publishedLength = publishedTextLength(form)

  return (
    <section className="mb-6 rounded-[28px] border border-black/[0.07] bg-white p-4 shadow-sm sm:p-6" aria-labelledby="koc-editor-title">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[.18em] text-sage-700">{post ? t('Sửa bài') : t('Tạo bài')}</p>
          <h2 id="koc-editor-title" ref={heading} tabIndex={-1} className="font-display text-xl font-bold outline-none">{t('Bước')}{' '}{step}/3 · {steps[step - 1].label}
          </h2>
        </div>
        <button type="button" onClick={onCancel} aria-label={t('Đóng trình soạn bài')} className="grid size-9 place-items-center rounded-full bg-black/[0.05] hover:bg-black/10">
          <X size={18} />
        </button>
      </div>

      <ol className="mb-5 grid grid-cols-3 gap-2" aria-label={t('Các bước')}>
        {steps.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => (item.id === 1 || imageUrls.length ? setStep(item.id) : goNext())}
              aria-current={step === item.id ? 'step' : undefined}
              className={`w-full rounded-2xl px-3 py-2 text-left text-xs font-bold transition ${step === item.id ? 'bg-ink text-white' : 'bg-black/[0.04] text-ink/70 hover:bg-black/[0.07]'}`}
            >
              <span className="block text-xs font-semibold opacity-70">{t('Bước')}{' '}{item.id}</span>{item.label}
            </button>
          </li>
        ))}
      </ol>

      {initialPost?.status === 'rejected' && initialPost.rejectionReason && (
        <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <b>{t('Lý do bị từ chối:')}</b> {initialPost.rejectionReason}
        </div>
      )}

      {step === 1 && (
        <div>
          {post ? (
            <>
              <div className={`grid gap-2 ${imageUrls.length > 1 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-1'}`}>
                {imageUrls.map((src, index) => <img key={src} src={src} alt={t('Ảnh {0}', index + 1)} className="h-48 w-full rounded-2xl bg-sage-50 object-contain" />)}
              </div>
              <p className="mt-3 text-xs text-ink/70">{t('Ảnh không đổi được sau khi đã lưu. Muốn dùng ảnh khác, hãy tạo bài mới.')}</p>
            </>
          ) : (
            <>
              {previews.length > 0 && (
                <ul className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label={t('Ảnh đã chọn')}>
                  {previews.map((src, index) => (
                    <li key={src} className="relative">
                      <img src={src} alt={t('Ảnh {0}', index + 1)} className="h-44 w-full rounded-2xl bg-sage-50 object-contain" />
                      <button type="button" onClick={() => removeFile(index)} aria-label={t('Bỏ ảnh {0}', index + 1)} className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-white/90 text-ink shadow hover:bg-red-50 hover:text-red-600">
                        <X size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {previews.length < KOC_LIMITS.images && (
                <label className="grid min-h-36 cursor-pointer place-items-center rounded-2xl border-2 border-dashed border-black/10 bg-sage-50 p-4 text-center transition focus-within:ring-2 focus-within:ring-sage-500 hover:border-sage-500">
                  <input className="sr-only" type="file" accept="image/*" multiple aria-label={t('Chọn ảnh outfit')} onChange={(event) => { chooseFiles(event.target.files); event.target.value = '' }} />
                  <span><ImagePlus className="mx-auto mb-2 text-sage-700" aria-hidden="true" /><b className="block text-sm">{t('Chọn 1–')}{KOC_LIMITS.images}{' '}{t('ảnh outfit')}</b><span className="text-xs text-ink/65">{t('Đã chọn')}{' '}{previews.length}/{KOC_LIMITS.images}</span></span>
                </label>
              )}
            </>
          )}
        </div>
      )}

      {step === 2 && (
        <div>
          <p className="mb-3 text-sm text-ink/70">{t('Gắn từng món trong outfit với một sản phẩm trong cửa hàng để người xem bấm mua được. Chọn thêm “Loại món” để người xem phối lại outfit đúng hơn.')}</p>
          {form.items.length === 0 && (
            <div className="rounded-3xl border border-dashed border-black/10 bg-white/60 p-6 text-center text-sm text-ink/65">{t('Chưa có món nào. Bấm “Thêm món” để bắt đầu.')}</div>
          )}
          <ol className="space-y-3">
            {form.items.map((item, index) => (
              <li key={item.key} className="rounded-2xl border border-black/[0.08] p-3 sm:p-4" aria-label={t('Món {0}', index + 1)}>
                <div className="flex items-start gap-2">
                  <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[1fr_auto_auto]">
                    <label className="text-xs font-semibold text-ink/70">{t('Tên món')}{' '}{index + 1}
                      <input value={item.label} maxLength={KOC_LIMITS.label} onChange={(event) => patchItem(item.key, { label: event.target.value })} placeholder={t('Ví dụ: Áo sơ mi trắng')} className={field} />
                    </label>
                    <label className="text-xs font-semibold text-ink/70">{t('Nằm ở ảnh')}<select value={item.imageIndex} disabled={imageUrls.length < 2} onChange={(event) => patchItem(item.key, { imageIndex: Number(event.target.value) })} className={`${field} sm:w-32`}>
                        {imageUrls.map((_, position) => <option key={position} value={position}>{t('Ảnh')}{' '}{position + 1}</option>)}
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-ink/70">{t('Loại món')}<select
                        value={item.category ?? ''}
                        onChange={(event) => patchItem(item.key, { category: isKocCategory(event.target.value) ? event.target.value : null })}
                        className={`${field} sm:w-36`}
                      >
                        <option value="">{t('Không chọn')}</option>
                        {kocCategoryOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                      </select>
                    </label>
                  </div>
                  <button type="button" onClick={() => setForm((current) => ({ ...current, items: current.items.filter((entry) => entry.key !== item.key) }))} aria-label={t('Xoá món {0}', index + 1)} className="mt-5 grid size-9 shrink-0 place-items-center rounded-full text-ink/60 hover:bg-red-50 hover:text-red-600">
                    <Trash2 size={16} />
                  </button>
                </div>

                <div className="mt-3">
                  <p className="text-xs font-semibold text-ink/70">{t('Sản phẩm gắn')}</p>
                  {item.product ? (
                    <div className="mt-1 flex items-center gap-3 rounded-2xl bg-black/[0.03] p-2">
                      <ProductThumb product={item.product} size="size-10" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{item.product.title}</p>
                        <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink/70">{formatVnd(item.product.priceVnd) ?? t('Chưa có giá')}<ProductStatusBadge product={item.product} /></p>
                      </div>
                      <button type="button" onClick={() => setPickerFor(pickerFor === item.key ? null : item.key)} className="rounded-full border border-black/10 px-3 py-1.5 text-xs font-bold hover:bg-black/5">{t('Đổi')}</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setPickerFor(pickerFor === item.key ? null : item.key)} className="mt-1 flex items-center gap-2 rounded-full border border-black/10 px-4 py-2 text-xs font-bold hover:bg-black/5">
                      <Plus size={14} aria-hidden="true" />{t('Chọn sản phẩm cho món')}{' '}{index + 1}
                    </button>
                  )}
                  {pickerFor === item.key && (
                    <KocProductPicker
                      products={products}
                      loadError={productsError}
                      onRetry={loadProducts}
                      onClose={() => setPickerFor(null)}
                      onSelect={(product) => { patchItem(item.key, { productId: product.id, product }); setPickerFor(null) }}
                      onCreated={(product) => {
                        setProducts((current) => [product, ...(current ?? []).filter((entry) => entry.id !== product.id)])
                        patchItem(item.key, { productId: product.id, product })
                        setPickerFor(null)
                      }}
                    />
                  )}
                </div>

                <fieldset className="mt-3">
                  <legend className="text-xs font-semibold text-ink/70">{t('Mức độ giống')}</legend>
                  <div className="mt-1 grid grid-cols-2 gap-1 rounded-2xl bg-black/[0.04] p-1">
                    {(['exact', 'similar'] as const).map((level) => (
                      <label key={level} className={`cursor-pointer rounded-xl px-3 py-2 text-center text-xs font-bold transition focus-within:ring-2 focus-within:ring-sage-500 ${item.matchLevel === level ? 'bg-white shadow-sm' : 'text-ink/70'}`}>
                        <input type="radio" className="sr-only" name={`match-${item.key}`} value={level} checked={item.matchLevel === level} onChange={() => patchItem(item.key, { matchLevel: level })} />
                        {level === 'exact' ? t('Đúng sản phẩm') : t('Món tương tự')}
                      </label>
                    ))}
                  </div>
                  <p className="mt-1 text-xs leading-5 text-ink/65">{t('Chọn “Món tương tự” khi sản phẩm chỉ giống món trong ảnh. Người xem sẽ thấy rõ nhãn này.')}</p>
                </fieldset>
              </li>
            ))}
          </ol>
          <button type="button" onClick={addItem} disabled={form.items.length >= KOC_LIMITS.items || imageUrls.length < 1} className="mt-3 flex items-center gap-2 rounded-full border border-black/10 bg-white px-4 py-2 text-sm font-bold hover:bg-black/5 disabled:opacity-40">
            <Plus size={16} aria-hidden="true" />{t('Thêm món')}</button>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <label className="block text-xs font-semibold text-ink/70">{t('Tiêu đề')}<input value={form.title} maxLength={KOC_LIMITS.title} onChange={(event) => patch({ title: event.target.value })} placeholder={t('Ví dụ: Outfit công sở thứ Hai')} className={field} />
          </label>
          <label className="block text-xs font-semibold text-ink/70">{t('Nội dung')}<textarea value={form.caption} maxLength={KOC_LIMITS.caption} rows={3} onChange={(event) => patch({ caption: event.target.value })} placeholder={t('Kể vài dòng về outfit…')} className={`${field} resize-none`} />
            <span className={`mt-1 block text-right text-xs font-normal ${publishedLength > KOC_PUBLISHED_TEXT_LIMIT ? 'text-red-700' : 'text-ink/65'}`}>{t('Tiêu đề + nội dung:')}{' '}{publishedLength}/{KOC_PUBLISHED_TEXT_LIMIT}
            </span>
          </label>
          <TagGroup legend={t('Phong cách (tối đa {0})', KOC_LIMITS.styleTags)} tags={KOC_STYLE_TAGS} selected={form.styleTags} limit={KOC_LIMITS.styleTags} onToggle={(id) => toggleTag('styleTags', id)} />
          <TagGroup legend={t('Dịp mặc (tối đa {0})', KOC_LIMITS.occasionTags)} tags={KOC_OCCASION_TAGS} selected={form.occasionTags} limit={KOC_LIMITS.occasionTags} onToggle={(id) => toggleTag('occasionTags', id)} />
          <label className="block text-xs font-semibold text-ink/70">{t('Hẹn giờ đăng (không bắt buộc)')}<input type="datetime-local" value={form.scheduledAt} min={minSchedule} max={maxSchedule} onChange={(event) => patch({ scheduledAt: event.target.value })} className={`${field} sm:w-64`} />
            <span className="mt-1 block font-normal text-ink/65">{t('Để trống thì bài đăng ngay khi được duyệt. Hẹn tối đa')}{' '}{KOC_LIMITS.scheduleDays}{' '}{t('ngày.')}</span>
          </label>
          <div className="space-y-2 rounded-2xl bg-black/[0.03] p-3">
            <label className="flex cursor-pointer items-start gap-3 text-sm">
              <input type="checkbox" checked={form.rightsConfirmed} onChange={(event) => patch({ rightsConfirmed: event.target.checked })} className="mt-0.5 size-4" />
              <span>{t('Tôi có quyền sử dụng các ảnh này')}</span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 text-sm">
              <input type="checkbox" checked={form.affiliateDisclosed} onChange={(event) => patch({ affiliateDisclosed: event.target.checked })} className="mt-0.5 size-4" />
              <span>{t('Tôi công bố bài có link tiếp thị liên kết (có hoa hồng)')}</span>
            </label>
          </div>
        </div>
      )}

      <div aria-live="assertive" className="mt-4 space-y-2 empty:hidden">
        {stepIssues.length > 0 && (
          <ul role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {stepIssues.map((issue) => <li key={issue.message}>{issue.message}</li>)}
          </ul>
        )}
        {issues.length > stepIssues.length && (
          <p className="text-xs text-red-700">{t('Còn')}{' '}{issues.length - stepIssues.length}{' '}{t('lỗi ở bước khác.')}</p>
        )}
        {error && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-4">
        <div className="flex gap-2">
          {step > 1 && (
            <button type="button" onClick={() => { setIssues([]); setStep((current) => (current - 1) as Step) }} className="flex items-center gap-1.5 rounded-full border border-black/10 px-4 py-2.5 text-sm font-bold hover:bg-black/5">
              <ArrowLeft size={15} aria-hidden="true" />{t('Quay lại')}</button>
          )}
          {step < 3 && (
            <button type="button" onClick={goNext} className="flex items-center gap-1.5 rounded-full border border-black/10 px-4 py-2.5 text-sm font-bold hover:bg-black/5">{t('Tiếp tục')}<ArrowRight size={15} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={Boolean(busy)} onClick={() => void saveDraft()} className="flex items-center gap-1.5 rounded-full border border-black/10 px-4 py-2.5 text-sm font-bold hover:bg-black/5 disabled:opacity-50">
            {busy === 'draft' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} aria-hidden="true" />}{t('Lưu nháp')}</button>
          <button type="button" disabled={!imageUrls.length} onClick={() => setPreview(true)} className="flex items-center gap-1.5 rounded-full border border-black/10 px-4 py-2.5 text-sm font-bold hover:bg-black/5 disabled:opacity-50">
            <Eye size={15} aria-hidden="true" />{t('Xem trước')}</button>
          <button type="button" disabled={Boolean(busy)} onClick={() => void submit()} className="flex items-center gap-1.5 rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white hover:bg-black disabled:opacity-50">
            {busy === 'submit' ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} aria-hidden="true" />}{t('Gửi duyệt')}</button>
        </div>
      </div>

      {preview && (
        <KocPostPreview
          onClose={() => setPreview(false)}
          data={{
            ownerName,
            title: form.title,
            caption: form.caption,
            imageUrls,
            styleTags: form.styleTags,
            occasionTags: form.occasionTags,
            affiliateDisclosed: form.affiliateDisclosed,
            items: form.items,
          }}
        />
      )}
    </section>
  )
}

function TagGroup({ legend, tags, selected, limit, onToggle }: {
  legend: string
  tags: ReadonlyArray<{ id: string; label: string }>
  selected: string[]
  limit: number
  onToggle: (id: string) => void
}) {
  return (
    <fieldset>
      <legend className="text-xs font-semibold text-ink/70">{legend}</legend>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {tags.map((tag) => {
          const active = selected.includes(tag.id)
          return (
            <button
              key={tag.id}
              type="button"
              aria-pressed={active}
              disabled={!active && selected.length >= limit}
              onClick={() => onToggle(tag.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${active ? 'bg-sage-700 text-white' : 'border border-black/10 bg-white text-ink/70 hover:bg-black/5'}`}
            >
              {tag.label}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

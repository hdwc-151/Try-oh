import type { WardrobeLanguage } from './ui-language'

const vi = {
  group: 'Thêm nhiều ảnh', files: 'Tệp ảnh chờ', choose: 'Chọn nhiều ảnh', paste: 'Dán ảnh',
  webHint: 'Kéo thả hoặc dán ảnh vào đây. Xem lại từng ảnh trước khi lưu.',
  deviceHint: 'Ảnh chờ có thể mở lại trên thiết bị này trong 24 giờ.',
  sessionHint: 'Ảnh chờ được giữ trong phiên này.',
  pending: (count: number, name: string) => `${count} ảnh chờ. Tiếp theo là ${name}.`,
  nativePending: (count: number) => `${count} ảnh chờ xem lại.`,
  skip: 'Bỏ qua ảnh hiện tại', review: 'Xem ảnh tiếp theo', discard: 'Xóa ảnh chờ',
  added: (count: number) => `Đã thêm ${count} ảnh.`,
  rejected: (count: number) => `Đã bỏ qua ${count} ảnh. Chọn tệp JPG, PNG hoặc WebP tối đa 10 MB.`,
  limit: (count: number) => `Mỗi lượt giữ tối đa ${count} ảnh.`,
  restored: 'Đã mở lại ảnh chờ trên thiết bị này.',
  cacheFailed: 'Chưa lưu được ảnh chờ trên thiết bị. Bạn vẫn có thể tiếp tục trong phiên này.',
  emptyClipboard: 'Chưa đọc được ảnh trong bộ nhớ tạm.',
  pasteFallback: 'Dùng phím tắt dán ảnh hoặc chọn tệp ảnh.',
  pickerError: 'Không mở được ảnh. Vui lòng thử lại.',
} as const

type IntakeCopy = { [Key in keyof typeof vi]: typeof vi[Key] extends (...args: infer Args) => string ? (...args: Args) => string : string }

export const intakeCopy = {
  vi,
  en: {
    group: 'Add multiple photos', files: 'Pending photo files', choose: 'Choose multiple photos', paste: 'Paste a photo',
    webHint: 'Drop or paste photos here. Review each photo before saving.',
    deviceHint: 'You can reopen pending photos on this device for 24 hours.',
    sessionHint: 'Pending photos stay available during this session.',
    pending: (count, name) => `${count} pending ${count === 1 ? 'photo' : 'photos'}. Next is ${name}.`,
    nativePending: count => `${count} ${count === 1 ? 'photo to review' : 'photos to review'}.`,
    skip: 'Skip this photo', review: 'Review next photo', discard: 'Clear pending photos',
    added: count => `Added ${count} ${count === 1 ? 'photo' : 'photos'}.`,
    rejected: count => `Skipped ${count} ${count === 1 ? 'photo' : 'photos'}. Choose JPG, PNG, or WebP files up to 10 MB each.`,
    limit: count => `Keep up to ${count} photos at a time.`,
    restored: 'Reopened pending photos on this device.',
    cacheFailed: 'Pending photos could not be saved on this device. You can continue in this session.',
    emptyClipboard: 'No photo could be read from the clipboard.',
    pasteFallback: 'Use your paste shortcut or choose a photo file.',
    pickerError: 'Could not open the photo. Try again.',
  },
} satisfies Record<WardrobeLanguage, IntakeCopy>

const viExtract = {
  heading: 'Thêm nhiều món từ 1 ảnh',
  camera: 'Chụp ảnh', cameraPermission: 'Cho phép Fitsy dùng máy ảnh để chụp ảnh.',
  choosePhoto: 'Chọn ảnh',
  chooseUpTo: (max: number) => `Chọn tối đa ${max} ảnh`,
  working: 'Đang tách món bằng AI…',
  wait: 'Bạn có thể tiếp tục dùng app. Món đã tách sẽ xuất hiện trong Tủ đồ.',
  full: 'Tủ đồ đã đạt giới hạn của gói hiện tại.',
  single: 'Thêm một món mỗi ảnh',
  singleHint: 'Chọn loại món khi xem lại từng ảnh.',
  recent: 'Vừa thêm vào Tủ đồ',
  reviewSingle: 'Xem lại ảnh món đồ', reviewOutfit: 'Xem lại ảnh',
  chooseCategory: 'Loại món',
  countLabel: 'Số món muốn tách',
  countRange: (max: number) => `Chọn từ 1 đến ${max} món theo gói của bạn.`,
  decrease: 'Giảm số món', increase: 'Tăng số món',
  notInPlan: 'Gói Free chưa có thêm nhiều món từ 1 ảnh. Dùng “Thêm một món mỗi ảnh” hoặc nâng lên gói Plus.',
  checking: 'Đang kiểm tra lượt còn lại…', unlimited: 'Gói của bạn không giới hạn lượt.',
  credits: (count: number) => `Bạn còn ${count} lượt.`, noCredits: 'Bạn đã hết lượt tạo ảnh.',
  confirmSingle: 'Thêm món này', confirmOutfit: 'Tách', cancel: 'Hủy',
  categories: { tops: 'Áo', outerwear: 'Áo khoác', bottoms: 'Quần hoặc váy', onepiece: 'Đồ một mảnh', shoes: 'Giày', accessories: 'Phụ kiện' },
}

export const extractPhotoCopy = {
  vi: viExtract,
  en: {
    heading: 'Add many items from one photo',
    camera: 'Take a photo', cameraPermission: 'Allow Fitsy to use your camera to take a photo.',
    choosePhoto: 'Choose a photo',
    chooseUpTo: max => `Choose up to ${max} photos`,
    working: 'Extracting items…',
    wait: 'You can keep using the app. Extracted items will appear in your wardrobe.',
    full: 'Your wardrobe has reached the limit of your current plan.',
    single: 'Add one item per photo', singleHint: 'Choose the item type when you review each photo.',
    recent: 'Recently added',
    reviewSingle: 'Review the item photo', reviewOutfit: 'Review the photo',
    chooseCategory: 'Item type',
    countLabel: 'Items to extract',
    countRange: max => `Choose 1 to ${max} items on your plan.`,
    decrease: 'Fewer items', increase: 'More items',
    notInPlan: 'The Free plan does not include adding many items from one photo. Use “Add one item per photo” or upgrade to Plus.',
    checking: 'Checking remaining credits…', unlimited: 'Your plan has unlimited credits.',
    credits: count => `You have ${count} ${count === 1 ? 'credit' : 'credits'} left.`, noCredits: 'You have no image credits left.',
    confirmSingle: 'Add this item', confirmOutfit: 'Extract', cancel: 'Cancel',
    categories: { tops: 'Tops', outerwear: 'Outerwear', bottoms: 'Trousers or skirts', onepiece: 'One-piece clothing', shoes: 'Shoes', accessories: 'Accessories' },
  },
} satisfies Record<WardrobeLanguage, typeof viExtract>


export const wardrobePagingCopy = {
  vi: { pages: 'Phân trang', perPage: 'Số món mỗi trang', all: 'Tất cả', previous: 'Trang trước', next: 'Trang sau', page: (page: number) => `Trang ${page}` },
  en: { pages: 'Pagination', perPage: 'Items per page', all: 'All', previous: 'Previous page', next: 'Next page', page: (page: number) => `Page ${page}` },
} satisfies Record<WardrobeLanguage, { pages: string; perPage: string; all: string; previous: string; next: string; page: (page: number) => string }>

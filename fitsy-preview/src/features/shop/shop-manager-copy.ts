import type { WardrobeLanguage } from '../../shared/wardrobe/ui-language'

const vi = {
  title: 'Quản lý sản phẩm',
  guide: 'Dùng liên kết từ Shopee Affiliate. Điền mã Sub_id để đối chiếu đơn trong báo cáo chuyển đổi.',
  import: 'Nhập Excel hoặc CSV', url: 'Liên kết tiếp thị', name: 'Tên sản phẩm', price: 'Giá (VND)',
  image: 'Liên kết ảnh Shopee', tracking: 'Mã Sub_id', add: 'Thêm sản phẩm', save: 'Lưu', cancel: 'Hủy',
  added: 'Đã thêm sản phẩm.', saved: 'Đã lưu thay đổi.', loadError: 'Không tải được sản phẩm của bạn.',
  saveError: 'Không thực hiện được thao tác. Kiểm tra thông tin hoặc thử lại.',
  summary: (created: number, duplicates: number, errors: number) =>
    `Đã thêm ${created} sản phẩm. Trùng ${duplicates}. Lỗi ${errors} dòng.`,
  row: (number: number) => `Dòng ${number}`,
  empty: 'Dán liên kết hoặc nhập tệp để thêm sản phẩm.',
  clicks: (count: number) => `${count} lượt bấm`, link: 'Liên kết', edit: 'Sửa sản phẩm',
  hide: 'Ẩn sản phẩm', show: 'Hiện sản phẩm', remove: 'Xóa sản phẩm',
  confirm: (title: string) => `Xóa “${title}” khỏi cửa hàng cùng số lượt bấm đã ghi nhận? Bạn có thể ẩn sản phẩm để giữ số liệu.`,
}

export const shopManagerCopy = {
  vi,
  en: {
    title: 'Manage products',
    guide: 'Use links from Shopee Affiliate. Enter a Sub_id to reconcile orders in the conversion report.',
    import: 'Import Excel or CSV', url: 'Affiliate link', name: 'Product name', price: 'Price (VND)',
    image: 'Shopee image link', tracking: 'Sub_id', add: 'Add product', save: 'Save', cancel: 'Cancel',
    added: 'Product added.', saved: 'Changes saved.', loadError: 'Could not load your products.',
    saveError: 'The action failed. Review the information or try again.',
    summary: (created, duplicates, errors) => `Added ${created} products. ${duplicates} duplicates and ${errors} rows with errors.`,
    row: number => `Row ${number}`,
    empty: 'Paste a link or import a file to add products.',
    clicks: count => `${count} ${count === 1 ? 'click' : 'clicks'}`, link: 'Link', edit: 'Edit product',
    hide: 'Hide product', show: 'Show product', remove: 'Delete product',
    confirm: title => `Delete “${title}” and its recorded clicks? Hide the product to keep its metrics.`,
  },
  'zh-Hant': {
    title: '管理商品',
    guide: '請使用 Shopee 聯盟行銷連結。填寫 Sub_id 可在轉換報表中核對訂單。',
    import: '匯入 Excel 或 CSV', url: '聯盟行銷連結', name: '商品名稱', price: '價格（VND）',
    image: 'Shopee 圖片連結', tracking: 'Sub_id', add: '新增商品', save: '儲存', cancel: '取消',
    added: '已新增商品。', saved: '已儲存變更。', loadError: '無法載入你的商品。',
    saveError: '操作失敗。請確認資訊或再試一次。',
    summary: (created, duplicates, errors) => `已新增 ${created} 項商品。重複 ${duplicates} 項，${errors} 列有錯誤。`,
    row: number => `第 ${number} 列`,
    empty: '貼上連結或匯入檔案以新增商品。',
    clicks: count => `${count} 次點擊`, link: '連結', edit: '編輯商品',
    hide: '隱藏商品', show: '顯示商品', remove: '刪除商品',
    confirm: title => `要刪除「${title}」及其點擊紀錄嗎？若要保留統計資料，可以隱藏商品。`,
  },
} satisfies Record<WardrobeLanguage, typeof vi>

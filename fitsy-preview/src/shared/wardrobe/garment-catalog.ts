import type { WardrobeLanguage } from './ui-language'
export * from '../../../server/garments/garment-catalog'

export const garmentCatalogCopy = {
  vi: {
    type: 'Kiểu đồ', general: 'Chưa chọn kiểu', tags: 'Nhãn phân loại', material: 'Chất liệu', fit: 'Dáng', occasion: 'Dịp sử dụng',
    tagLimit: 'Chọn tối đa 6 nhãn.', edit: 'Chỉnh sửa món đồ', name: 'Tên món đồ', save: 'Lưu thay đổi',
    delete: 'Xóa món đồ', deleted: 'Đã xóa món đồ.', saved: 'Đã lưu thay đổi.', image: 'Xem ảnh toàn màn hình',
    sameSet: 'Các món cùng bộ', close: 'Đóng', cancel: 'Hủy', category: 'Nhóm trang phục', updateFailed: 'Chưa lưu được thay đổi. Vui lòng thử lại.',
  },
  en: {
    type: 'Item type', general: 'No specific type', tags: 'Tags', material: 'Material', fit: 'Fit', occasion: 'Occasion',
    tagLimit: 'Choose up to 6 tags.', edit: 'Edit item', name: 'Item name', save: 'Save changes',
    delete: 'Delete item', deleted: 'Item deleted.', saved: 'Changes saved.', image: 'View full-size photo',
    sameSet: 'Items from the same outfit', close: 'Close', cancel: 'Cancel', category: 'Category', updateFailed: 'Changes could not be saved. Try again.',
  },
  'zh-Hant': {
    type: '單品款式', general: '未指定款式', tags: '分類標籤', material: '材質', fit: '版型', occasion: '場合',
    tagLimit: '最多選擇 6 個標籤。', edit: '編輯單品', name: '單品名稱', save: '儲存變更',
    delete: '刪除單品', deleted: '已刪除單品。', saved: '已儲存變更。', image: '查看完整照片',
    sameSet: '同套穿搭的單品', close: '關閉', cancel: '取消', category: '單品類別', updateFailed: '無法儲存變更，請再試一次。',
  },
} satisfies Record<WardrobeLanguage, Record<string, string>>

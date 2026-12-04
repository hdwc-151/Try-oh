export type FashionFrame = {
  id: number
  title: string
  subtitle: string
  tag: string
  category: string
  desc: string
  colors: [string, string, string]
  accent: string
}

export type ConveyorViewMode = 'sketch' | 'curved' | 'cinema'

export const FASHION_FRAMES: FashionFrame[] = [
  {
    id: 1,
    title: 'PHÒNG THỬ ĐỒ ẢO AI',
    subtitle: 'VIRTUAL TRY-ON',
    tag: 'Ướm thử trực quan',
    category: 'Thử đồ AI',
    desc: 'Ướm thử trang phục trực tiếp lên vóc dáng thực tế của bạn trong 1.2s, chuẩn xác về ánh sáng, nếp vải và độ rủ tự nhiên.',
    colors: ['#12182c', '#2c193e', '#ff5a6e'],
    accent: '#ff5a6e',
  },
  {
    id: 2,
    title: 'SỐ HOÁ TỦ ĐỒ 1-CHẠM',
    subtitle: 'DIGITAL CLOSET',
    tag: 'Tách nền tự động',
    category: 'Tủ đồ thông minh',
    desc: 'Chụp ảnh bằng điện thoại, AI tự động tách nền studio trong suốt và phân loại áo, quần, váy, giày trong tích tắc.',
    colors: ['#0d2318', '#173f24', '#52b788'],
    accent: '#52b788',
  },
  {
    id: 3,
    title: 'GỢI Ý THEO THỜI TIẾT',
    subtitle: 'WEATHER ADAPTIVE',
    tag: 'Đồng bộ thời tiết',
    category: 'Trợ lý Stylist',
    desc: 'Tự động cập nhật nhiệt độ và nắng mưa thực tế tại địa phương để đề xuất chất liệu và phom dáng thoáng mát, phù hợp nhất.',
    colors: ['#241508', '#6b4623', '#f5b041'],
    accent: '#f5b041',
  },
  {
    id: 4,
    title: 'PHỐI ĐỒ THEO HOÀN CẢNH',
    subtitle: 'OCCASION STYLIST',
    tag: 'Chuẩn sự kiện',
    category: 'Trợ lý Stylist',
    desc: 'Lựa chọn bối cảnh: Đi biển, Đi làm, Dạo phố, Hẹn hò, Dự tiệc — AI tự động lọc và kết hợp các món đồ có sẵn trong tủ.',
    colors: ['#042235', '#0f544b', '#00dfd8'],
    accent: '#00dfd8',
  },
  {
    id: 5,
    title: 'PHỐI MÀU HÀI HOÀ 100%',
    subtitle: 'COLOR HARMONY',
    tag: 'Bánh xe màu sắc',
    category: 'Quy tắc thẩm mỹ',
    desc: 'Thuật toán phối màu chuẩn thời trang (đơn sắc, tương phản, tông trung tính) đảm bảo tổng thể trang phục luôn thanh lịch.',
    colors: ['#171412', '#383533', '#e0a96d'],
    accent: '#e0a96d',
  },
  {
    id: 6,
    title: 'TỦ ĐỒ CON NHỘNG CAPSULE',
    subtitle: 'MINIMALIST WARDROBE',
    tag: 'Tối ưu tủ đồ',
    category: 'Chiến lược phối đồ',
    desc: 'Tối đa hoá hơn 30 bản phối đa dạng chỉ từ những món đồ cơ bản chọn lọc, tiết kiệm thời gian chọn đồ mỗi sáng.',
    colors: ['#1c1c1c', '#333333', '#ffffff'],
    accent: '#ffffff',
  },
  {
    id: 7,
    title: 'BÌNH CHỌN CÙNG BẠN BÈ',
    subtitle: 'SOCIAL FASHION POLL',
    tag: 'Góp ý nhanh 5s',
    category: 'Cộng đồng',
    desc: 'Phân vân giữa các bộ đồ trước buổi hẹn? Tạo poll bình chọn bí mật gửi cho hội bạn thân để nhận ý kiến khách quan tức thì.',
    colors: ['#2e042c', '#6b006b', '#ff69b4'],
    accent: '#ff69b4',
  },
  {
    id: 8,
    title: 'XUẤT LOOKBOOK CHUẨN TẠP CHÍ',
    subtitle: 'EDITORIAL LOOKBOOK',
    tag: 'Poster chất lượng cao',
    category: 'Lưu & Chia sẻ',
    desc: 'Lưu giữ nhật ký phong cách cá nhân với poster lookbook Showcase Grid sắc nét kèm ghi chú nhiệt độ và thông điệp của stylist.',
    colors: ['#151d2a', '#283344', '#38bdf8'],
    accent: '#38bdf8',
  },
]

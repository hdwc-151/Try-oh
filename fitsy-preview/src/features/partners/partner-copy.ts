import type { WardrobeLanguage } from '../../shared/wardrobe/ui-language'
import type { CampaignField } from './campaign-economics'

export const campaignSignals = ['reach', 'orders', 'returns', 'cost'] as const
type CampaignSignal = typeof campaignSignals[number]

const vi = {
  heading: 'Công cụ cho đối tác Fitsy',
  lead: 'Chuẩn bị nội dung sản phẩm và kiểm tra khả năng hòa vốn trước khi tăng ngân sách.',
  story: 'Cuối cùng món này có mặc được với những gì mình đã có? Fitsy lấy câu hỏi đó làm điểm bắt đầu để giới thiệu thiết kế có thể bước vào đời sống hằng ngày.',
  start: 'Mới bắt đầu', adapt: 'Đang điều chỉnh', steps: 'Việc cần làm',
  startSteps: [
    'Chọn một nhóm người mua và tối đa ba sản phẩm để thử.',
    'Chuẩn bị ảnh thật, nơi sản xuất, bảng kích cỡ và điều kiện đổi trả.',
    'Tính hòa vốn và thống nhất ngân sách tối đa trước khi nhận hợp tác.',
  ],
  adaptSteps: [
    'Ghi nguồn và ngày áp dụng khi giá, phí sàn hoặc điều khoản cộng tác thay đổi.',
    'So sánh tỷ lệ vào trang, đặt đơn và giữ đơn. Đối chiếu một thay đổi mỗi lượt thử.',
    'Tính lại lãi góp trước khi tăng chi. Tạm dừng khi lãi góp không đủ hoặc đội không theo kịp khối lượng xử lý.',
  ],
  diagnosis: 'Chiến dịch đang vướng ở đâu?',
  signals: {
    reach: { label: 'Ít khách vào xem', action: 'Thử một nội dung nói rõ dịp mặc và đối tượng. So sánh lượt vào trang sản phẩm trên cùng mức chi.' },
    orders: { label: 'Có lượt xem, ít đơn', action: 'Kiểm tra tồn kho, bảng kích cỡ, tổng tiền và đổi trả. Sửa phần người mua hay hỏi nhất rồi đo lại trên cùng nguồn khách.' },
    returns: { label: 'Nhiều đơn hoàn', action: 'Ghi lý do theo từng mã sản phẩm. Nếu lệch kích cỡ hoặc giao chậm, xử lý bảng đo hoặc năng lực giao trước khi tăng chi.' },
    cost: { label: 'Chi phí tăng', action: 'Đưa phí mới vào kịch bản Sau thay đổi. Nếu số đơn hòa vốn vượt mức đội có thể xử lý, thương lượng lại phạm vi hợp tác hoặc giảm chi.' },
  } satisfies Record<CampaignSignal, { label: string; action: string }>,
  calculator: 'So sánh chi phí trong 30 ngày',
  current: 'Hiện tại', alternative: 'Sau thay đổi', copyCurrent: 'Sao chép số liệu hiện tại',
  inputHint: 'Dùng số dự kiến của cùng một giai đoạn 30 ngày. Nhập 0 cho khoản không phát sinh.',
  returnHint: 'Chi phí mỗi đơn hoàn gồm khoản mất thực tế sau thu hồi hàng, chẳng hạn phí giao và xử lý.',
  fixedHint: 'Cộng phí gói, chi phí KOC/KOL và ngân sách quảng cáo cố định trong 30 ngày. Phí tính theo đơn nằm ở ô tỷ lệ.',
  complete: 'Điền đủ các ô để xem kết quả ước tính.', perOrder: 'Lãi góp kỳ vọng mỗi đơn đã đặt',
  period: 'Kết quả dự kiến trong 30 ngày', breakEven: 'Số đơn để hòa vốn', none: 'Chưa có điểm hòa vốn',
  loss: 'Ở mức đơn này, kịch bản còn lỗ.', estimation: 'Đây là ước tính theo số bạn nhập. Vui lòng đối chiếu với sao kê và chi phí thực tế.',
  fields: {
    price: 'Giá thực thu trước phí (₫)', productCost: 'Giá vốn mỗi sản phẩm (₫)', fulfillment: 'Đóng gói và phí giao do nhà bán chịu (₫)',
    feeRate: 'Tỷ lệ phí và hoa hồng theo đơn (%)', returnRate: 'Tỷ lệ hoàn đơn (%)', returnLoss: 'Khoản mất mỗi đơn hoàn (₫)',
    fixedCost: 'Tổng chi phí cố định (₫)', orders: 'Số đơn dự kiến',
  },
}

export const partnerCopy = {
  vi,
  en: {
    heading: 'Tools for Fitsy partners',
    lead: 'Prepare product information and check break-even volume before increasing the budget.',
    story: 'Will I wear this with things I already own? Fitsy starts with that question when introducing designs for everyday life.',
    start: 'Getting started', adapt: 'Adjusting a campaign', steps: 'What to do',
    startSteps: [
      'Pick one buyer group and up to three products to test.',
      'Prepare real photos, the place of production, the size guide, and return terms.',
      'Calculate break-even volume and agree on a budget cap before starting a collaboration.',
    ],
    adaptSteps: [
      'Record the source and effective date whenever prices, marketplace fees, or collaboration terms change.',
      'Compare product views, orders, and orders kept. Test one change at a time.',
      'Recalculate contribution before increasing spend. Pause if contribution or operational capacity drops too far.',
    ],
    diagnosis: 'Where is your campaign getting stuck?',
    signals: {
      reach: { label: 'Few product visits', action: 'Try one post that names the occasion and audience. Compare product-page visits at the same level of spend.' },
      orders: { label: 'Views with few orders', action: 'Check stock, sizing, total cost, and returns. Fix the detail buyers ask about most, then measure again with the same traffic source.' },
      returns: { label: 'Many returns', action: 'Log return reasons by SKU. Fix size guidance or dispatch capacity before increasing spend if fit or shipping is the issue.' },
      cost: { label: 'Costs are rising', action: 'Enter the new fees in After the change. If break-even volume exceeds capacity, renegotiate the work or cut spend.' },
    },
    calculator: 'Compare costs over 30 days',
    current: 'Current scenario', alternative: 'After the change', copyCurrent: 'Copy current figures',
    inputHint: 'Use figures from the same 30-day period. Enter 0 for costs you do not incur.',
    returnHint: 'Include the actual cost of each return after recovery, such as shipping and handling.',
    fixedHint: 'Include plan fees, creator fees, and fixed ad spending for 30 days. Put per-order fees in the rate field.',
    complete: 'Complete the fields to see your estimate.', perOrder: 'Expected contribution per order placed',
    period: 'Estimated 30-day result', breakEven: 'Orders to break even', none: 'No break-even volume',
    loss: 'This scenario shows a loss at the entered order volume.', estimation: 'Estimates are based on your inputs. Compare them with your statements and actual costs.',
    fields: {
      price: 'Sale price before fees (₫)', productCost: 'Cost of goods per item (₫)', fulfillment: 'Seller-paid packing and shipping (₫)',
      feeRate: 'Fees and commission per order (%)', returnRate: 'Return rate (%)', returnLoss: 'Loss per returned order (₫)',
      fixedCost: 'Total fixed costs (₫)', orders: 'Expected orders',
    },
  },
  'zh-Hant': {
    heading: 'Fitsy 合作夥伴工具',
    lead: '準備商品資料，並在增加預算前評估損益平衡。',
    story: '這件單品能搭配我已有的衣物嗎？Fitsy 從這個問題出發，介紹能融入日常生活的設計。',
    start: '開始販售', adapt: '調整活動', steps: '建議步驟',
    startSteps: [
      '選一群目標顧客，並挑選最多三項商品進行測試。',
      '準備商品實拍、產地、尺寸表與退換貨條件。',
      '開始合作前，先算出損益平衡點並訂定預算上限。',
    ],
    adaptSteps: [
      '價格、平台費用或合作條件變更時，記錄來源和生效日期。',
      '比較商品瀏覽、下單與保留訂單的比率。每次只測試一項變更。',
      '提高支出前先重新計算邊際貢獻。貢獻不足或團隊負荷過重時，暫停活動。',
    ],
    diagnosis: '活動在哪個環節遇到困難？',
    signals: {
      reach: { label: '商品瀏覽量偏低', action: '測試一則說明穿搭情境和目標客群的內容，在相同預算下比較商品頁瀏覽量。' },
      orders: { label: '有瀏覽，少下單', action: '檢查庫存、尺寸表、總價和退換貨。先改善買家最常詢問的資訊，再用同一流量來源重新衡量。' },
      returns: { label: '退貨偏多', action: '按商品編號記錄退貨原因。若是尺寸或到貨問題，先改善尺寸資訊或出貨能力，再提高預算。' },
      cost: { label: '成本上升', action: '將新費率輸入「調整後」。若損益平衡所需訂單超過團隊處理能力，重新協商合作範圍或降低支出。' },
    },
    calculator: '比較 30 天成本',
    current: '目前情境', alternative: '調整後', copyCurrent: '複製目前數值',
    inputHint: '請使用同一個 30 天期間的數值。未發生的費用可輸入 0。',
    returnHint: '填寫收回商品後仍需負擔的退貨成本，例如運費及處理費。',
    fixedHint: '加總 30 天的方案費、創作者費用和固定廣告支出。每筆訂單費率另填。',
    complete: '填妥欄位即可查看預估值。', perOrder: '每筆下單的預期邊際貢獻',
    period: '30 天預估損益', breakEven: '損益平衡所需訂單數', none: '無法達到損益平衡',
    loss: '依輸入的訂單量，此情境預估為虧損。', estimation: '結果依輸入數值估算，請核對對帳單和實際成本。',
    fields: {
      price: '扣費前售價 (₫)', productCost: '每件商品成本 (₫)', fulfillment: '賣家負擔的包裝與運費 (₫)',
      feeRate: '訂單費用與佣金比率 (%)', returnRate: '退貨率 (%)', returnLoss: '每筆退貨損失 (₫)',
      fixedCost: '固定成本總額 (₫)', orders: '預期訂單數',
    },
  },
} satisfies Record<WardrobeLanguage, typeof vi & { fields: Record<CampaignField, string> }>

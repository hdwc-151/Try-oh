const FitsyPartnerPreview = (() => {
  const origin = 'https://catalog.fitsy.invalid';
  const trackingKeys = new Set(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']);
  const catalog = new Map([
    ['/san-pham/kinh-tron', {
      sku: 'FITSY-DEMO-EY01', name: 'Kính tròn màu hổ phách', color: 'Hổ phách',
      widthMm: 138, media: 'model3d', poster: 'assets/kinh-tron.png', model: 'assets/kinh-tron.glb',
      provenance: 'Mô hình và ảnh tạo từ hình học của gói thử nghiệm.',
    }],
    ['/san-pham/kinh-tron-anh', {
      sku: 'FITSY-DEMO-EY02', name: 'Kính tròn màu hổ phách', color: 'Hổ phách',
      widthMm: 138, media: 'poster',
      poster: 'assets/kinh-tron.png', provenance: 'Mẫu kiểm tra đường lui bằng ảnh.',
    }],
  ]);

  function resolve(value) {
    const input = value.trim();
    if (!input || input.length > 600) return { error: 'Dán một liên kết sản phẩm hợp lệ.' };
    let url;
    try { url = new URL(input); }
    catch { return { error: 'Dán một liên kết sản phẩm bắt đầu bằng https://.' }; }
    if (url.origin !== origin || url.username || url.password) {
      return { error: 'Tên miền này chưa có trong danh mục đối tác mẫu.' };
    }
    if ([...url.searchParams.keys()].some(key => !trackingKeys.has(key))) {
      return { error: 'Hãy dùng liên kết đến đúng biến thể trong danh mục mẫu.' };
    }
    const path = url.pathname.replace(/\/+$/, '');
    const product = catalog.get(path);
    if (!product) return { error: 'Mẫu này chưa có trong danh mục.' };
    return { product, canonical: origin + path };
  }

  return { resolve, sampleUrl: origin + '/san-pham/kinh-tron' };
})();

if (typeof module !== 'undefined') module.exports = FitsyPartnerPreview;

import { wardrobeLanguages, type WardrobeLanguage } from '../../shared/wardrobe/ui-language'

export const landingLanguages = wardrobeLanguages
export type LandingLanguage = WardrobeLanguage

type Named = { name: string; items: string[] }

export type LandingCopy = {
  title: string
  enter: string
  nav: { label: string; home: string; wardrobe: string; mix: string; tryOn: string }
  hero: { scene: string; choose: string; previous: string; next: string; look: (position: number, name: string) => string; looks: Named[] }
  rail: { title: string[]; scene: string; previous: string; next: string; pieces: { name: string; kind: string }[] }
  weather: {
    title: string[]; temperature: string; feels: string[]; shuffle: string
    bands: Record<'tops' | 'bottoms' | 'shoes', { previous: string; next: string; items: string[] }>
  }
  tryOn: { title: string[]; scene: string; steps: { title: string; detail: string }[]; choose: string; looks: string[] }
  friends: { title: string[]; points: string[]; hint: string; picked: string; outfits: { name: string; photo: string }[] }
  closing: { print: string; scene: string; title: string }
  footer: { language: string; theme: string; lightMode: string; darkMode: string; privacy: string; terms: string; contact: string; login: string }
}

const vi: LandingCopy = {
  title: 'Try-oh, phòng thử đồ ảo',
  enter: 'Vào phòng thử',
  nav: { label: 'Điều hướng chính', home: 'Try-oh, lên đầu trang', wardrobe: 'Tủ đồ', mix: 'Phối đồ', tryOn: 'Thử đồ' },
  hero: {
    scene: 'Tấm rèm phòng thử đồ bằng vải 3D, mở dần khi cuộn trang để lộ từng người mặc một bộ, sáu bộ nối tiếp nhau',
    choose: 'Chọn bộ trang phục', previous: 'Bộ trước', next: 'Bộ tiếp theo',
    look: (position, name) => `Bộ ${position}: ${name}`,
    looks: [
      { name: 'Yếm jeans và áo kẻ', items: ['Áo thun kẻ dài tay', 'Yếm jeans xanh', 'Sneaker vải kem'] },
      { name: 'Cardigan kem và quần nâu', items: ['Mũ newsboy xám', 'Cardigan len kem', 'Sơ mi kẻ sọc nâu', 'Quần âu nâu đậm', 'Giày derby da nâu'] },
      { name: 'Khăn choàng trăng sao và đầm trắng', items: ['Khăn choàng móc trăng sao', 'Đầm trắng xếp tầng', 'Giày búp bê bạc'] },
      { name: 'Gi-lê len và quần kaki', items: ['Gi-lê len đỏ rượu', 'Sơ mi sọc xanh', 'Quần kaki ống rộng', 'Giày da nâu'] },
      { name: 'Măng tô camel và khăn len', items: ['Khăn len kẻ', 'Măng tô camel', 'Váy len vặn thừng', 'Túi da nâu', 'Bốt da cao cổ'] },
      { name: 'Linen mùa hè', items: ['Mũ bucket cói', 'Kính râm đồi mồi', 'Sơ mi linen trắng', 'Quần short linen be', 'Dép quai chéo da nâu'] },
    ],
  },
  rail: {
    title: ['Cả tủ đồ gói gọn', 'trong một không gian'],
    scene: 'Thanh treo đồ 3D với nhiều món quần áo, món đang chọn quay ra phía trước',
    previous: 'Món trước', next: 'Món tiếp theo',
    pieces: [
      { name: 'Sơ mi flannel đỏ', kind: 'Áo' },
      { name: 'Kimono chắp vải', kind: 'Áo khoác' },
      { name: 'Măng tô camel', kind: 'Áo khoác' },
      { name: 'Cardigan xanh nơ hồng', kind: 'Áo khoác' },
      { name: 'Quần đũi đỏ gạch', kind: 'Quần' },
      { name: 'Blazer xanh lá', kind: 'Áo khoác' },
      { name: 'Áo len màu bí đỏ', kind: 'Áo' },
      { name: 'Váy quấn xanh xô thơm', kind: 'Váy' },
      { name: 'Áo tweed hồng viền đen', kind: 'Áo khoác' },
      { name: 'Áo thun kẻ ngang', kind: 'Áo' },
      { name: 'Măng tô đỏ rượu', kind: 'Áo khoác' },
      { name: 'Áo lông cừu thổ cẩm', kind: 'Áo khoác' },
      { name: 'Sơ mi xanh nhạt', kind: 'Áo' },
      { name: 'Chân váy kẻ xếp ly', kind: 'Chân váy' },
    ],
  },
  weather: {
    title: ['Hôm nay', 'bao nhiêu độ?'],
    temperature: 'Nhiệt độ ngoài trời',
    feels: ['Lạnh, cần áo khoác dày', 'Se lạnh, thêm áo len hoặc blazer', 'Mát trời, sơ mi hay áo thun là đủ', 'Nóng, chọn đồ thoáng'],
    shuffle: 'Đổi bộ khác',
    bands: {
      tops: {
        previous: 'Áo trước', next: 'Áo tiếp theo',
        items: ['Áo duffle xanh rêu', 'Áo len màu bí đỏ', 'Sơ mi xanh nhạt', 'Áo bèo tím nhạt', 'Áo thun kẻ ngang', 'Măng tô camel', 'Măng tô đỏ rượu', 'Áo len vặn thừng kem', 'Blazer xanh lá', 'Sơ mi denim', 'Áo thun hồng đất'],
      },
      bottoms: {
        previous: 'Quần hoặc váy trước', next: 'Quần hoặc váy tiếp theo',
        items: ['Quần jeans xanh', 'Chân váy kẻ xếp ly', 'Quần âu ống rộng kem', 'Chân váy tennis trắng', 'Quần túi hộp trắng ngà', 'Quần âu xám', 'Quần nhung tăm nâu', 'Quần short kaki', 'Quần short jeans'],
      },
      shoes: {
        previous: 'Giày trước', next: 'Giày tiếp theo',
        items: ['Bốt da đen', 'Giày búp bê đỏ rượu', 'Giày lười nâu', 'Dép đan chéo', 'Sneaker cổ cao', 'Bốt chelsea nâu', 'Bốt da lộn nâu', 'Sneaker trắng', 'Sandal da nâu'],
      },
    },
  },
  tryOn: {
    title: ['Từ món rời rạc', 'thành bộ', 'hoàn chỉnh'],
    scene: 'Các món đồ rời bay vào và dệt thành một bộ hoàn chỉnh trên người mẫu',
    steps: [
      { title: 'Chọn món', detail: 'Từ tủ đồ của bạn hoặc tủ đồ mẫu.' },
      { title: 'Ghép lên ảnh của bạn', detail: 'Chỉ cần một ảnh toàn thân.' },
      { title: 'Xem trước khi mặc', detail: 'Xem từ phía trước hoặc phía sau.' },
    ],
    choose: 'Chọn bộ để xem ghép',
    looks: ['Trench và sơ mi tím', 'Khoác hồng, váy tầng', 'Len bạc hà, váy voan'],
  },
  friends: {
    title: ['Phân vân?', 'Hỏi bạn bè'],
    points: ['Tạo bình chọn từ vài bộ bạn thích.', 'Bạn bè chọn bộ hợp với bạn nhất.', 'Lưu lại bộ ưng ý để lần sau mặc theo.'],
    hint: 'Thử bấm vào bộ bạn thích hơn.',
    picked: 'Đã chọn',
    outfits: [
      { name: 'Sơ mi kẻ, short linen', photo: 'Người mẫu mặc sơ mi kẻ xanh và quần short linen trắng' },
      { name: 'Polo len, quần âu be', photo: 'Người mẫu mặc áo polo len kem và quần âu be' },
    ],
  },
  closing: { print: 'đến lượt bạn', scene: 'Tấm rèm khép lại, trên vải in dòng chữ Đến lượt bạn', title: 'Thử bộ đầu tiên của bạn' },
  footer: {
    language: 'Ngôn ngữ', theme: 'Giao diện tối', lightMode: 'Chuyển sang giao diện sáng', darkMode: 'Chuyển sang giao diện tối',
    privacy: 'Quyền riêng tư', terms: 'Điều khoản', contact: 'Liên hệ', login: 'Đăng nhập',
  },
}

const en: LandingCopy = {
  title: 'Try-oh, a virtual fitting room',
  enter: 'Open fitting room',
  nav: { label: 'Main navigation', home: 'Try-oh, back to top', wardrobe: 'Wardrobe', mix: 'Mix', tryOn: 'Try on' },
  hero: {
    scene: 'A 3D fabric fitting-room curtain that opens as you scroll to reveal one person at a time, six outfits in a row',
    choose: 'Choose an outfit', previous: 'Previous outfit', next: 'Next outfit',
    look: (position, name) => `Outfit ${position}: ${name}`,
    looks: [
      { name: 'Denim overalls and striped tee', items: ['Striped long-sleeve tee', 'Blue denim overalls', 'Cream canvas sneakers'] },
      { name: 'Cream cardigan and brown trousers', items: ['Grey newsboy cap', 'Cream knit cardigan', 'Brown striped shirt', 'Dark brown trousers', 'Brown leather derbies'] },
      { name: 'Moon and star shawl with a white dress', items: ['Moon and star crochet shawl', 'White tiered dress', 'Silver ballet flats'] },
      { name: 'Knit vest and khakis', items: ['Burgundy knit vest', 'Blue striped shirt', 'Wide-leg khakis', 'Brown leather shoes'] },
      { name: 'Camel coat and wool scarf', items: ['Plaid wool scarf', 'Camel coat', 'Cable-knit dress', 'Brown leather bag', 'Tall leather boots'] },
      { name: 'Summer linen', items: ['Straw bucket hat', 'Tortoiseshell sunglasses', 'White linen shirt', 'Beige linen shorts', 'Brown leather slides'] },
    ],
  },
  rail: {
    title: ['Your whole wardrobe', 'in one place'],
    scene: 'A 3D clothes rail with many pieces, the selected one turned to the front',
    previous: 'Previous piece', next: 'Next piece',
    pieces: [
      { name: 'Red flannel shirt', kind: 'Top' },
      { name: 'Patchwork kimono', kind: 'Outerwear' },
      { name: 'Camel coat', kind: 'Outerwear' },
      { name: 'Blue cardigan with pink bows', kind: 'Outerwear' },
      { name: 'Brick red linen trousers', kind: 'Bottoms' },
      { name: 'Green blazer', kind: 'Outerwear' },
      { name: 'Pumpkin sweater', kind: 'Top' },
      { name: 'Sage wrap dress', kind: 'Dress' },
      { name: 'Pink tweed jacket', kind: 'Outerwear' },
      { name: 'Striped tee', kind: 'Top' },
      { name: 'Burgundy coat', kind: 'Outerwear' },
      { name: 'Patterned fleece jacket', kind: 'Outerwear' },
      { name: 'Light blue shirt', kind: 'Top' },
      { name: 'Pleated plaid skirt', kind: 'Skirt' },
    ],
  },
  weather: {
    title: ['How warm', 'is it today?'],
    temperature: 'Outdoor temperature',
    feels: ['Cold, wear a heavy coat', 'Cool, add a sweater or blazer', 'Mild, a shirt or tee is enough', 'Hot, keep it light and airy'],
    shuffle: 'Another outfit',
    bands: {
      tops: {
        previous: 'Previous top', next: 'Next top',
        items: ['Dark green duffle coat', 'Pumpkin sweater', 'Light blue shirt', 'Lilac ruffle top', 'Striped tee', 'Camel coat', 'Burgundy coat', 'Cream cable-knit sweater', 'Green blazer', 'Denim shirt', 'Dusty rose tee'],
      },
      bottoms: {
        previous: 'Previous bottoms', next: 'Next bottoms',
        items: ['Blue jeans', 'Pleated plaid skirt', 'Cream wide-leg trousers', 'White tennis skirt', 'Off-white cargo trousers', 'Grey trousers', 'Brown corduroys', 'Khaki shorts', 'Denim shorts'],
      },
      shoes: {
        previous: 'Previous shoes', next: 'Next shoes',
        items: ['Black leather boots', 'Burgundy ballet flats', 'Brown loafers', 'Cross-strap sandals', 'High-top sneakers', 'Brown chelsea boots', 'Brown suede boots', 'White sneakers', 'Brown leather sandals'],
      },
    },
  },
  tryOn: {
    title: ['From single pieces', 'to one finished', 'outfit'],
    scene: 'Separate pieces fly in and weave into a complete outfit on a model',
    steps: [
      { title: 'Pick your pieces', detail: 'From your own wardrobe or the sample one.' },
      { title: 'Put them on your photo', detail: 'One full-length photo is all you need.' },
      { title: 'See it before you wear it', detail: 'Look from the front or the back.' },
    ],
    choose: 'Choose an outfit to preview',
    looks: ['Trench and lilac shirt', 'Pink jacket, tiered dress', 'Mint knit, tulle skirt'],
  },
  friends: {
    title: ['Can’t decide?', 'Ask friends'],
    points: ['Put a few outfits you like in a poll.', 'Friends pick the one that suits you.', 'Save your favorites to wear again.'],
    hint: 'Try it: tap the one you like more.',
    picked: 'Picked',
    outfits: [
      { name: 'Striped shirt, linen shorts', photo: 'Model wearing a blue striped shirt and white linen shorts' },
      { name: 'Knit polo, beige trousers', photo: 'Model wearing a cream knit polo and beige trousers' },
    ],
  },
  closing: { print: 'your turn', scene: 'The curtain closes, printed with the words Your turn', title: 'Try on your first outfit' },
  footer: {
    language: 'Language', theme: 'Dark theme', lightMode: 'Switch to light mode', darkMode: 'Switch to dark mode',
    privacy: 'Privacy', terms: 'Terms', contact: 'Contact', login: 'Sign in',
  },
}

export const landingCopy: Record<LandingLanguage, LandingCopy> = { vi, en }

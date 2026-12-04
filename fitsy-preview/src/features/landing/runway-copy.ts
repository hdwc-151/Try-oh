import type { LandingLanguage } from './landing-copy'

type LocalizedLook = [title: string, pieces: string[]]

export const runwayNames = {
  'en': [
    ["Pink striped shirt",["Pink striped shirt","Brown and cream striped tie","Brown khaki joggers","High-top canvas shoes"]],
    ["Khaki and white lace",["Checked-trim khaki jacket","White lace skirt","Wool beret","Brick patterned tie","Polka dot silk scarf","Brown leather bag","Suede boots"]],
    ["Cream knit polo",["Knit polo","Pleated cream trousers","White sneakers"]],
    ["Brown turtleneck and flares",["Ribbed turtleneck","High-waisted flares","Black pointed pumps"]],
    ["Black coat and trousers",["Black wool coat","Wrap sweater","Wide-leg trousers","Brown leather belt","Brown shoulder bag","Pointed heels"]],
    ["Contemporary hanbok",["Black jeogori","Black sash","Cream pleated trousers","Lace-up leather shoes"]],
    ["Purple floral kimono",["Peony kimono","White underrobe","White hakama","White obi","Zori sandals"]],
    ["Off-shoulder shirt and boots",["Off-shoulder shirt","Brown tie","Brown A-line skirt","Tall leather boots"]],
    ["Henley and cargo trousers",["Long-sleeved henley","Wide-leg cargo trousers","Lace-up leather shoes"]],
    ["Double-breasted jacket and jeans",["Double-breasted jacket","Black long-sleeved tee","Barrel-leg jeans","Beret","Chain bag"]],
  ],
  'zh-Hant': [
    ["粉色條紋襯衫",["粉色條紋襯衫","棕色米白條紋領帶","棕色卡其束口褲","高筒帆布鞋"]],
    ["卡其與白蕾絲",["格紋滾邊卡其外套","白色蕾絲裙","羊毛貝雷帽","磚紅印花領帶","波點絲巾","棕色皮包","麂皮靴"]],
    ["奶油色針織 Polo 衫",["針織 Polo 衫","奶油色打褶西裝褲","白色運動鞋"]],
    ["棕色高領與喇叭褲",["羅紋高領毛衣","高腰喇叭褲","黑色尖頭跟鞋"]],
    ["黑色大衣與寬褲",["黑色羊毛大衣","交叉式毛衣","寬管西裝褲","棕色皮帶","棕色肩背包","尖頭高跟鞋"]],
    ["現代韓服",["黑色韓服短上衣","黑色腰帶","米色打褶裙褲","綁帶皮鞋"]],
    ["紫花和服",["牡丹花紋和服","白色內襯","白色袴","白色腰帶","草履"]],
    ["露肩襯衫與長靴",["露肩襯衫","棕色領帶","棕色 A 字裙","高筒皮靴"]],
    ["亨利領上衣與工裝褲",["長袖亨利領上衣","寬管工裝褲","綁帶皮鞋"]],
    ["雙排扣外套與牛仔褲",["雙排扣外套","黑色長袖上衣","弧形牛仔褲","貝雷帽","鏈條包"]],
  ],
} satisfies Record<Exclude<LandingLanguage, 'vi'>, LocalizedLook[]>

import type { GarmentAttributes } from '../garments/garment-attributes.js'
import type { GarmentPromptInfo, TryOnAngle } from '../providers/image-provider.js'

const angleDescriptions: Record<TryOnAngle, string> = {
  front: 'front view facing the camera',
  back: 'direct back view, seen from behind, facing away from the camera',
}

// Gạch nối tính là một phần của từ để "tie-dye", "cap-sleeve" không bị hiểu là cà vạt, mũ.
function hasWholeWord(text: string, word: string): boolean {
  return new RegExp(`(?<![\\p{L}\\p{N}-])${word}(?:e?s)?(?![\\p{L}\\p{N}-])`, 'u').test(text)
}

/**
 * Category is intentionally used ONLY as a coarse anatomical placement hint.
 * The reference image + item name remain the source of truth for what the item is
 * and what it looks like.
 */
function getPlacementHint(name: string, category: string): string {
  if (category === 'outfit_set') {
    // Ảnh "Bộ phối sẵn": nhiều món chụp chung trong một ảnh.
    return 'the whole body: this one reference shows a full outfit; dress the person in every piece it shows (tops, outerwear, bottoms, footwear, accessories), each in its natural place, replacing their own outfit; small pieces such as a bow or clip go in the hair, earrings on the ears, never in a hand'
  }
  const lower = name.normalize('NFC').toLowerCase()
  const has = (word: string) => hasWholeWord(lower, word)

  // Name-specific placement is useful for accessories because many of them may
  // share one broad "accessories" category.
  if (
    has('nịt đùi') ||
    has('đai đùi') ||
    has('thigh garter') ||
    has('thigh strap') ||
    has('leg garter')
  ) {
    return 'upper thigh; keep the exact left/right side shown or implied by the reference'
  }

  if (
    has('thắt lưng') ||
    has('dây lưng') ||
    has('waist belt') ||
    lower === 'belt'
  ) {
    return 'waist / waistband'
  }

  if (
    has('đồng hồ') ||
    has('watch') ||
    has('wristwatch') ||
    has('smartwatch') ||
    has('vòng tay') ||
    has('bracelet')
  ) {
    return 'wrist / arm'
  }

  if (
    has('kính') ||
    has('glasses') ||
    has('eyeglasses') ||
    has('sunglasses')
  ) {
    return 'face / eyes'
  }

  if (
    has('kẹp tóc') ||
    has('cài tóc') ||
    has('nơ tóc') ||
    has('buộc tóc') ||
    has('hair clip') ||
    has('hair bow') ||
    has('hairpin') ||
    has('barrette') ||
    has('scrunchie') ||
    has('headband')
  ) {
    return 'hair, worn in the hair (never held in a hand)'
  }

  if (
    has('trâm cài') ||
    has('ghim cài') ||
    has('brooch')
  ) {
    return 'chest / lapel, pinned on the clothing'
  }

  if (
    has('mũ') ||
    has('nón') ||
    has('hat') ||
    has('cap') ||
    has('beanie') ||
    has('beret')
  ) {
    return 'head'
  }

  if (
    has('vòng cổ') ||
    has('dây chuyền') ||
    has('necklace')
  ) {
    return 'neck / collarbone'
  }

  if (
    has('hoa tai') ||
    has('khuyên tai') ||
    has('earring')
  ) {
    return 'ears'
  }

  if (has('nhẫn') || has('ring')) {
    return 'fingers'
  }

  if (
    has('túi') ||
    has('bag') ||
    has('handbag') ||
    has('purse') ||
    has('tote') ||
    has('clutch') ||
    has('balo') ||
    has('backpack')
  ) {
    if (has('balo') || has('backpack')) {
      return 'back / shoulders'
    }

    if (has('chéo') || has('crossbody')) {
      return 'across the torso'
    }

    if (
      has('cầm tay') ||
      has('clutch') ||
      has('xách')
    ) {
      return 'hand / forearm'
    }

    return 'hand, forearm, shoulder, or torso according to the item reference and item name'
  }

  if (
    has('khăn') ||
    has('scarf') ||
    has('scarves') ||
    has('headscarf') ||
    has('bandana') ||
    has('cà vạt') ||
    has('necktie') ||
    has('bowtie') ||
    has('bow-tie') ||
    has('tie')
  ) {
    return 'neck / collar area'
  }

  if (
    has('tất') ||
    has('vớ') ||
    has('sock')
  ) {
    return 'both feet / ankles, worn as a matching left-and-right pair'
  }

  // Coarse category fallback. This does NOT define the item's visual identity.
  if (category === 'tops') {
    return 'upper body / torso'
  }

  if (category === 'outerwear') {
    return 'over the upper body'
  }

  if (category === 'onepiece') {
    // Đồ một mảnh (váy liền, jumpsuit, kimono, áo dài) thay cả áo lẫn quần đang mặc.
    return 'whole body from shoulders to legs as ONE continuous garment, replacing both the current top and bottom'
  }

  if (category === 'bottoms') {
    return 'lower body'
  }

  if (category === 'shoes') {
    // "shoes" here only means foot placement. It must NOT force sandals,
    // slippers, boots, heels, sneakers, etc. to become generic shoes.
    // Product photos often show a single shoe; the person still wears a pair.
    return 'both feet, worn as one matching left-and-right pair (even if the reference shows only one shoe)'
  }

  return 'infer the natural anatomical position from the reference image and item name'
}

type TryOnPromptInput = {
  angle: TryOnAngle
  garmentCount: number
  hasReferenceImage: boolean
  garments?: GarmentPromptInfo[]
  preservePose?: boolean
  /**
   * Góc sau có ảnh góc trước: ảnh gốc của người dùng được gửi thêm ở CUỐI danh sách ảnh
   * (chỉ để giữ nhận dạng). false/thiếu: ảnh 1 là ảnh góc trước và không có ảnh gốc.
   */
  hasOriginalPersonImage?: boolean
}

/**
 * Mô tả ngắn (tiếng Anh) từ thuộc tính AI đã đọc của món, để model tạo ảnh hiểu đúng món ngay cả khi
 * ảnh tham chiếu nhỏ hoặc mờ. Thuộc tính chỉ suy từ loại ('inferred') không đáng tin nên bỏ qua.
 */
export function describeGarmentAttributes(attributes: GarmentAttributes | null | undefined): string | undefined {
  if (!attributes || attributes.source === 'inferred') return undefined
  const parts: string[] = []
  if (attributes.subType && attributes.subType !== 'other') parts.push(attributes.subType.replace(/_/g, ' '))
  if (attributes.colors.length) parts.push(`colors ${attributes.colors.join(', ')}`)
  if (attributes.pattern && attributes.pattern !== 'solid') parts.push(`${attributes.pattern} pattern`)
  if (attributes.material && attributes.material !== 'other') parts.push(attributes.material)
  if (attributes.length) parts.push(`${attributes.length} length`)
  if (attributes.fit) parts.push(`${attributes.fit} fit`)
  return parts.length ? parts.join('; ') : undefined
}

/** Danh sách ảnh đầu vào theo đúng thứ tự provider gửi, để model biết ảnh nào là gì. */
function buildImageMap(angle: TryOnAngle, garmentCount: number, hasReferenceImage: boolean, hasOriginalPersonImage: boolean): string {
  const itemsLine = garmentCount === 1
    ? '- Image 2: Garment Reference 1.'
    : `- Images 2 to ${garmentCount + 1}: Garment References 1 to ${garmentCount}, in the order listed under ITEM REFERENCES.`
  if (angle === 'back' && hasReferenceImage) {
    return `INPUT IMAGES (in order):
- Image 1: the previously generated FRONT view of this same person already wearing the supplied items.
${itemsLine}${hasOriginalPersonImage ? `\n- Image ${garmentCount + 2} (last): the original photo of the person. Use it only for identity (face, hair, skin tone, body); ignore its clothes, pose and background.` : ''}`
  }
  return `INPUT IMAGES (in order):
- Image 1: the person (IMAGE 1).
${itemsLine}${hasReferenceImage ? `\n- Image ${garmentCount + 2} (last): a previously generated front view, for continuity only.` : ''}`
}

/** Món được chọn thay đúng phần đồ tương ứng của người trong ảnh, không để sót đồ cũ. */
const OUTFIT_REPLACEMENT_RULE = `OUTFIT REPLACEMENT:
- Each supplied item replaces what the person in IMAGE 1 wears in the same place: a supplied top replaces their top (and any jacket over it, unless outerwear is also supplied); supplied outerwear goes over the top; supplied bottoms replace their pants, shorts or skirt; a supplied one-piece replaces their top, jacket and bottoms; supplied footwear replaces their footwear; a supplied hat, bag, belt, scarf, glasses, jewelry or hair accessory replaces the one in that place (a supplied hair clip or hair bow replaces the person's own hair clip, bow or headband).
- Small worn accessories (hair clips, hair bows, barrettes, brooches, pins, earrings, rings) are always worn on the body in their natural place (hair, ears, chest, fingers), never held in a hand or floating.
- Nothing of a replaced item stays visible: no old collar, sleeve, cuff, hem, waistband, print or shoe peeking out at the edges.
- Body areas that no supplied item covers keep the person's own clothing and footwear from IMAGE 1, unchanged, so the person is always fully dressed (for example their own pants when only a top is supplied).
- Remove the person's own bags, hats and anything held in the hands; the result shows only the supplied items plus the kept basic clothing. A hand that held something stays exactly where it was, in the same gesture, now relaxed and empty (or holding a supplied bag); never move the arm because an object was removed, and never put any other supplied item into that hand.
- Each item fits this person's body naturally at its own length: a cropped top ends above the waist, a long coat reaches the knees or below, trousers reach the ankles.`

/**
 * Chỉ khi người trong ảnh gốc ngồi/tựa/cưỡi lên đồ vật (ghế, xe máy, bậc thang...) mới bỏ dáng đó và đứng
 * mặc định. Đồ cầm tay (túi, điện thoại) và cảnh nền (cây, tường, cửa) không tính: trước đây quy tắc ghi
 * "posed with any object" nên ảnh cầm túi đứng cạnh chậu cây cũng bị đổi sang dáng đứng thẳng buông tay.
 */
const NON_APPAREL_OBJECT_RULE = `SUPPORTING OBJECTS:
- Only if the person in IMAGE 1 is sitting on, leaning on, riding, or standing on a raised object (a chair, stool, sofa, bench, stairs, railing, table, motorbike, bicycle, car, or similar), remove that object and use the DEFAULT POSE instead of the pose that depends on it: standing upright, relaxed, facing the camera, feet on the ground, arms naturally at the sides.
- This does NOT apply to things held in the hands (bag, phone, cup, flowers, sword, cane, umbrella), even when the object's tip rests on the ground, or to scenery behind or beside the person (plants, walls, doors, windows): remove them, but keep the person's own pose exactly.
- Remove a held object COMPLETELY, from the part in the hand to its far end, including every part in front of the body, between the legs, or showing through an open coat. Redraw the clothing, legs or background that was behind it. Never leave a fragment such as a handle, blade, shaft or strap.
- Never draw the chair, vehicle, or any such prop in the result.`

function buildGarmentDetails(garments?: GarmentPromptInfo[]): string {
  if (!garments || garments.length === 0) {
    return ''
  }

  return `ITEM REFERENCES:
${garments
  .map(
    (g, idx) =>
      `- Garment Reference ${idx + 1} (image ${idx + 2})
  Name: "${g.name}"${g.details ? `\n  Details: ${g.details}` : ''}${g.shopPhoto ? '\n  Source: shop product photo' : ''}
  Placement hint: ${getPlacementHint(g.name, g.category)}`,
  )
  .join('\n')}

HOW TO INTERPRET EACH ITEM:
- The REFERENCE IMAGE is the visual source of truth for the item's appearance.
- The ITEM NAME and DETAILS are semantic hints for understanding what the item is; when they disagree with the image, the image wins.
- The PLACEMENT HINT only indicates where the item belongs on the body. It must NOT redefine the item type or override visible details.
- If a broad internal category conflicts with the reference image or item name, follow the reference image + item name.
- If the item name and image differ slightly, preserve the actual visible design from the image rather than redesigning it to fit the wording.
- Keep every supplied item separate, recognizable, and physically plausible.
- Do not merge, duplicate, replace, or invent items.
- Footwear and socks are always worn as one matching pair: one on the left foot and one on the right foot, mirrored versions of the same design. Never show a single shoe or a bare foot because the reference shows only one shoe.${
  garments.some((g) => g.shopPhoto)
    ? '\n- A "shop product photo" may also show a model, a background, text overlays, or a collage of color variants. Take only the named item from it; never copy the model\'s face, hair, body, pose, or any other item, text, or background from that photo.'
    : ''
}`
}

export function buildTryOnPrompt({
  angle,
  garmentCount,
  hasReferenceImage,
  garments,
  preservePose = true,
  hasOriginalPersonImage = false,
}: TryOnPromptInput): string {
  const garmentDetails = buildGarmentDetails(garments)
  const imageMap = buildImageMap(angle, garmentCount, hasReferenceImage, hasOriginalPersonImage)
  const backWithFront = angle === 'back' && hasReferenceImage

  const sourcePriority = `${imageMap}

SOURCE PRIORITY:
1. ${backWithFront
    ? `IMAGE 1 = PERSON, OUTFIT AND POSE SOURCE OF TRUTH.
   It is the generated front view: keep the same identity, hair, skin tone, body shape, height, proportions, and the same outfit and fit.${hasOriginalPersonImage ? ' The last image (original photo) only confirms identity.' : ''}`
    : `IMAGE 1 = PERSON SOURCE OF TRUTH.
   Use it for identity, face, hair, skin tone, body shape, height, and body proportions.`}
2. EACH GARMENT REFERENCE IMAGE = ITEM VISUAL SOURCE OF TRUTH.
   Use it for shape, silhouette, color, material, texture, pattern, logos, straps, closures, sole, seams, and visible construction.
3. EACH ITEM NAME = SEMANTIC HINT.
   Use it to understand what the pictured object is, especially when its shape is ambiguous.
4. PLACEMENT HINT = LOCATION ONLY.
   Use it only to determine where the item belongs anatomically. Never let it transform the item into another clothing/accessory type.
5. ${
    backWithFront
      ? 'If the front view conflicts with a garment reference about an item\'s appearance, the garment reference wins.'
      : hasReferenceImage
        ? 'The LAST image is a previously generated front view. Use it only for continuity of pose, outfit fit and lighting. If it conflicts with a garment reference, the garment reference wins for item appearance.'
        : 'There is no previously generated front-view image.'
  }`

  const layeringInstruction = `LAYERING & WEARING LOGIC:
- Infer the intended wearing method from each reference image + item name.
- Apply normal physical layering: inner garments underneath outer garments, bottoms on the lower body, footwear on the feet, and accessories in their natural anatomical position.
- Keep separate items as separate physical objects.
- Preserve visible closure/opening state when the reference clearly shows it.
- Do not force an outer garment open or closed unless the reference or physical plausibility requires it.
- Respect realistic occlusion: an outer layer may cover part of an inner layer naturally.`

  if (angle === 'back' && hasReferenceImage) {
    const rearPoseInstruction = preservePose
      ? `POSE CONSISTENCY:
- Use IMAGE 1 (the generated front view) as the pose-continuity reference.
- Preserve the same body configuration: stance, leg positions, hip angle, shoulder angle, head tilt, and arm positions.
- Rotate the viewpoint/person relationship by 180 degrees into a true rear view. Do NOT horizontally mirror the person.
- Preserve left/right anatomical sides correctly.
- If the hands or a held object are in front of the torso, they may become partially or fully occluded from the rear camera. Do not relocate them behind the head, neck, or back.`
      : `POSE:
- Generate a natural fashion pose seen directly from behind.
- Keep the same person's identity, body proportions, and outfit.`

    return `TASK:
Generate exactly one photorealistic BACK VIEW of the same person wearing the supplied items.

${sourcePriority}

BACK-VIEW REQUIREMENTS:
- Show a direct 180-degree rear view, facing away from the camera.
- Keep the same person: identity, hair, skin tone, body shape, height, and proportions.
- Keep exactly the same ${garmentCount} supplied item(s).
- Do not add, remove, merge, duplicate, substitute, recolor, or redesign any item.
- For rear details visible in an item reference, reproduce those details faithfully.
- If a rear detail is not visible in any reference, infer only physically necessary construction. Do not invent new logos, text, graphics, pockets, straps, or decorative elements.
- Preserve asymmetrical item placement on the correct anatomical side.
- Keep hair and accessories in physically natural positions; do not move them merely to expose clothing.
- Plain light-gray studio background, even studio lighting, realistic shadows, ${preservePose
    ? 'with the same camera distance, framing and crop as IMAGE 1 (show exactly the body parts IMAGE 1 shows).'
    : 'full body visible from head to feet.'}

${rearPoseInstruction}

${NON_APPAREL_OBJECT_RULE}

${layeringInstruction}

${garmentDetails}

QUALITY / FAILURE AVOIDANCE:
- No extra limbs, duplicated hands, duplicated items, floating accessories, or fused clothing layers.
- No leftover piece of any object from the person's photo: nothing hanging in the air, standing on the ground, or crossing the clothing that is not a supplied item or the person's kept clothing.
- No unintended text, logos, patterns, hats, bags, or accessories.
- Do not convert sandals into shoes, shoes into sandals, a thigh garter into a waist belt, or one accessory type into another merely because of a broad category hint.
- Keep anatomy, fit, occlusion, perspective, and item placement physically coherent.

Return exactly one image and no explanatory text.`
  }

  // Giữ dáng: giữ cả khung hình/góc máy của ảnh gốc. Bắt "toàn thân từ đầu tới chân" với ảnh chỉ chụp tới
  // đùi buộc model lùi máy và vẽ lại cả người, làm lệch tỉ lệ (đầu to, chân ngắn) và mất dáng.
  const poseInstruction = preservePose
    ? angle === 'front'
      ? `POSE & FRAMING (KEEP FROM IMAGE 1, ONLY THE CLOTHES AND BACKGROUND CHANGE):
- Keep the exact pose from IMAGE 1: stance, weight shift, torso and shoulder angle, head turn and tilt, gaze direction, leg positions, and the position and gesture of each arm, hand and finger. Do not straighten the person into a generic front-facing standing pose.
- Keep IMAGE 1's camera angle, camera distance, framing and crop: the person fills the same part of the frame and is cut off at the same place. Never zoom out or redraw the body to fit more of it in, except in the footwear case below.
- FOOTWEAR EXCEPTION: if the supplied items include footwear (shoes, boots, sandals, socks, including footwear shown in a full-outfit reference) and IMAGE 1 does not show the feet, zoom out only as much as needed to show the whole body down to the feet with a small margin, so the footwear is visible. Keep the same camera angle and the same upper-body pose; draw the hidden legs as a natural continuation of the visible thighs in the same stance.
- Keep the body's real proportions from IMAGE 1: head size relative to the body, shoulder width, torso length and leg length. When legs must be drawn, use natural adult proportions (about 7 to 7.5 head-heights tall, legs from hip to sole about half the body height). Do not enlarge the head or shorten the legs.`
      : `POSE & FRAMING:
- Preserve the same body configuration from IMAGE 1 while showing the person from behind.
- Rotate the viewpoint/person relationship by 180 degrees; do not horizontally mirror the person.
- Keep left/right anatomical sides correct.
- Keep IMAGE 1's camera distance and framing; do not add body parts IMAGE 1 does not show.`
    : `POSE:
- Use a natural, stylish fashion pose that showcases the outfit while preserving the person's identity and body proportions.`

  const rearSpecificInstruction =
    angle === 'back'
      ? `BACK-SPECIFIC RULES:
- If an item reference shows the back of an item, use it as the authority for rear colors, logos, patterns, seams, pockets, straps, and cut.
- If an unseen rear detail is necessary, infer conservatively and do not invent decorative details.`
      : ''

  const framing = preservePose
    ? '- Keep the same framing and crop as IMAGE 1 (see POSE & FRAMING); extend the view toward the feet only in the footwear case.'
    : '- Full body visible from head to feet.'

  return `TASK:
Virtual try-on. Using the person in IMAGE 1, generate exactly one photorealistic image of the SAME person wearing exactly the ${garmentCount} supplied item(s).

${poseInstruction}

VIEW:
- ${preservePose && angle === 'front' ? 'the same view and camera angle as IMAGE 1' : angleDescriptions[angle]}.

${sourcePriority}

IDENTITY & BODY:
- Preserve the person's face, hair, skin tone, body shape, height, and proportions.
- Do not beautify, reshape, slim, enlarge, age, or otherwise alter the person's identity or body.

ITEM FIDELITY:
- Reproduce each supplied item from its own reference image.
- Use the item name to understand its identity, not to redesign its visible appearance.
- Preserve the visible shape, silhouette, color, material, texture, pattern, logo, cut, length, straps, closures, sole, seams, and recognizable construction.
- Do not add, remove, merge, duplicate, substitute, recolor, or redesign any supplied item.
- Do not invent text, logos, prints, straps, pockets, or accessories that are absent from the references.
- A broad category/placement hint must never convert one item type into another.

${OUTFIT_REPLACEMENT_RULE}

${NON_APPAREL_OBJECT_RULE}

${layeringInstruction}

${garmentDetails}

${rearSpecificInstruction}

SCENE:
- Plain light-gray studio background. Do not keep the original background or any object from IMAGE 1's surroundings.
- Even studio lighting and realistic shadows.
${framing}
- Natural fit, realistic folds, correct occlusion, and coherent anatomy.

QUALITY / FAILURE AVOIDANCE:
- No extra limbs, duplicated hands, duplicated items, floating accessories, or fused clothing layers.
- No leftover piece of any object from the person's photo: nothing hanging in the air, standing on the ground, or crossing the clothing that is not a supplied item or the person's kept clothing.
- Keep every accessory attached to its natural anatomical location.
- Keep left/right anatomical placement consistent.
- Do not convert sandals into shoes, shoes into sandals, a thigh garter into a waist belt, or one accessory type into another because of a broad category hint.

Return exactly one image and no explanatory text.`
}

export { angleDescriptions }

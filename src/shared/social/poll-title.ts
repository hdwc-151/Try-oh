import { t } from '../../i18n'

/** Câu hỏi máy chủ tự điền khi người tạo để trống, và bản tiếng Anh của câu đó khi được chọn từ gợi ý trên app. */
const DEFAULT_TITLES: readonly string[] = ['Mình nên chọn bộ nào?', 'Which outfit should I pick?']

/** Câu hỏi mặc định hiện theo ngôn ngữ người xem; câu người dùng tự viết thì giữ nguyên. */
export const pollTitle = (title: string) => DEFAULT_TITLES.includes(title) ? t('Mình nên chọn bộ nào?') : title

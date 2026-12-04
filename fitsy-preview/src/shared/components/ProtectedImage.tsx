import { ImageOff } from 'lucide-react'
import { useState, type ImgHTMLAttributes } from 'react'
import { thumbnailProps } from '../../services/image-url'
import { imagePreviewText, uploadProxyUrl } from '../wardrobe/image-preview'
import { useWebLanguage } from '../wardrobe/use-web-language'

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet' | 'onError'> & {
  src: string
  alt: string
  thumbnail?: boolean
}

export function ProtectedImage(props: Props) {
  return <ImageAttempt key={props.src} {...props} />
}

function ImageAttempt({ src, thumbnail, alt, className, ...props }: Props) {
  const [proxy, setProxy] = useState<string>()
  const [failed, setFailed] = useState(false)
  const { language } = useWebLanguage()
  if (!src || failed) {
    return (
      <span role="status" className="grid size-full min-h-12 place-items-center bg-[#eeece6] p-2 text-center text-xs font-medium text-[#4a4946]">
        <span className="flex flex-col items-center gap-1.5">
          <ImageOff aria-hidden="true" size={18} />
          {imagePreviewText[language].unavailable}
        </span>
      </span>
    )
  }
  const source = proxy ? { src: proxy } : thumbnail ? thumbnailProps(src) : { src }
  return (
    <img
      key={source.src}
      {...props}
      {...source}
      alt={alt}
      className={className}
      onError={() => {
        const fallback = proxy ? undefined : uploadProxyUrl(src, window.location.href)
        if (fallback) setProxy(fallback)
        else setFailed(true)
      }}
    />
  )
}

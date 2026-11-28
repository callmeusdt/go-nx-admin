import React from 'react'
import { Globe } from 'lucide-react'
import { cn } from '../../lib/utils'

export interface LocaleFlagProps {
  locale: string
  /** Optional custom image URL (/, http(s)://, data:image/), 2-letter region code, or fallback symbol. */
  flag?: string
  className?: string
}

type FlagCode =
  | 'CN' | 'US' | 'TW' | 'HK' | 'GB'
  | 'ES' | 'VN' | 'PK' | 'JP' | 'KR'
  | 'TH' | 'ID' | 'MY' | 'FR' | 'DE'
  | 'RU' | 'BR' | 'PT' | 'TR' | 'SA'

const LOCALE_TO_FLAG: Record<string, FlagCode> = {
  'zh': 'CN',
  'zh-cn': 'CN',
  'zh-hans': 'CN',
  'zh-sg': 'CN',
  'zh-tw': 'TW',
  'zh-hant': 'TW',
  'zh-hk': 'HK',
  'en': 'US',
  'en-us': 'US',
  'en-gb': 'GB',
  'es': 'ES',
  'es-es': 'ES',
  'vi': 'VN',
  'vi-vn': 'VN',
  'ur': 'PK',
  'ur-pk': 'PK',
  'ja': 'JP',
  'ja-jp': 'JP',
  'ko': 'KR',
  'ko-kr': 'KR',
  'th': 'TH',
  'th-th': 'TH',
  'id': 'ID',
  'id-id': 'ID',
  'ms': 'MY',
  'ms-my': 'MY',
  'fr': 'FR',
  'fr-fr': 'FR',
  'de': 'DE',
  'de-de': 'DE',
  'ru': 'RU',
  'ru-ru': 'RU',
  'pt': 'PT',
  'pt-pt': 'PT',
  'pt-br': 'BR',
  'tr': 'TR',
  'tr-tr': 'TR',
  'ar': 'SA',
  'ar-sa': 'SA',
}

const VALID_CODES = new Set<FlagCode>([
  'CN', 'US', 'TW', 'HK', 'GB',
  'ES', 'VN', 'PK', 'JP', 'KR',
  'TH', 'ID', 'MY', 'FR', 'DE',
  'RU', 'BR', 'PT', 'TR', 'SA',
])

const IMAGE_URL_RE = /^(\/|https?:\/\/|data:image\/)/i

function resolveFlagCode(locale: string, flag?: string): FlagCode | null {
  const trimmedFlag = flag?.trim().toUpperCase()
  if (trimmedFlag && VALID_CODES.has(trimmedFlag as FlagCode)) {
    return trimmedFlag as FlagCode
  }
  const norm = locale.trim().toLowerCase().replace(/_/g, '-')
  if (LOCALE_TO_FLAG[norm]) return LOCALE_TO_FLAG[norm]
  const parts = norm.split('-')
  if (parts.length >= 2) {
    const region = parts[parts.length - 1].toUpperCase()
    if (VALID_CODES.has(region as FlagCode)) return region as FlagCode
  }
  return LOCALE_TO_FLAG[parts[0]] ?? null
}

function renderFlagPaths(code: FlagCode): React.ReactNode {
  switch (code) {
    case 'CN':
      return (
        <>
          <rect width="24" height="18" fill="#DE2910" />
          <polygon points="5,2.6 5.7,4.7 7.9,4.7 6.1,6 6.8,8.1 5,6.8 3.2,8.1 3.9,6 2.1,4.7 4.3,4.7" fill="#FFDE00" />
          <circle cx="9.6" cy="2.6" r="0.7" fill="#FFDE00" />
          <circle cx="11" cy="4.4" r="0.7" fill="#FFDE00" />
          <circle cx="11" cy="6.8" r="0.7" fill="#FFDE00" />
          <circle cx="9.6" cy="8.6" r="0.7" fill="#FFDE00" />
        </>
      )
    case 'US':
      return (
        <>
          <rect width="24" height="18" fill="#FFFFFF" />
          <rect y="0" width="24" height="1.5" fill="#B22234" />
          <rect y="3" width="24" height="1.5" fill="#B22234" />
          <rect y="6" width="24" height="1.5" fill="#B22234" />
          <rect y="9" width="24" height="1.5" fill="#B22234" />
          <rect y="12" width="24" height="1.5" fill="#B22234" />
          <rect y="15" width="24" height="1.5" fill="#B22234" />
          <rect y="16.8" width="24" height="1.2" fill="#B22234" />
          <rect width="10.5" height="9.6" fill="#3C3B6E" />
          <circle cx="2.2" cy="2.2" r="0.6" fill="#FFFFFF" />
          <circle cx="5.2" cy="2.2" r="0.6" fill="#FFFFFF" />
          <circle cx="8.2" cy="2.2" r="0.6" fill="#FFFFFF" />
          <circle cx="3.7" cy="4.8" r="0.6" fill="#FFFFFF" />
          <circle cx="6.7" cy="4.8" r="0.6" fill="#FFFFFF" />
          <circle cx="2.2" cy="7.4" r="0.6" fill="#FFFFFF" />
          <circle cx="5.2" cy="7.4" r="0.6" fill="#FFFFFF" />
          <circle cx="8.2" cy="7.4" r="0.6" fill="#FFFFFF" />
        </>
      )
    case 'TW':
      return (
        <>
          <rect width="24" height="18" fill="#FE0000" />
          <rect width="12" height="9" fill="#000095" />
          <circle cx="6" cy="4.5" r="2.2" fill="#FFFFFF" />
          <circle cx="6" cy="4.5" r="1.4" fill="#000095" />
          <circle cx="6" cy="4.5" r="1.1" fill="#FFFFFF" />
        </>
      )
    case 'HK':
      return (
        <>
          <rect width="24" height="18" fill="#DE2910" />
          <circle cx="12" cy="6.2" r="1.9" fill="#FFFFFF" />
          <circle cx="14.7" cy="8.1" r="1.9" fill="#FFFFFF" />
          <circle cx="13.7" cy="11.3" r="1.9" fill="#FFFFFF" />
          <circle cx="10.3" cy="11.3" r="1.9" fill="#FFFFFF" />
          <circle cx="9.3" cy="8.1" r="1.9" fill="#FFFFFF" />
          <circle cx="12" cy="9" r="1.2" fill="#DE2910" />
        </>
      )
    case 'GB':
      return (
        <>
          <rect width="24" height="18" fill="#012169" />
          <path d="M0,0 L24,18 M24,0 L0,18" stroke="#FFFFFF" strokeWidth="3.2" />
          <path d="M0,0 L24,18 M24,0 L0,18" stroke="#C8102E" strokeWidth="1.6" />
          <path d="M12,0 V18 M0,9 H24" stroke="#FFFFFF" strokeWidth="5" />
          <path d="M12,0 V18 M0,9 H24" stroke="#C8102E" strokeWidth="3" />
        </>
      )
    case 'ES':
      return (
        <>
          <rect width="24" height="4.5" fill="#AA151B" />
          <rect y="4.5" width="24" height="9" fill="#F1BF00" />
          <rect y="13.5" width="24" height="4.5" fill="#AA151B" />
          <rect x="5" y="6.8" width="2.8" height="4.2" rx="0.5" fill="#AA151B" />
        </>
      )
    case 'VN':
      return (
        <>
          <rect width="24" height="18" fill="#DA251D" />
          <polygon points="12,4 13.3,8 17.5,8 14.1,10.5 15.4,14.5 12,12 8.6,14.5 9.9,10.5 6.5,8 10.7,8" fill="#FFFF00" />
        </>
      )
    case 'PK':
      return (
        <>
          <rect width="6" height="18" fill="#FFFFFF" />
          <rect x="6" width="18" height="18" fill="#01411C" />
          <circle cx="15" cy="9" r="4.6" fill="#FFFFFF" />
          <circle cx="16.5" cy="8.2" r="4" fill="#01411C" />
          <polygon points="17.8,5.6 18.2,6.8 19.5,6.8 18.5,7.6 18.9,8.8 17.8,8.1 16.7,8.8 17.1,7.6 16.1,6.8 17.4,6.8" fill="#FFFFFF" />
        </>
      )
    case 'JP':
      return (
        <>
          <rect width="24" height="18" fill="#FFFFFF" />
          <circle cx="12" cy="9" r="4.8" fill="#BC002D" />
        </>
      )
    case 'KR':
      return (
        <>
          <rect width="24" height="18" fill="#FFFFFF" />
          <circle cx="12" cy="9" r="4.2" fill="#CD2E3A" />
          <path d="M7.8,9 A4.2,4.2 0 0,0 16.2,9 A2.1,2.1 0 0,1 12,9 A2.1,2.1 0 0,0 7.8,9 Z" fill="#0047A0" />
          <path d="M4,4 L6.5,6.5 M17.5,6.5 L20,4 M4,14 L6.5,11.5 M17.5,11.5 L20,14" stroke="#000000" strokeWidth="1.2" />
        </>
      )
    case 'TH':
      return (
        <>
          <rect y="0" width="24" height="3" fill="#A51931" />
          <rect y="3" width="24" height="3" fill="#FFFFFF" />
          <rect y="6" width="24" height="6" fill="#2D2A4A" />
          <rect y="12" width="24" height="3" fill="#FFFFFF" />
          <rect y="15" width="24" height="3" fill="#A51931" />
        </>
      )
    case 'ID':
      return (
        <>
          <rect y="0" width="24" height="9" fill="#CE1126" />
          <rect y="9" width="24" height="9" fill="#FFFFFF" />
        </>
      )
    case 'MY':
      return (
        <>
          <rect width="24" height="18" fill="#FFFFFF" />
          <rect y="0" width="24" height="1.8" fill="#CC0001" />
          <rect y="3.6" width="24" height="1.8" fill="#CC0001" />
          <rect y="7.2" width="24" height="1.8" fill="#CC0001" />
          <rect y="10.8" width="24" height="1.8" fill="#CC0001" />
          <rect y="14.4" width="24" height="1.8" fill="#CC0001" />
          <rect width="12" height="9.6" fill="#010066" />
          <circle cx="5.4" cy="4.8" r="2.8" fill="#FFCC00" />
          <circle cx="6.4" cy="4.8" r="2.3" fill="#010066" />
          <circle cx="8.6" cy="4.8" r="1.1" fill="#FFCC00" />
        </>
      )
    case 'FR':
      return (
        <>
          <rect x="0" width="8" height="18" fill="#0055A4" />
          <rect x="8" width="8" height="18" fill="#FFFFFF" />
          <rect x="16" width="8" height="18" fill="#EF4135" />
        </>
      )
    case 'DE':
      return (
        <>
          <rect y="0" width="24" height="6" fill="#000000" />
          <rect y="6" width="24" height="6" fill="#DD0000" />
          <rect y="12" width="24" height="6" fill="#FFCE00" />
        </>
      )
    case 'RU':
      return (
        <>
          <rect y="0" width="24" height="6" fill="#FFFFFF" />
          <rect y="6" width="24" height="6" fill="#0039A6" />
          <rect y="12" width="24" height="6" fill="#D52B1E" />
        </>
      )
    case 'BR':
      return (
        <>
          <rect width="24" height="18" fill="#009C3B" />
          <polygon points="12,2.2 21.6,9 12,15.8 2.4,9" fill="#FFDF00" />
          <circle cx="12" cy="9" r="3.4" fill="#002776" />
          <path d="M8.8,8.5 Q12,7.2 15.2,9.5" stroke="#FFFFFF" strokeWidth="0.9" fill="none" />
        </>
      )
    case 'PT':
      return (
        <>
          <rect x="0" width="9.5" height="18" fill="#006600" />
          <rect x="9.5" width="14.5" height="18" fill="#FF0000" />
          <circle cx="9.5" cy="9" r="3.2" fill="#FFCC00" />
          <rect x="8.1" y="7.5" width="2.8" height="3" rx="0.6" fill="#FFFFFF" stroke="#DA291C" strokeWidth="0.8" />
        </>
      )
    case 'TR':
      return (
        <>
          <rect width="24" height="18" fill="#E30A17" />
          <circle cx="9.6" cy="9" r="4.2" fill="#FFFFFF" />
          <circle cx="10.8" cy="9" r="3.4" fill="#E30A17" />
          <polygon points="15,6.8 15.6,8.4 17.3,8.4 15.9,9.4 16.5,11 15,10 13.5,11 14.1,9.4 12.7,8.4 14.4,8.4" fill="#FFFFFF" />
        </>
      )
    case 'SA':
      return (
        <>
          <rect width="24" height="18" fill="#006C35" />
          <rect x="5" y="6.2" width="14" height="2.2" rx="1" fill="#FFFFFF" />
          <rect x="6" y="11" width="12" height="1.3" rx="0.6" fill="#FFFFFF" />
        </>
      )
  }
}

/**
 * Renders a crisp cross-platform SVG flag for a locale (avoiding Windows emoji
 * fallback to 2-letter codes), with support for custom image URLs and a Globe fallback.
 */
export const LocaleFlag: React.FC<LocaleFlagProps> = ({ locale, flag, className }) => {
  const trimmedFlag = flag?.trim()
  if (trimmedFlag && IMAGE_URL_RE.test(trimmedFlag)) {
    return (
      <img
        src={trimmedFlag}
        alt=""
        aria-hidden="true"
        data-flag-src={trimmedFlag}
        className={cn('h-[15px] w-5 shrink-0 rounded-[2px] object-cover ring-1 ring-black/10', className)}
      />
    )
  }

  const code = resolveFlagCode(locale, trimmedFlag)
  if (code) {
    return (
      <svg
        viewBox="0 0 24 18"
        aria-hidden="true"
        data-flag={code}
        className={cn('h-[15px] w-5 shrink-0 rounded-[2px] ring-1 ring-black/10', className)}
      >
        {renderFlagPaths(code)}
      </svg>
    )
  }

  if (trimmedFlag) {
    return (
      <span
        aria-hidden="true"
        className={cn('inline-flex h-[15px] w-5 shrink-0 items-center justify-center text-sm leading-none', className)}
      >
        {trimmedFlag}
      </span>
    )
  }

  return <Globe aria-hidden="true" data-flag="fallback" className={cn('h-4 w-4 shrink-0 text-gray-500', className)} />
}

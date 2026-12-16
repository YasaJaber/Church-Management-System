'use client'

import { MoonIcon, SunIcon } from '@heroicons/react/24/outline'
import { useTheme } from '@/context/ThemeContext'

const looks = {
  // On the navy page header.
  header: 'bg-white/10 text-white hover:bg-white/20 focus-visible:ring-gold-400',
  page: 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 focus-visible:ring-primary-400',
}

export default function ThemeToggle({ look = 'header' }: { look?: keyof typeof looks }) {
  const { theme, toggleTheme, mounted } = useTheme()
  const label = theme === 'light' ? 'تفعيل الوضع الليلي' : 'تفعيل الوضع النهاري'
  const IconComponent = theme === 'light' ? MoonIcon : SunIcon

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={label}
      aria-label={label}
      className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl transition-colors focus:outline-none focus-visible:ring-2 ${looks[look]}`}
    >
      {/* The saved theme is known only in the browser, so the icon waits for it. */}
      {mounted && <IconComponent className="h-5 w-5" aria-hidden="true" />}
    </button>
  )
}

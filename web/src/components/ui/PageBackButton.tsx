'use client'

import { useRouter } from 'next/navigation'
import { ArrowRightIcon } from '@heroicons/react/24/outline'

interface PageBackButtonProps {
  href?: string
  label?: string
}

/** The back arrow at the start of the page header. */
export default function PageBackButton({ href = '/dashboard', label = 'العودة للوحة التحكم' }: PageBackButtonProps) {
  const router = useRouter()

  return (
    <button
      type="button"
      onClick={() => router.push(href)}
      title={label}
      aria-label={label}
      className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl text-white transition-colors hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-400"
    >
      <ArrowRightIcon className="h-5 w-5" aria-hidden="true" />
    </button>
  )
}

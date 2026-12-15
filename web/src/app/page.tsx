'use client'

import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { PageLoader } from '@/components/ui/Loader'

export default function HomePage() {
  const { isAuthenticated, isLoading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!isLoading) {
      if (isAuthenticated) {
        router.push('/dashboard')
      } else {
        router.push('/login')
      }
    }
  }, [isAuthenticated, isLoading, router])

  // This page only redirects, so the loader stays up until the next page is ready.
  return <PageLoader message="جاري تحميل النظام..." />
}

'use client'

import React, { useEffect } from 'react'

// Force dynamic rendering to avoid SSR issues with html2pdf.js
export const dynamic = 'force-dynamic'
import { useAuth } from '@/context/AuthContextSimple'
import { ExportAttendanceTeacher } from '@/components/ExportAttendanceTeacher'
import { ExportAttendanceAdmin } from '@/components/ExportAttendanceAdmin'
import { useRouter } from 'next/navigation'
import { PageLoader } from '@/components/ui/Loader'
import { DocumentArrowDownIcon } from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'

export default function ExportAttendancePage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login')
    }
  }, [isAuthenticated, isLoading, router])

  if (isLoading) {
    return <PageLoader message="جاري التحميل..." />
  }

  if (!user) {
    return null
  }

  return (
    <div className="min-h-screen bg-gray-50" dir="rtl">
      {/* Header */}
      <PageHeader
        title="تصدير سجلات الغياب"
        subtitle="قم بتصدير سجلات الغياب إلى ملف PDF منسق"
        icon={DocumentArrowDownIcon}
        className={user.role !== 'service_minister' && user.role !== 'admin' && user.role !== 'serviceLeader' ? user.assignedClass?.name : undefined}
      />

      {/* Main Content */}
      <main className="max-w-2xl mx-auto px-4 py-8">
        
        
        {/* عرض المكون المناسب حسب الصلاحية */}
        {user.role === 'service_minister' || user.role === 'admin' || user.role === 'serviceLeader' ? (
          <ExportAttendanceAdmin />
        ) : (
          <ExportAttendanceTeacher />
        )}
      </main>
    </div>
  )
}

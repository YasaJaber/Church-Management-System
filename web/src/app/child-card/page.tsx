'use client'

export const dynamic = 'force-dynamic'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { toast } from 'react-hot-toast'
import { IdentificationIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import ChildAvatar from '@/components/ChildAvatar'
import ChildPagination from '@/components/ui/ChildPagination'
import { PageLoader, SectionLoader } from '@/components/ui/Loader'
import PageBackButton from '@/components/ui/PageBackButton'
import { useAuth } from '@/context/AuthContextSimple'
import { useChildPages } from '@/hooks/useChildPages'
import ChildDetails from './ChildDetails'

const roles = ['admin', 'serviceLeader', 'classTeacher', 'servant']

// The list of children, or one child's card when the address names a child (/child-card?child=ID).
function ChildCardSection() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()
  const childId = useSearchParams().get('child')
  const [searchTerm, setSearchTerm] = useState('')
  const allowed = !!user && roles.includes(user.role)
  const { children, groups, loading, error, refresh, pagination } = useChildPages(searchTerm, '', allowed, !childId)

  useEffect(() => {
    if (isLoading) return
    if (!isAuthenticated) {
      router.push(childId ? `/login?child=${encodeURIComponent(childId)}` : '/login')
    } else if (!allowed) {
      toast.error('ليس لديك صلاحية للوصول لهذه الصفحة')
      router.push('/dashboard')
    }
  }, [isAuthenticated, isLoading, allowed, childId, router])

  if (isLoading) return <PageLoader message="جاري تحميل البيانات..." />
  if (!isAuthenticated || !user || !allowed) return null

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center min-w-0 flex-1">
              {childId
                ? <PageBackButton href="/child-card" label="العودة لقائمة الأطفال" className="ml-4" />
                : <PageBackButton className="ml-4" />}
              <h1 className="text-lg sm:text-xl font-semibold text-gray-900 truncate">
                بطاقة الطفل
                {user.assignedClass && (
                  <span className="text-blue-600 font-medium text-base"> - {user.assignedClass.name}</span>
                )}
              </h1>
            </div>
            {!childId && (
              <div className="flex items-center">
                <IdentificationIcon className="w-5 h-5 sm:w-6 sm:h-6 text-blue-600 ml-1 sm:ml-2" />
                <span className="text-sm text-gray-600 whitespace-nowrap">
                  {loading ? '…' : groups.reduce((n, group) => n + group.count, 0)} طفل
                </span>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* The bottom padding keeps the floating theme button off the last section on mobile. */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-24 sm:pb-8">
        {childId ? <ChildDetails key={childId} childId={childId} userId={user._id} /> : (
          <>
            {/* Search */}
            <div className="bg-white p-6 rounded-lg shadow mb-6">
              <div className="relative">
                <MagnifyingGlassIcon className="w-5 h-5 absolute right-3 top-3 text-gray-400" />
                <input
                  type="text"
                  placeholder="البحث عن طفل..."
                  aria-label="البحث عن طفل"
                  maxLength={100}
                  value={searchTerm}
                  onChange={event => setSearchTerm(event.target.value)}
                  className="w-full pl-3 pr-10 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Children */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {error ? (
                <p role="alert" className="col-span-full text-center text-red-600">
                  تعذر تحميل الأطفال. <button type="button" className="underline" onClick={() => refresh()}>إعادة المحاولة</button>
                </p>
              ) : loading ? (
                <SectionLoader message="جاري تحميل الأطفال..." className="col-span-full" />
              ) : children.length === 0 ? (
                <p className="col-span-full text-center py-12 text-gray-500 text-lg">لا يوجد أطفال</p>
              ) : children.map(child => (
                <div key={child._id} className="bg-white rounded-lg shadow hover:shadow-md transition-shadow p-4 flex items-center gap-3">
                  <ChildAvatar name={child.name} image={child.image} />
                  <div className="flex-1 min-w-0">
                    <h3 className="font-medium text-gray-900 truncate">{child.name}</h3>
                    <p className="text-sm text-gray-500 truncate">{child.className}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => router.push(`/child-card?child=${child._id}`)}
                    className="flex items-center px-3 py-1 bg-blue-100 text-blue-700 rounded-md hover:bg-blue-200 transition-colors text-sm flex-shrink-0"
                    aria-label={`عرض بطاقة ${child.name}`}
                  >
                    <IdentificationIcon className="w-4 h-4 ml-1" />
                    البطاقة
                  </button>
                </div>
              ))}
            </div>
            {!loading && !error && <ChildPagination {...pagination} />}
          </>
        )}
      </main>
    </div>
  )
}

export default function ChildCardPage() {
  return (
    <Suspense fallback={<PageLoader message="جاري تحميل البيانات..." />}>
      <ChildCardSection />
    </Suspense>
  )
}

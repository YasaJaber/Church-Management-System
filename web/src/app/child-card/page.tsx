'use client'

export const dynamic = 'force-dynamic'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { toast } from 'react-hot-toast'
import ChildAvatar from '@/components/ChildAvatar'
import ChildPagination from '@/components/ui/ChildPagination'
import { PageLoader, SectionLoader } from '@/components/ui/Loader'
import { useAuth } from '@/context/AuthContextSimple'
import { useChildPages } from '@/hooks/useChildPages'
import ChildDetails from './ChildDetails'
import { IdentificationIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'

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
      <PageHeader
        title="بطاقة الطفل"
        icon={IdentificationIcon}
        className={user.assignedClass?.name}
        back={childId ? { href: '/child-card', label: 'العودة لقائمة الأطفال' } : undefined}
        meta={childId ? undefined : `${loading ? '…' : groups.reduce((n, group) => n + group.count, 0)} طفل`}
      />

      <main className="page-main">
        {childId ? <ChildDetails key={childId} childId={childId} userId={user._id} /> : (
          <>
            {/* Search */}
            <Card className="mb-6">
              <div className="relative">
                <MagnifyingGlassIcon className="w-5 h-5 absolute right-3 top-3 text-gray-400" />
                <input
                  type="text"
                  placeholder="البحث عن طفل..."
                  aria-label="البحث عن طفل"
                  maxLength={100}
                  value={searchTerm}
                  onChange={event => setSearchTerm(event.target.value)}
                  className="input-field pr-10"
                />
              </div>
            </Card>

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
                <Card padding="sm" className="flex items-center gap-3 transition-shadow hover:shadow-card-hover" key={child._id}>
                  <ChildAvatar name={child.name} image={child.image} />
                  <div className="flex-1 min-w-0">
                    <h3 className="font-medium text-gray-900 truncate">{child.name}</h3>
                    <p className="text-sm text-gray-500 truncate">{child.className}</p>
                  </div>
                  <Button
                    variant="soft"
                    size="sm"
                    className="flex-shrink-0"
                    type="button"
                    onClick={() => router.push(`/child-card?child=${child._id}`)}
                    aria-label={`عرض بطاقة ${child.name}`}
                  >
                    <IdentificationIcon className="w-4 h-4" />
                    البطاقة
                  </Button>
                </Card>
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

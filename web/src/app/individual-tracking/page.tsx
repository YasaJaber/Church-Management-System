'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect } from 'react'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { toast } from 'react-hot-toast'
import { PageLoader, SectionLoader } from '@/components/ui/Loader'
import ChildAvatar from '@/components/ChildAvatar'
import { useChildPages } from '@/hooks/useChildPages'
import ChildPagination from '@/components/ui/ChildPagination'
import ChildStatsModal from '@/components/ChildStatsModal'
import {
  ArrowPathIcon,
  ChartBarIcon,
  DocumentTextIcon,
  MagnifyingGlassIcon,
  PhoneIcon,
} from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Card, { IconText } from '@/components/ui/Card'

interface Child {
  _id: string
  name: string
  classId: string
  className?: string
  phone?: string
  notes?: string
  // Image fields
  image?: string | null
  thumbnail?: string | null
  optimizedImage?: string | null
}

export default function IndividualTrackingPage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()
  
  const [searchTerm, setSearchTerm] = useState('')
  const allowed = user?.role === 'serviceLeader' || user?.role === 'classTeacher'
  const { children: filteredChildren, groups, loading, error, refresh, pagination } = useChildPages(searchTerm, '', allowed)
  const [selectedChild, setSelectedChild] = useState<Child | null>(null)

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login')
      return
    }
    
    // التحقق من الصلاحيات - فقط أمين الخدمة ومدرس الفصل
    if (isAuthenticated && user) {
      if (!allowed) {
        toast.error('ليس لديك صلاحية للوصول لهذه الصفحة')
        router.push('/dashboard')
      }
    }
  }, [isAuthenticated, isLoading, user, router, allowed])

  if (isLoading) {
    return <PageLoader message="جاري تحميل البيانات..." />
  }

  if (!isAuthenticated) {
    return null
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <PageHeader
        title="المتابعة الفردية للأطفال"
        icon={ChartBarIcon}
        className={user?.assignedClass?.name}
        meta={`${loading ? '…' : groups.reduce((n, group) => n + group.count, 0)} طفل`}
      />

      {/* Main Content */}
      <main className="page-main">
        {/* Search */}
        <Card className="mb-6">
          <div className="flex items-center">
            <div className="relative flex-1">
              <MagnifyingGlassIcon className="w-5 h-5 absolute right-3 top-3 text-gray-400" />
              <input
                type="text"
                placeholder="البحث عن طفل..."
                maxLength={100}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="input-field pr-10"
              />
            </div>
          </div>
        </Card>

        {/* Children Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {error ? <p role="alert">تعذر تحميل الأطفال. <Button variant="secondary" size="sm" className="mr-2" icon={ArrowPathIcon} onClick={() => refresh()}>إعادة المحاولة</Button></p>
            : loading ? <SectionLoader message="جاري تحميل الأطفال..." className="col-span-full" /> : filteredChildren.length === 0 ? (
            <div className="col-span-full text-center py-12">
              <p className="text-gray-500 text-lg">لا توجد أطفال متاحين</p>
            </div>
          ) : (
            filteredChildren.map((child) => (
              <div key={child._id} className="card card-link">
                <div className="p-4">
                  <div className="flex items-center gap-3 mb-3">
                    {/* Child Image */}
                    <ChildAvatar name={child.name} image={child.image} />
                    <div className="flex-1 min-w-0">
                      <h3 className="font-medium text-gray-900 truncate">{child.name}</h3>
                    </div>
                    <Button
                      variant="soft"
                      size="sm"
                      className="flex-shrink-0"
                      onClick={() => setSelectedChild(child)}
                      title="عرض الإحصائيات"
                    >
                      <ChartBarIcon className="w-4 h-4" />
                      إحصائيات
                    </Button>
                  </div>
                  
                  {child.phone && (
                    <p className="text-sm text-gray-600 mb-2"><IconText icon={PhoneIcon}>{child.phone}</IconText></p>
                  )}
                  
                  {child.notes && (
                    <p className="text-sm text-gray-500 truncate"><IconText icon={DocumentTextIcon}>{child.notes}</IconText></p>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
        {!loading && !error && <ChildPagination {...pagination} />}
      </main>

      {selectedChild && <ChildStatsModal child={selectedChild} onClose={() => setSelectedChild(null)} />}
    </div>
  )
}

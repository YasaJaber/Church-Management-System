'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect } from 'react'
import { pastoralCareAPI } from '@/services/api'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { toast } from 'react-hot-toast'
import { PageLoader } from '@/components/ui/Loader'
import ChildAvatar from '@/components/ChildAvatar'
import {
  ArrowPathIcon,
  CalendarDaysIcon,
  CheckCircleIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  MagnifyingGlassIcon,
  PhoneIcon,
  UserGroupIcon,
} from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Card, { StatCard } from '@/components/ui/Card'

interface AbsentChild {
  _id: string
  name: string
  phone: string | null
  parentName: string
  className: string
  class: {
    _id: string
    name: string
    stage: string
    grade: string
  } | null
  pastoralCareId: string | null
  hasBeenCalled: boolean
  calledBy: string | null
  calledAt: string | null
  lastAbsentDate: string
  notes: string
  addedDate: string | null
  // Image fields
  image?: string | null
  thumbnail?: string | null
  optimizedImage?: string | null
}

interface ApiResponse {
  success: boolean
  data: AbsentChild[]
  date: string
  totalAbsent: number
  totalChildren: number
  message: string
}

export default function PastoralCarePage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()
  
  const [absentChildren, setAbsentChildren] = useState<AbsentChild[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [classFilter, setClassFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all') // all, called, notCalled
  const [lastAbsentDate, setLastAbsentDate] = useState('')
  const [totalStats, setTotalStats] = useState({ totalAbsent: 0, totalChildren: 0 })
  const [uniqueClasses, setUniqueClasses] = useState<string[]>([])

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login')
      return
    }
    
    // التحقق من الصلاحيات - فقط أمين الخدمة ومدرس الفصل والإداري
    if (isAuthenticated && user) {
      if (user.role === 'serviceLeader' || user.role === 'classTeacher' || user.role === 'admin') {
        loadAbsentChildren()
      } else {
        toast.error('ليس لديك صلاحية للوصول لهذه الصفحة')
        router.push('/dashboard')
      }
    }
  }, [isAuthenticated, isLoading, user, router])

  const loadAbsentChildren = async () => {
    setLoading(true)
    try {
      const response: ApiResponse = await pastoralCareAPI.getAbsentChildren()
      
      if (response.success) {
        setAbsentChildren(response.data || [])
        setLastAbsentDate(response.date || '')
        setTotalStats({
          totalAbsent: response.totalAbsent || 0,
          totalChildren: response.totalChildren || 0
        })
        
        // استخراج الفصول الفريدة للفلتر
        const classes = response.data
          ?.map(child => child.className)
          .filter((className, index, array) => array.indexOf(className) === index)
          .sort() || []
        setUniqueClasses(classes)
      } else {
        toast.error(response.message || 'فشل في تحميل قائمة الافتقاد')
      }
    } catch (error) {
      console.error('Error loading absent children:', error)
      toast.error('حدث خطأ في تحميل البيانات')
    } finally {
      setLoading(false)
    }
  }

  const handlePhoneCall = async (child: AbsentChild) => {
    if (!child.phone) {
      toast.error('لا يوجد رقم هاتف مسجل لهذا الطفل')
      return
    }

    // فتح رابط الاتصال
    const phoneNumber = child.phone.replace(/\s+/g, '').replace(/[^0-9+]/g, '')
    window.open(`tel:${phoneNumber}`, '_self')
    
    // تسجيل أنه تم الاتصال
    try {
      const response = await pastoralCareAPI.markChildCalled(child._id, `تم الاتصال بـ ${child.parentName}`)
      if (response.success) {
        toast.success(`تم تسجيل الاتصال بـ ${child.name}`)
        loadAbsentChildren() // إعادة تحميل القائمة
      }
    } catch (error) {
      console.error('Error marking child as called:', error)
      // لا نعرض خطأ هنا لأن الاتصال تم بالفعل
    }
  }

  const handleRemoveFromList = async (child: AbsentChild) => {
    if (!confirm(`هل أنت متأكد من إزالة ${child.name} من قائمة الافتقاد؟`)) {
      return
    }

    try {
      const response = await pastoralCareAPI.removeChildFromCare(
        child._id, 
        'تم الانتهاء من افتقاد الطفل'
      )
      
      if (response.success) {
        toast.success(`تم إزالة ${child.name} من قائمة الافتقاد`)
        loadAbsentChildren() // إعادة تحميل القائمة
      } else {
        toast.error('فشل في إزالة الطفل من القائمة')
      }
    } catch (error) {
      console.error('Error removing child from list:', error)
      toast.error('حدث خطأ في إزالة الطفل من القائمة')
    }
  }

  // فلترة الأطفال حسب البحث والفلاتر
  const filteredChildren = absentChildren.filter(child => {
    const matchesSearch = child.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         child.parentName.toLowerCase().includes(searchTerm.toLowerCase())
    
    const matchesClass = classFilter === 'all' || child.className === classFilter
    
    const matchesStatus = statusFilter === 'all' || 
                         (statusFilter === 'called' && child.hasBeenCalled) ||
                         (statusFilter === 'notCalled' && !child.hasBeenCalled)
    
    return matchesSearch && matchesClass && matchesStatus
  })

  // إحصائيات سريعة
  const getQuickStats = () => {
    const total = filteredChildren.length
    const called = filteredChildren.filter(child => child.hasBeenCalled).length
    const notCalled = total - called
    
    return { total, called, notCalled }
  }

  const quickStats = getQuickStats()

  if (isLoading || loading) {
    return <PageLoader message="جاري تحميل قائمة الافتقاد..." />
  }

  if (!isAuthenticated) {
    return null
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <PageHeader
        title="الافتقاد"
        icon={PhoneIcon}
        className={user?.assignedClass?.name}
        meta={`${quickStats.total} طفل يحتاج افتقاد`}
        actions={
          <Button variant="onDark" size="sm" icon={ArrowPathIcon} onClick={loadAbsentChildren} title="تحديث القائمة" aria-label="تحديث القائمة">
            <span className="hidden sm:inline">تحديث</span>
          </Button>
        }
      />

      {/* Main Content */}
      <main className="page-main">
        {/* Last Absent Date Info */}
        {lastAbsentDate && (
          <div className="mb-6 bg-primary-50 border border-primary-200 rounded-xl p-4">
            <div className="flex items-center">
              <CalendarDaysIcon className="w-5 h-5 text-primary-600 ml-2" />
              <p className="text-primary-800 font-medium">
                آخر موعد حضور: {new Date(lastAbsentDate).toLocaleDateString('ar-EG', {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric'
                })}
              </p>
            </div>
          </div>
        )}

        {/* Stats Cards */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 mb-6">
          <StatCard icon={ExclamationTriangleIcon} tone="danger" label="إجمالي الغياب" value={totalStats.totalAbsent} />

          <StatCard icon={UserGroupIcon} tone="warning" label="يحتاج افتقاد" value={quickStats.total} />

          <StatCard icon={CheckCircleIcon} tone="success" label="تم الاتصال" value={quickStats.called} />

          <StatCard icon={PhoneIcon} tone="warning" label="لم يتم الاتصال" value={quickStats.notCalled} />
        </div>

        {/* Filters */}
        <Card padding="sm" className="mb-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="relative">
              <MagnifyingGlassIcon className="w-5 h-5 absolute right-3 top-3 text-gray-400" />
              <input
                type="text"
                placeholder="البحث عن طفل أو ولي أمر..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="input-field pr-10"
              />
            </div>

            <div>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="input-field"
                aria-label="فلتر حسب الفصل"
              >
                <option value="all">جميع الفصول</option>
                {uniqueClasses.map(className => (
                  <option key={className} value={className}>{className}</option>
                ))}
              </select>
            </div>

            <div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="input-field"
                aria-label="فلتر حسب حالة الاتصال"
              >
                <option value="all">جميع الحالات</option>
                <option value="notCalled">لم يتم الاتصال</option>
                <option value="called">تم الاتصال</option>
              </select>
            </div>
          </div>
        </Card>

        {/* Children List */}
        <Card padding="none" className="overflow-hidden">
          {filteredChildren.length === 0 ? (
            <div className="text-center py-12">
              <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <UserGroupIcon className="w-8 h-8 text-gray-400" />
              </div>
              <p className="text-gray-500 font-medium">لا توجد أطفال تحتاج للافتقاد</p>
              <p className="text-gray-400 text-sm mt-1">
                {statusFilter === 'all' ? 'جميع الأطفال الغائبين تم افتقادهم' : 
                 statusFilter === 'called' ? 'لا توجد أطفال تم الاتصال بهم' :
                 'لا توجد أطفال لم يتم الاتصال بهم'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-200">
              {filteredChildren.map((child) => (
                <div key={child._id} className="p-4 hover:bg-gray-50 transition-colors">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <div className="flex min-w-0 flex-1 items-center gap-4">
                      {/* Child Image */}
                      <ChildAvatar name={child.name} image={child.image} size="lg" placeholder="bg-gradient-to-br from-amber-100 to-amber-200 text-amber-500" />

                      {/* Child Info */}
                      <div className="flex-1">
                        <div className="flex items-center mb-2">
                          <h3 className="text-lg font-medium text-gray-900 ml-3">
                            {child.name}
                          </h3>
                          {child.hasBeenCalled && (
                            <span className="inline-flex items-center px-2 py-1 bg-green-100 text-green-800 text-xs font-medium rounded-full">
                              <CheckCircleIcon className="w-3 h-3 ml-1" />
                              تم الاتصال
                            </span>
                          )}
                        </div>
                      
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-sm text-gray-600">
                        <div className="flex items-center">
                          <UserGroupIcon className="w-4 h-4 ml-1" />
                          <span>ولي الأمر: {child.parentName}</span>
                        </div>
                        <div className="flex items-center">
                          <span className="w-2 h-2 bg-primary-500 rounded-full ml-2"></span>
                          <span>الفصل: {child.className}</span>
                        </div>
                        {child.phone && (
                          <div className="flex items-center">
                            <PhoneIcon className="w-4 h-4 ml-1" />
                            <span dir="ltr">{child.phone}</span>
                          </div>
                        )}
                      </div>

                      {child.hasBeenCalled && child.calledAt && (
                        <div className="mt-2 text-xs text-gray-500">
                          <ClockIcon className="w-3 h-3 inline ml-1" />
                          تم الاتصال في: {new Date(child.calledAt).toLocaleDateString('ar-EG', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </div>
                      )}

                      {child.notes && (
                        <div className="mt-2 text-sm text-gray-600">
                          <span className="font-medium">ملاحظات: </span>
                          {child.notes}
                        </div>
                      )}
                    </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {/* زر الاتصال */}
                      <Button
                        variant="softSuccess"
                        size="sm"
                        className="flex-1 sm:flex-none"
                        icon={PhoneIcon}
                        onClick={() => handlePhoneCall(child)}
                        disabled={!child.phone}
                        title={child.phone ? `اتصال بـ ${child.phone}` : 'لا يوجد رقم هاتف'}
                      >
                        اتصال
                      </Button>

                      {/* زر الإزالة من القائمة */}
                      <Button variant="soft" size="sm" className="flex-1 sm:flex-none" icon={CheckCircleIcon} onClick={() => handleRemoveFromList(child)} title="تم الانتهاء من الافتقاد">
                        تم
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Summary at bottom */}
        {filteredChildren.length > 0 && (
          <div className="mt-6 bg-gray-50 border rounded-xl p-4">
            <div className="flex items-center justify-between text-sm text-gray-600">
              <span>
                عرض {filteredChildren.length} من {absentChildren.length} طفل
              </span>
              <span>
                تم الاتصال: {quickStats.called} | لم يتم الاتصال: {quickStats.notCalled}
              </span>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

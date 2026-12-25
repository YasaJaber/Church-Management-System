'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect, useCallback } from 'react'
import { EnhancedStorage } from '@/utils/storage'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { api, classesAPI, API_BASE_URL } from '@/services/api'
import ChildAvatar from '@/components/ChildAvatar'
import { ButtonLoader, PageLoader } from '@/components/ui/Loader'
import {
  ChartBarIcon,
  GiftIcon,
  StarIcon,
  TrophyIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Card, { IconTile, StatCard, RankBadge } from '@/components/ui/Card'

interface ConsecutiveChild {
  name: string
  consecutiveWeeks: number
  childId: string
  image?: string | null
  thumbnail?: string | null
  optimizedImage?: string | null
}

interface ClassData {
  className: string
  classId: string
  children: ConsecutiveChild[]
}

interface CycleFriday {
  date: string
  present: number
  absent: number
  recorded: number
  total: number
  elapsed: boolean
  pending: boolean
}

interface ClassCycle {
  classId: string
  className: string
  totalChildren: number
  weeksPerCycle: number
  resetDate: string | null
  firstFriday: string | null
  lastFriday: string
  today: string
  fridays: CycleFriday[]
  done: number
  remaining: number
  complete: boolean
  completionDate: string
  previous: {
    resetDate: string
    firstFriday: string | null
    lastFriday: string | null
    fridaysRecorded: number
    childrenComplete: number
    totalChildren: number
  } | null
}

const formatCycleDate = (date: string) =>
  new Date(date + 'T00:00:00').toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' })

interface ClassOption {
  _id: string
  name: string
  stage: string
  grade: string
}

interface WeeklyAttendance {
  date: string
  totalChildren: number
  presentCount: number
  attendanceRate: number
}

const getPreviousFridayDate = () => {
  const current = new Date()
  current.setDate(current.getDate() - 1)

  while (current.getDay() !== 5) {
    current.setDate(current.getDate() - 1)
  }

  return current.toISOString().split('T')[0]
}

export default function ConsecutiveAttendancePage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()
  
  const [classesData, setClassesData] = useState<ClassData[]>([])
  const [cycles, setCycles] = useState<ClassCycle[]>([])
  const [classes, setClasses] = useState<ClassOption[]>([])
  const [selectedClass, setSelectedClass] = useState('')
  const [weeklyData, setWeeklyData] = useState<WeeklyAttendance[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deliveryLoading, setDeliveryLoading] = useState<string | null>(null)
  const [resetDate, setResetDate] = useState(getPreviousFridayDate)

  const fetchClasses = useCallback(async () => {
    try {
      const response = await classesAPI.getAll()
      if (response.success && response.data) {
        setClasses(response.data)
      }
    } catch (error) {
      console.error('Error fetching classes:', error)
    }
  }, [])

  const fetchWeeklyData = useCallback(async (classId?: string) => {
    const response = await api.get('/statistics/summary', { params: { classId, weekly: true } })
    const weeks: { date: string; total: number; present: number; rate: number }[] = response.data.data.weeklyStats
    setWeeklyData(weeks.map(week => ({
      date: week.date, totalChildren: week.total, presentCount: week.present, attendanceRate: week.rate,
    })))
  }, [])

  const fetchConsecutiveAttendance = useCallback(async (classId?: string) => {
    try {
      setLoading(true)
      setError('')
      
      // Try multiple token sources
      const token = EnhancedStorage.getAuthToken()
      
      if (!token) {
        setError('يرجى تسجيل الدخول أولاً')
        return
      }
      
      const url = `${API_BASE_URL}/statistics/consecutive-attendance-by-classes${classId ? `?classId=${classId}` : ''}`
      console.log('📊 Fetching from:', url)
      
      const response = await fetch(url, {
        method: 'GET',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      })
      
      console.log('📊 Response status:', response.status)
      console.log('📊 Response headers:', response.headers)
      
      if (!response.ok) {
        const errorText = await response.text()
        console.error('❌ Response error:', errorText)
        throw new Error(`HTTP ${response.status}: ${errorText}`)
      }
      
      const data = await response.json()
      console.log('📊 API Response:', data)
      
      if (data.success) {
        setClassesData(data.data || [])
        setCycles(data.cycles || [])
        console.log('✅ Classes data set:', data.data?.length || 0, 'classes')
        await fetchWeeklyData(classId)
      } else {
        setError(data.error || 'حدث خطأ في جلب البيانات')
        console.error('❌ API Error:', data.error)
      }
    } catch (error: unknown) {
      console.error('❌ Error fetching consecutive attendance:', error)
      setError(error instanceof Error ? error.message : 'حدث خطأ في جلب البيانات')
    } finally {
      setLoading(false)
    }
  }, [fetchWeeklyData])

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login')
      return
    }
    
    if (isAuthenticated && user) {
      // مدرسي الفصول، أمين الخدمة والأدمن يمكنهم الوصول لهذه الصفحة
      if (user.role !== 'admin' && user.role !== 'serviceLeader' && user.role !== 'classTeacher' && user.role !== 'servant') {
        router.push('/statistics')
        return
      }
      
      // Initialize page data
      // للمدرسين والخدام، نرسل classId الخاص بهم
      const classIdToFetch = (user.role === 'classTeacher' || user.role === 'servant') && user.assignedClass 
        ? user.assignedClass._id 
        : undefined
      
      Promise.all([
        fetchClasses(),
        fetchConsecutiveAttendance(classIdToFetch)
      ]).catch(console.error)
    }
  }, [isAuthenticated, isLoading, router, user, fetchClasses, fetchConsecutiveAttendance])

  const handleClassChange = (classId: string) => {
    setSelectedClass(classId)
    fetchConsecutiveAttendance(classId)
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('ar-EG', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    })
  }

  const getTotalChildren = () => {
    return classesData.reduce((total, classData) => total + classData.children.length, 0)
  }

  const getAllChildren = () => {
    return classesData.flatMap(classData => classData.children)
  }

  const handleDeliverGift = async (childId: string) => {
    try {
      setDeliveryLoading(childId)
      
      const token = EnhancedStorage.getAuthToken()
      
      const response = await fetch(`${API_BASE_URL}/statistics/deliver-gift`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ childId })
      })
      
      const data = await response.json()
      
      if (data.success) {
        // Show success message
        alert(`${data.message}`)
        
        // Refresh the data to show updated consecutive attendance
        const classIdToFetch = (user?.role === 'classTeacher' || user?.role === 'servant') && user?.assignedClass 
          ? user.assignedClass._id 
          : selectedClass
        await fetchConsecutiveAttendance(classIdToFetch)
      } else {
        alert(`خطأ: ${data.error}`)
      }
    } catch (error: unknown) {
      console.error('Error delivering gift:', error)
      alert(`حدث خطأ في تسليم الهدية: ${error instanceof Error ? error.message : 'خطأ غير معروف'}`)
    } finally {
      setDeliveryLoading(null)
    }
  }

  const handleResetConsecutiveAttendance = async () => {
    // Determine scope
    const isAllClasses = !selectedClass && (user?.role === 'admin' || user?.role === 'serviceLeader')
    const scopeText = isAllClasses ? 'جميع الفصول' : selectedClass ? 'الفصل المحدد' : 'فصلك'

    if (!resetDate) {
      alert('يرجى اختيار تاريخ الريسيت')
      return
    }
    
    // Confirm before reset
    const confirmed = window.confirm(
      `هل أنت متأكد من إعادة تعيين المواظبة لـ ${scopeText} بتاريخ ${formatDate(resetDate)}؟\n\n` +
      (isAllClasses 
        ? 'تحذير: سيتم إعادة تعيين عداد الحضور المتتالي لجميع الأطفال في جميع الفصول!\n\n'
        : 'سيتم إعادة تعيين عداد الحضور المتتالي لجميع الأطفال في الفصل وسيبدأ العد من جديد.\n\n'
      ) +
      'هذا الإجراء مناسب بعد توزيع الهدايا لبدء دورة مواظبة جديدة.'
    )

    if (!confirmed) return

    try {
      setLoading(true)
      
      const token = EnhancedStorage.getAuthToken()
      
      if (!token) {
        alert('يرجى تسجيل الدخول أولاً')
        return
      }

      // Get classId - for class teachers, it will be determined by backend
      // For service leader, null means ALL classes
      let classIdToReset = selectedClass
      if ((user?.role === 'classTeacher' || user?.role === 'servant') && user?.assignedClass) {
        classIdToReset = user.assignedClass._id
      }

      const response = await fetch(`${API_BASE_URL}/statistics/reset-consecutive-attendance`, {
        method: 'POST',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ 
          classId: classIdToReset,
          resetAll: isAllClasses, // Flag to indicate resetting all classes
          resetDate
        })
      })
      
      const data = await response.json()
      
      if (data.success) {
        alert(`${data.message}\n\nتاريخ الريسيت: ${formatDate(resetDate)}\nتم بدء دورة مواظبة جديدة!`)
        
        // Refresh the data
        const classIdToFetch = (user?.role === 'classTeacher' || user?.role === 'servant') && user?.assignedClass 
          ? user.assignedClass._id 
          : selectedClass
        await fetchConsecutiveAttendance(classIdToFetch)
      } else {
        alert(`خطأ: ${data.error}`)
      }
    } catch (error: unknown) {
      console.error('Error resetting consecutive attendance:', error)
      alert(`حدث خطأ: ${error instanceof Error ? error.message : 'خطأ غير معروف'}`)
    } finally {
      setLoading(false)
    }
  }

  if (loading && classesData.length === 0) {
    return <PageLoader message="جاري تحميل بيانات المواظبة..." />
  }

  return (
    <div className="min-h-screen bg-gray-50" dir="rtl">
      <PageHeader
        title={user?.role === 'classTeacher' || user?.role === 'servant' ? 'المواظبون في فصلي (4 مرات متتالية)' : 'المواظبون على الحضور (4 مرات متتالية)'}
        subtitle={user?.role === 'classTeacher' || user?.role === 'servant'
          ? 'تقرير الأطفال المواظبين في فصلك (حضروا 4 مرات متتالية من آخر 4 مرات تم تسجيل الحضور فيها)'
          : 'تقرير الأطفال المواظبين على الحضور (حضروا 4 مرات متتالية) مقسم حسب الفصول'}
        icon={TrophyIcon}
      />

      <main className="page-main">

      {/* الدورة الحالية - من الريسيت مش من الشهر */}
      {cycles.length > 0 && (
        <Card className="mb-8">
          <div className="p-4 border-b flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-medium text-gray-900 flex items-center">
              <TrophyIcon className="w-5 h-5 ml-2" />
              الدورة الحالية
            </h3>
            <span className="text-sm text-gray-600">
              {cycles[0].resetDate ? `من ريسيت ${formatCycleDate(cycles[0].resetDate)}` : 'لا يوجد ريسيت مسجل — آخر ٤ جمع'}
            </span>
          </div>
          <div className="p-4 space-y-6">
            {cycles.map((cycle) => (
              <div key={cycle.classId}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h4 className="font-medium text-gray-900">
                    {cycles.length > 1 ? cycle.className : `${cycle.totalChildren} طفل في الفصل`}
                  </h4>
                  <span className="text-sm text-gray-600">
                    خلصنا {cycle.done} من {cycle.weeksPerCycle} جمع
                    {cycle.complete
                      ? ' — الدورة كاملة'
                      : ` — فاضل ${cycle.remaining === 1 ? 'جمعة واحدة' : cycle.remaining === 2 ? 'جمعتين' : cycle.remaining + ' جمع'}، والأربع بتكتمل ${formatCycleDate(cycle.completionDate)}`}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {cycle.fridays.map((friday, index) => {
                    const recorded = friday.recorded > 0
                    const tone = friday.pending || !friday.elapsed
                      ? 'bg-gray-50 border-gray-200 text-gray-500'
                      : recorded ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-700'
                    const label = friday.pending ? 'لسه متسجلش'
                      : !friday.elapsed ? 'قادمة'
                      : recorded ? `حضر ${friday.present} من ${friday.total}` : 'مفيش سجل'
                    return (
                      <div key={friday.date} className={`rounded-xl border p-3 text-center ${tone}`}>
                        <p className="text-xs text-gray-500 mb-1">الجمعة {index + 1}</p>
                        <p className="text-sm font-medium text-gray-900">{formatCycleDate(friday.date)}</p>
                        <p className="mt-2 text-xs font-medium">{label}</p>
                      </div>
                    )
                  })}
                </div>
                {cycle.previous && (
                  <p className="border-t mt-3 pt-3 text-sm text-gray-700">
                    <span className="font-medium">الدورة اللي فاتت</span>
                    {cycle.previous.firstFriday && cycle.previous.lastFriday
                      ? ` (${formatCycleDate(cycle.previous.firstFriday)} - ${formatCycleDate(cycle.previous.lastFriday)}): `
                      : ': '}
                    <span className={cycle.previous.childrenComplete > 0 ? 'text-green-700 font-medium' : ''}>
                      {cycle.previous.childrenComplete} من {cycle.previous.totalChildren} طفل كمّلوا الأربع
                    </span>
                  </p>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* تصفية الفصول - فقط للأدمن وأمين الخدمة */}
      {(user?.role === 'admin' || user?.role === 'serviceLeader') && (
        <Card className="mb-8">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2 text-right">
                اختر الفصل
              </label>
              <select
                value={selectedClass}
                onChange={(e) => handleClassChange(e.target.value)}
                className="input-field"
                title="اختر الفصل"
              >
                <option value="">جميع الفصول</option>
                {classes.map((cls) => (
                  <option key={cls._id} value={cls._id}>
                    {cls.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2 text-right">
                تاريخ الريسيت
              </label>
              <input
                type="date"
                value={resetDate}
                onChange={(e) => setResetDate(e.target.value)}
                className="input-field"
                title="اختر تاريخ الريسيت"
              />
            </div>
            
            <div className="flex items-end">
              <Button className="w-full" onClick={() => fetchConsecutiveAttendance(selectedClass)} disabled={loading}>
                {loading ? <ButtonLoader>جاري التحديث...</ButtonLoader> : 'تحديث البيانات'}
              </Button>
            </div>

            <div className="flex items-end">
              <Button
                variant="danger"
                className="w-full"
                onClick={handleResetConsecutiveAttendance}
                disabled={loading}
                title={selectedClass ? 'إعادة تعيين المواظبة للفصل المحدد' : 'إعادة تعيين المواظبة لجميع الفصول'}
              >
                {loading ? <ButtonLoader>جاري التعيين...</ButtonLoader> : selectedClass ? 'إعادة تعيين الفصل المحدد' : 'إعادة تعيين كل الفصول'}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* أزرار التحديث وإعادة التعيين للمدرسين */}
      {(user?.role === 'classTeacher' || user?.role === 'servant') && (
        <Card className="mb-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2 text-right">
                تاريخ الريسيت
              </label>
              <input
                type="date"
                value={resetDate}
                onChange={(e) => setResetDate(e.target.value)}
                className="input-field"
                title="اختر تاريخ الريسيت"
              />
            </div>
            <Button variant="success" onClick={() => fetchConsecutiveAttendance(user?.assignedClass?._id)} disabled={loading}>
              {loading ? <ButtonLoader>جاري التحديث...</ButtonLoader> : 'تحديث البيانات'}
            </Button>
            <Button variant="danger" onClick={handleResetConsecutiveAttendance} disabled={loading}>
              {loading ? <ButtonLoader>جاري إعادة التعيين...</ButtonLoader> : 'إعادة تعيين المواظبة (بعد توزيع الجوائز)'}
            </Button>
          </div>
        </Card>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-xl mb-6 text-right">
          <strong>خطأ:</strong> {error}
          <button
            type="button"
            onClick={() => setError('')}
            aria-label="إغلاق"
            className="float-left text-red-400 hover:text-red-600"
          >
            <XMarkIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* إحصائيات سريعة */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 mb-8">
        <StatCard icon={TrophyIcon} tone="gold" label="طفل مواظب" value={getTotalChildren()} />

        <StatCard icon={ChartBarIcon} tone="primary" label="متوسط مرات الحضور المتتالي" value={(() => {
                const allChildren = getAllChildren()
                return allChildren.length > 0 ? 
                  (allChildren.reduce((sum, child) => sum + child.consecutiveWeeks, 0) / allChildren.length).toFixed(1) : 
                  '0'
              })()} />

        <StatCard icon={StarIcon} tone="gold" label="أعلى عدد متتالي" value={(() => {
                const allChildren = getAllChildren()
                return allChildren.length > 0 ? Math.max(...allChildren.map(child => child.consecutiveWeeks)) : 0
              })()} />
      </div>

      {/* الرسم البياني للحضور الأسبوعي */}
      {weeklyData.length > 0 && (
        <Card className="mb-8">
          <h2 className="text-xl font-bold text-gray-900 mb-4 text-right">إحصائيات الحضور (آخر 4 جمعات للمرجعية)</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            {weeklyData.map((week, index) => (
              <div key={index} className="text-center">
                <div className="bg-primary-100 p-4 rounded-xl">
                  <div className="text-lg font-bold text-primary-600">{week.attendanceRate.toFixed(1)}%</div>
                  <div className="text-sm text-gray-600">{formatDate(week.date)}</div>
                  <div className="text-xs text-gray-500 mt-1">
                    {week.presentCount} / {week.totalChildren}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* البيانات مقسمة حسب الفصول */}
      {classesData.length > 0 ? (
        <div className="space-y-8">
          <div className="bg-primary-50 border border-primary-200 p-4 rounded-xl mb-6">
            <div className="text-primary-800 text-center">
              <strong>تم العثور على {classesData.length} فصول بها أطفال مواظبين!</strong>
            </div>
          </div>
          
          {classesData.map((classData) => (
            <Card padding="none" className="overflow-hidden" key={classData.classId}>
              <div className="border-b border-gray-200 px-5 py-4 sm:px-6">
                <div className="flex justify-between items-center">
                  <h2 className="text-lg font-bold text-gray-900">
                    {user?.role === 'classTeacher' || user?.role === 'servant' ? 
                        `فصلي: ${classData.className}` : 
                        `فصل ${classData.className}`
                    }
                  </h2>
                  <span className="whitespace-nowrap rounded-full bg-gold-100 px-3 py-1 text-sm font-bold text-gold-800">{classData.children.length} طفل مواظب</span>
                </div>
              </div>
              
              <div className="p-6">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[64rem] table-fixed">
                    <colgroup>
                      <col className="w-28" />
                      <col className="w-72" />
                      <col className="w-64" />
                      <col className="w-52" />
                      <col className="w-56" />
                    </colgroup>
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                          الترتيب
                        </th>
                        <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                          اسم الطفل
                        </th>
                        <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                          عدد مرات الحضور المتتالي
                        </th>
                        <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                          التقدير
                        </th>
                        <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                          تسليم الهدية
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {classData.children.map((child, index) => (
                        <tr key={child.childId} className="hover:bg-gray-50">
                          <td className="px-6 py-4 whitespace-nowrap text-right">
                            <RankBadge rank={index + 1} />
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-right">
                            <div className="flex w-full items-center justify-start gap-3">
                              {/* Child Image */}
                              <ChildAvatar name={child.name} image={child.image} size="sm" />
                              <div className="min-w-0 truncate text-sm font-medium text-gray-900">
                                {child.name}
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-right">
                            <div className="flex items-center">
                              <div className="text-sm font-medium text-gray-900 ml-2">
                                {child.consecutiveWeeks} / 4 مرات
                              </div>
                              <div className="w-12 h-2 bg-gray-200 rounded-full">
                                <div 
                                  className="h-2 bg-green-500 rounded-full" 
                                  style={{ width: `${(child.consecutiveWeeks / 4) * 100}%` }}
                                ></div>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-right">
                            <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                              child.consecutiveWeeks === 4 ? 'bg-green-100 text-green-800' :
                              child.consecutiveWeeks === 3 ? 'bg-amber-100 text-amber-800' :
                              'bg-primary-100 text-primary-800'
                            }`}>
                              {child.consecutiveWeeks === 4 ? 'ممتاز (4/4)' :
                               child.consecutiveWeeks === 3 ? 'جيد جداً (3/4)' :
                               `جيد (${child.consecutiveWeeks}/4)`}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-right">
                            <Button
                              variant="success"
                              size="sm"
                              icon={deliveryLoading === child.childId ? undefined : GiftIcon}
                              onClick={() => handleDeliverGift(child.childId)}
                              disabled={deliveryLoading === child.childId}
                            >
                              {deliveryLoading === child.childId ? <ButtonLoader>جاري التسليم...</ButtonLoader> : 'تم تسليم الهدية'}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : !loading ? (
        <Card padding="lg" className="text-center">
          <IconTile icon={ChartBarIcon} tone="neutral" size="lg" className="mb-4" />
          <div className="mb-2 text-lg font-bold text-gray-900">
            {user?.role === 'classTeacher' || user?.role === 'servant' ? 
              'لا توجد أطفال مواظبين في فصلك حالياً' :
              'لا توجد بيانات للعرض'
            }
          </div>
          <p className="text-gray-400">
            {user?.role === 'classTeacher' || user?.role === 'servant' ? 
              'لم يتم العثور على أطفال حضروا 4 مرات متتالية من آخر 4 سجلات حضور' :
              'لم يتم العثور على أطفال حضروا 4 مرات متتالية من آخر 4 سجلات حضور'
            }
          </p>
          <Button
            className="mt-4"
            onClick={() => fetchConsecutiveAttendance(
              (user?.role === 'classTeacher' || user?.role === 'servant') && user?.assignedClass 
                ? user.assignedClass._id 
                : undefined
            )}
          >
            إعادة المحاولة
          </Button>
        </Card>
      ) : null}
      </main>
    </div>
  )
}

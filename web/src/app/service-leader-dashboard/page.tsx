'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect } from 'react'
import { EnhancedStorage } from '@/utils/storage'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { API_BASE_URL, api } from '@/services/api'
import { ButtonLoader, PageLoader } from '@/components/ui/Loader'
import {
  ChartBarIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  PhoneIcon,
  PresentationChartLineIcon,
  StarIcon,
  TrophyIcon,
  UserGroupIcon,
} from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Button, { type Icon } from '@/components/ui/Button'
import Card, { IconTile, StatCard, type Tone } from '@/components/ui/Card'

interface DashboardStats {
  children: {
    total: number
    present: number
    attendanceRate: number
  }
  servants: {
    total: number
    present: number
    attendanceRate: number
    needingFollowUp: number
  }
  classes: {
    total: number
    excellentAttendance: number
    needsImprovement: number
  }
  consecutive: {
    children: number
    averageWeeks: number
  }
  consecutiveServants: number
}

const getPreviousFridayDate = () => {
  const current = new Date()
  current.setDate(current.getDate() - 1)

  while (current.getDay() !== 5) {
    current.setDate(current.getDate() - 1)
  }

  return current.toISOString().split('T')[0]
}

function QuickLink({ href, icon, tone, title, text, value }: {
  href: string
  icon: Icon
  tone: Tone
  title: string
  text: string
  value: string
}) {
  return (
    <Link href={href} className="card card-link flex items-start gap-4 p-5">
      <IconTile icon={icon} tone={tone} />
      <span className="min-w-0">
        <span className="block font-bold text-gray-900">{title}</span>
        <span className="mt-1 block text-sm text-gray-500">{text}</span>
        <span className="mt-2 block text-xl font-bold text-gray-900">{value}</span>
      </span>
    </Link>
  )
}

export default function ServiceLeaderDashboard() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()
  
  const [stats, setStats] = useState<DashboardStats>({
    children: { total: 0, present: 0, attendanceRate: 0 },
    servants: { total: 0, present: 0, attendanceRate: 0, needingFollowUp: 0 },
    classes: { total: 0, excellentAttendance: 0, needsImprovement: 0 },
    consecutive: { children: 0, averageWeeks: 0 },
    consecutiveServants: 0
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [resetDate, setResetDate] = useState(getPreviousFridayDate)
  const [resetLoading, setResetLoading] = useState(false)

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login')
      return
    }
    
    if (isAuthenticated && user) {
      // فقط أمين الخدمة والأدمن يمكنهم الوصول لهذه الصفحة
      if (user.role !== 'admin' && user.role !== 'serviceLeader') {
        router.push('/statistics')
        return
      }
      
      fetchDashboardData()
    }
  }, [isAuthenticated, isLoading, router, user])

  const fetchDashboardData = async () => {
    try {
      setLoading(true)
      setError('')
      
      const [childrenData, servantsData, followUpData, consecutiveData, servantsConsecutiveData] =
        await Promise.all([
          '/statistics/church',
          '/servants/statistics/general',
          '/servants/statistics/follow-up',
          '/statistics/consecutive-attendance-by-classes?minDays=4',
          '/servants-attendance/consecutive-attendance?minDays=4',
        ].map(async path => (await api.get(path)).data))
      const consecutiveChildren = consecutiveData.data.flatMap(
        (group: { children: { consecutiveWeeks: number }[] }) => group.children
      )

      // تجميع البيانات
      const newStats: DashboardStats = {
        children: {
          total: childrenData.success ? childrenData.data.totalChildren : 0,
          present: childrenData.success ? childrenData.data.presentToday : 0,
          attendanceRate: childrenData.success ? childrenData.data.attendanceRate : 0
        },
        servants: {
          total: servantsData.success ? servantsData.data.totalServants : 0,
          present: servantsData.success ? servantsData.data.presentToday : 0,
          attendanceRate: servantsData.success ? servantsData.data.attendanceRate : 0,
          needingFollowUp: followUpData.success ? (followUpData.data || []).length : 0
        },
        classes: {
          total: 0, // سيتم حسابها لاحقاً
          excellentAttendance: 0,
          needsImprovement: 0
        },
        consecutive: {
          children: consecutiveChildren.length,
          averageWeeks: consecutiveChildren.length > 0
            ? consecutiveChildren.reduce((sum: number, child: { consecutiveWeeks: number }) => sum + child.consecutiveWeeks, 0) / consecutiveChildren.length
            : 0
        },
        consecutiveServants: servantsConsecutiveData.success ? (servantsConsecutiveData.data || []).length : 0
      }

      setStats(newStats)
    } catch (error: any) {
      console.error('Error fetching dashboard data:', error)
      setError(error.message || 'حدث خطأ في جلب البيانات')
    } finally {
      setLoading(false)
    }
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('ar-EG', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    })
  }

  const handleResetAllClasses = async () => {
    if (!resetDate) {
      setError('يرجى اختيار تاريخ الريسيت')
      return
    }

    const confirmed = window.confirm(
      `هل تريد إعادة تعيين مواظبة الأطفال لكل الفصول بتاريخ ${formatDate(resetDate)}؟\n\n` +
      'سيبدأ العد من أول جمعة بعد تاريخ الريسيت، ولن يتم حذف أي سجلات حضور.'
    )

    if (!confirmed) return

    try {
      setResetLoading(true)
      setError('')

      const token = EnhancedStorage.getAuthToken()

      if (!token) {
        setError('يرجى تسجيل الدخول أولاً')
        return
      }

      const response = await fetch(`${API_BASE_URL}/statistics/reset-consecutive-attendance`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          resetAll: true,
          resetDate
        })
      })

      const data = await response.json()

      if (!data.success) {
        throw new Error(data.error || 'حدث خطأ في إعادة التعيين')
      }

      alert(`${data.message}\nتاريخ الريسيت: ${formatDate(resetDate)}`)
      await fetchDashboardData()
    } catch (error: any) {
      console.error('Error resetting all classes:', error)
      setError(error.message || 'حدث خطأ في إعادة التعيين')
    } finally {
      setResetLoading(false)
    }
  }

  if (loading) {
    return <PageLoader message="جاري تحميل لوحة التحكم..." />
  }

  return (
    <div className="min-h-screen bg-gray-50" dir="rtl">
      <PageHeader title="لوحة تحكم أمين الخدمة" subtitle="نظرة شاملة على إحصائيات الخدمة والحضور" icon={PresentationChartLineIcon} />

      <main className="page-main">

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-xl mb-6 text-right">
          {error}
        </div>
      )}

      {/* إحصائيات سريعة */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 mb-8">
        <StatCard icon={UserGroupIcon} tone="primary" label="إجمالي الأطفال" value={stats.children.total} hint={<>حاضر اليوم: {stats.children.present} ({stats.children.attendanceRate.toFixed(1)}%)</>} />

        <StatCard icon={UserGroupIcon} tone="success" label="إجمالي الخدام" value={stats.servants.total} hint={<>حاضر اليوم: {stats.servants.present} ({stats.servants.attendanceRate.toFixed(1)}%)</>} />

        <StatCard icon={TrophyIcon} tone="gold" label="أطفال مواظبون" value={stats.consecutive.children} hint={<>متوسط: {stats.consecutive.averageWeeks.toFixed(1)} أسبوع</>} />

        <StatCard
          icon={stats.servants.needingFollowUp > 0 ? ExclamationTriangleIcon : CheckCircleIcon}
          tone={stats.servants.needingFollowUp > 0 ? 'danger' : 'success'}
          label="خدام يحتاجون متابعة"
          value={stats.servants.needingFollowUp}
          hint={stats.servants.needingFollowUp > 0 ? 'يحتاج اهتمام' : 'كله تمام'}
        />
      </div>

      {/* الروابط السريعة */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <QuickLink
          href="/consecutive-attendance"
          icon={TrophyIcon}
          tone="gold"
          title="المواظبون على الحضور"
          text="الأطفال الملتزمون بالحضور 4 أسابيع متتالية"
          value={`${stats.consecutive.children} طفل`}
        />

        <QuickLink
          href="/servants-consecutive-attendance"
          icon={StarIcon}
          tone="gold"
          title="مواظبة الخدام المتتالية"
          text="الخدام الملتزمون بالحضور 4 أسابيع متتالية أو أكثر"
          value={`${stats.consecutiveServants || 0} خادم`}
        />

        <QuickLink
          href="/servants-follow-up"
          icon={PhoneIcon}
          tone={stats.servants.needingFollowUp > 0 ? 'danger' : 'success'}
          title="متابعة الخدام"
          text="الخدام الذين يحتاجون للمتابعة والاتصال"
          value={`${stats.servants.needingFollowUp} خادم`}
        />

        <QuickLink
          href="/statistics"
          icon={ChartBarIcon}
          tone="primary"
          title="الإحصائيات التفصيلية"
          text="تقارير شاملة عن الحضور والفصول"
          value={`${stats.children.attendanceRate.toFixed(1)}%`}
        />
      </div>

      {/* إعادة تعيين مواظبة الأطفال */}
      <Card className="mb-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-end">
          <div className="lg:col-span-2">
            <h2 className="text-lg font-bold text-gray-900 text-right mb-2">إعادة تعيين مواظبة الأطفال</h2>
            <p className="text-sm text-gray-600 text-right">
              اختار تاريخ الريسيت لكل الفصول. لو اخترت 12/06/2026، تصبح جمعة 19/06/2026 أول جمعة في دورة المواظبة الجديدة.
            </p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2 text-right">
              تاريخ الريسيت
            </label>
            <input
              type="date"
              value={resetDate}
              onChange={(event) => setResetDate(event.target.value)}
              className="input-field"
              title="تاريخ الريسيت"
            />
          </div>
          <Button variant="danger" className="lg:col-start-3" onClick={handleResetAllClasses} disabled={resetLoading}>
            {resetLoading ? <ButtonLoader>جاري إعادة التعيين...</ButtonLoader> : 'إعادة تعيين كل الفصول'}
          </Button>
        </div>
      </Card>

      {/* تحديث البيانات */}
      <Card padding="sm" className="mb-6">
        <div className="flex justify-between items-center">
          <Button onClick={fetchDashboardData} disabled={loading}>
            {loading ? <ButtonLoader>جاري التحديث...</ButtonLoader> : 'تحديث البيانات'}
          </Button>
          <div className="text-sm text-gray-600">
            آخر تحديث: {new Date().toLocaleTimeString('ar-EG')}
          </div>
        </div>
      </Card>

      {/* ملخص الحالة */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <h3 className="text-lg font-bold text-gray-900 mb-4 text-right">حالة الأطفال</h3>
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <span className="text-sm text-gray-600">معدل الحضور العام</span>
              <div className="flex items-center gap-2">
                <div className="w-20 bg-gray-200 rounded-full h-2">
                  <div 
                    className={`h-2 rounded-full transition-all duration-300 ${
                      stats.children.attendanceRate >= 80 ? 'bg-green-500' : 
                      stats.children.attendanceRate >= 60 ? 'bg-amber-500' : 'bg-red-500'
                    }`}
                    style={{ width: `${stats.children.attendanceRate}%` }}
                  ></div>
                </div>
                <span className="text-sm font-medium text-gray-900">{stats.children.attendanceRate.toFixed(1)}%</span>
              </div>
            </div>
            
            <div className="flex justify-between items-center">
              <span className="text-sm text-gray-600">الأطفال المواظبون</span>
              <span className="text-sm font-medium text-green-600">
                {stats.consecutive.children} من {stats.children.total}
              </span>
            </div>
            
            <div className="flex justify-between items-center">
              <span className="text-sm text-gray-600">الحاضرون اليوم</span>
              <span className="text-sm font-medium text-primary-600">
                {stats.children.present} من {stats.children.total}
              </span>
            </div>
          </div>
        </Card>

        <Card>
          <h3 className="text-lg font-bold text-gray-900 mb-4 text-right">حالة الخدام</h3>
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <span className="text-sm text-gray-600">معدل حضور الخدام</span>
              <div className="flex items-center gap-2">
                <div className="w-20 bg-gray-200 rounded-full h-2">
                  <div 
                    className={`h-2 rounded-full transition-all duration-300 ${
                      stats.servants.attendanceRate >= 80 ? 'bg-green-500' : 
                      stats.servants.attendanceRate >= 60 ? 'bg-amber-500' : 'bg-red-500'
                    }`}
                    style={{ width: `${stats.servants.attendanceRate}%` }}
                  ></div>
                </div>
                <span className="text-sm font-medium text-gray-900">{stats.servants.attendanceRate.toFixed(1)}%</span>
              </div>
            </div>
            
            <div className="flex justify-between items-center">
              <span className="text-sm text-gray-600">يحتاجون متابعة</span>
              <span className={`text-sm font-medium ${stats.servants.needingFollowUp > 0 ? 'text-red-600' : 'text-green-600'}`}>
                {stats.servants.needingFollowUp} من {stats.servants.total}
              </span>
            </div>
            
            <div className="flex justify-between items-center">
              <span className="text-sm text-gray-600">الحاضرون اليوم</span>
              <span className="text-sm font-medium text-primary-600">
                {stats.servants.present} من {stats.servants.total}
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* تنبيهات */}
      {(stats.servants.needingFollowUp > 0 || stats.children.attendanceRate < 70) && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 mt-6">
          <h3 className="text-lg font-bold text-amber-800 mb-3 text-right">تنبيهات تحتاج اهتمام</h3>
          <div className="space-y-2">
            {stats.servants.needingFollowUp > 0 && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-amber-700">
                  يوجد {stats.servants.needingFollowUp} خدام يحتاجون متابعة عاجلة
                </span>
                <Link href="/servants-follow-up" className="text-amber-800 hover:text-amber-900 underline">
                  عرض التفاصيل
                </Link>
              </div>
            )}
            {stats.children.attendanceRate < 70 && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-amber-700">
                  معدل حضور الأطفال منخفض ({stats.children.attendanceRate.toFixed(1)}%)
                </span>
                <Link href="/statistics" className="text-amber-800 hover:text-amber-900 underline">
                  عرض الإحصائيات
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
      </main>
    </div>
  )
}

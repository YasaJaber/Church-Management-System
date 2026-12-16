'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect } from 'react'
import { EnhancedStorage } from '@/utils/storage'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { API_BASE_URL } from '@/services/api'
import { ButtonLoader, PageLoader } from '@/components/ui/Loader'
import {
  ArrowPathIcon,
  ArrowTrendingUpIcon,
  ChartBarIcon,
  GiftIcon,
  StarIcon,
  TrophyIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Card, { IconTile, StatCard, SectionTitle, RankBadge } from '@/components/ui/Card'

interface ConsecutiveServant {
  servantId: string
  name: string
  username: string
  role: string
  assignedClass: string
  consecutiveWeeks: number
}

interface WeeklyAttendance {
  date: string
  totalServants: number
  presentCount: number
  attendanceRate: number
}

export default function ServantsConsecutiveAttendancePage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()
  
  const [servantsData, setServantsData] = useState<ConsecutiveServant[]>([])
  const [weeklyData, setWeeklyData] = useState<WeeklyAttendance[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deliveryLoading, setDeliveryLoading] = useState<string | null>(null)

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login')
      return
    }
    
    if (isAuthenticated && user) {
      // أمين الخدمة والأدمن فقط
      if (user.role !== 'admin' && user.role !== 'serviceLeader') {
        router.push('/statistics')
        return
      }
      
      initializePage()
    }
  }, [isAuthenticated, isLoading, router, user])

  const initializePage = async () => {
    await Promise.all([
      fetchConsecutiveAttendance(),
      fetchWeeklyData()
    ])
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('ar-EG', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    })
  }

  const fetchConsecutiveAttendance = async () => {
    try {
      setLoading(true)
      setError('')
      
      const token = EnhancedStorage.getAuthToken()
      
      if (!token) {
        setError('يرجى تسجيل الدخول أولاً')
        return
      }
      
      const url = `${API_BASE_URL}/servants-attendance/consecutive-attendance?minDays=4`
      console.log('📊 Fetching from:', url)
      
      const response = await fetch(url, {
        method: 'GET',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      })
      
      console.log('📊 Response status:', response.status)
      
      if (!response.ok) {
        const errorText = await response.text()
        console.error('❌ Response error:', errorText)
        throw new Error(`HTTP ${response.status}: ${errorText}`)
      }
      
      const data = await response.json()
      console.log('📊 API Response:', data)
      
      if (data.success) {
        setServantsData(data.data || [])
        console.log('✅ Servants data set:', data.data?.length || 0, 'servants')
      } else {
        setError(data.error || 'حدث خطأ في جلب البيانات')
        console.error('❌ API Error:', data.error)
      }
    } catch (error: any) {
      console.error('❌ Error fetching consecutive attendance:', error)
      setError(error.message || 'حدث خطأ في جلب البيانات')
    } finally {
      setLoading(false)
    }
  }

  const fetchWeeklyData = async () => {
    try {
      const token = EnhancedStorage.getAuthToken()
      
      const url = `${API_BASE_URL}/servants-attendance/weekly-stats`
      
      const response = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      
      if (response.ok) {
        const data = await response.json()
        
        if (data.success && data.data) {
          setWeeklyData(data.data)
        }
      }
    } catch (error) {
      console.error('Error fetching weekly data:', error)
    }
  }

  const handleDeliverGift = async (servantId: string, servantName: string) => {
    if (!confirm(`هل أنت متأكد من تسليم المكافأة لـ ${servantName}؟\n\nسيتم إعادة تعيين عداد المواظبة للخادم.`)) {
      return
    }

    try {
      setDeliveryLoading(servantId)
      
      const token = EnhancedStorage.getAuthToken()
      
      const response = await fetch(`${API_BASE_URL}/servants-attendance/deliver-gift`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ servantId })
      })
      
      const data = await response.json()
      
      if (data.success) {
        alert(`${data.message}`)
        await fetchConsecutiveAttendance()
      } else {
        alert(`خطأ: ${data.error}`)
      }
    } catch (error: any) {
      console.error('Error delivering gift:', error)
      alert(`حدث خطأ في تسليم المكافأة: ${error.message}`)
    } finally {
      setDeliveryLoading(null)
    }
  }

  const handleResetConsecutive = async () => {
    const confirmed = window.confirm(
      'هل أنت متأكد من إعادة تعيين المواظبة؟\n\n' +
      'سيتم إعادة تعيين عداد المواظبة لجميع الخدام وسيبدأ العد من الصفر.\n\n' +
      'هذا الإجراء مناسب بعد توزيع المكافآت لبدء دورة جديدة.'
    )

    if (!confirmed) return

    try {
      setLoading(true)
      
      const token = EnhancedStorage.getAuthToken()
      
      if (!token) {
        alert('يرجى تسجيل الدخول أولاً')
        return
      }

      const response = await fetch(`${API_BASE_URL}/servants-attendance/reset-consecutive`, {
        method: 'POST',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      })
      
      const data = await response.json()
      
      if (data.success) {
        alert(`${data.message}\n\nتم بدء دورة مواظبة جديدة!`)
        await fetchConsecutiveAttendance()
      } else {
        alert(`خطأ: ${data.error}`)
      }
    } catch (error: any) {
      console.error('Error resetting:', error)
      alert(`حدث خطأ: ${error.message}`)
    } finally {
      setLoading(false)
    }
  }

  if (loading && servantsData.length === 0) {
    return <PageLoader message="جاري تحميل بيانات المواظبة..." />
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <Card padding="lg" className="max-w-md w-full text-center">
          <IconTile icon={XCircleIcon} tone="danger" size="lg" className="mb-4" />
          <h2 className="text-2xl font-bold text-red-600 mb-4">خطأ</h2>
          <p className="text-gray-700 mb-6">{error}</p>
          <Button onClick={() => window.location.reload()}>
            إعادة المحاولة
          </Button>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50" dir="rtl">
      <PageHeader
        title="مواظبة الخدام المتتالية"
        subtitle="الخدام الذين حافظوا على الحضور لمدة 4 أسابيع متتالية أو أكثر"
        icon={TrophyIcon}
        back={{ href: '/service-leader-dashboard', label: 'العودة للوحة تحكم أمين الخدمة' }}
      />

      <main className="page-main">
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
          <StatCard icon={TrophyIcon} tone="gold" label="إجمالي الخدام المواظبين" value={servantsData.length} />
          <StatCard icon={ChartBarIcon} label="أعلى مواظبة" value={`${servantsData.length > 0 ? servantsData[0].consecutiveWeeks : 0} أسبوع`} />
          <StatCard
            icon={StarIcon}
            tone="gold"
            label="متوسط المواظبة"
            value={`${servantsData.length > 0
              ? Math.round(servantsData.reduce((sum, s) => sum + s.consecutiveWeeks, 0) / servantsData.length)
              : 0} أسبوع`}
          />
        </div>

        {/* Attendance Statistics - Last 4 Sessions */}
        {weeklyData.length > 0 && (
          <Card padding="lg" className="mb-8">
            <SectionTitle icon={ArrowTrendingUpIcon} className="mb-2">آخر 4 مرات تم تسجيل الحضور فيها</SectionTitle>
            <p className="text-sm text-gray-600 mb-4">
              ملاحظة: هذه ليست بالضرورة أيام جمعة - بل آخر 4 مرات تم تسجيل الحضور فيها
            </p>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {weeklyData.map((week, index) => (
                <div 
                  key={index}
                  className="rounded-xl bg-primary-50 p-5"
                >
                  <p className="text-sm text-gray-600 mb-2">
                    {formatDate(week.date)}
                  </p>
                  <p className="text-3xl font-bold text-primary-600 mb-2">
                    {week.attendanceRate.toFixed(1)}%
                  </p>
                  <p className="text-sm text-gray-600">
                    {week.presentCount} / {week.totalServants} خادم
                  </p>
                  <div className="w-full bg-gray-200 rounded-full h-2 mt-3">
                    <div 
                      className="bg-primary-600 h-2 rounded-full transition-all duration-500"
                      style={{ width: `${week.attendanceRate}%` }}
                    ></div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Actions */}
        <Card className="mb-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold text-gray-800">إجراءات</h3>
              <p className="text-gray-600 text-sm mt-1">
                إدارة دورة المواظبة والمكافآت
              </p>
            </div>
            <Button variant="danger" icon={ArrowPathIcon} onClick={handleResetConsecutive}>إعادة تعيين المواظبة لجميع الخدام</Button>
          </div>
        </Card>

        {/* Servants List */}
        {servantsData.length > 0 ? (
          <Card padding="lg">
            <SectionTitle icon={TrophyIcon} className="mb-4">قائمة الخدام المواظبين</SectionTitle>
            
            <div className="overflow-x-auto">
              <table className="min-w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                      الترتيب
                    </th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                      اسم الخادم
                    </th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                      الدور
                    </th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                      عدد أسابيع المواظبة
                    </th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                      التقدير
                    </th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                      تسليم المكافأة
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {servantsData.map((servant, index) => (
                    <tr key={servant.servantId} className="hover:bg-gray-50">
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <RankBadge rank={index + 1} />
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <div className="text-sm font-medium text-gray-900">
                          {servant.name}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-primary-100 text-primary-800">
                          {servant.role === 'servant' ? 'خادم' : 'مدرس فصل'}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <div className="flex items-center">
                          <div className="text-sm font-medium text-gray-900 ml-2">
                            {servant.consecutiveWeeks} أسبوع
                          </div>
                          <div className="w-12 h-2 bg-gray-200 rounded-full">
                            <div 
                              className="h-2 bg-green-500 rounded-full" 
                              style={{ width: `${Math.min((servant.consecutiveWeeks / 8) * 100, 100)}%` }}
                            ></div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                          servant.consecutiveWeeks >= 8 ? 'bg-green-100 text-green-800' :
                          servant.consecutiveWeeks >= 6 ? 'bg-amber-100 text-amber-800' :
                          'bg-primary-100 text-primary-800'
                        }`}>
                          {servant.consecutiveWeeks >= 8 ? 'ممتاز' :
                           servant.consecutiveWeeks >= 6 ? 'جيد جداً' :
                           'جيد'}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <Button
                          variant="success"
                          size="sm"
                          icon={deliveryLoading === servant.servantId ? undefined : GiftIcon}
                          onClick={() => handleDeliverGift(servant.servantId, servant.name)}
                          disabled={deliveryLoading === servant.servantId}
                        >
                          {deliveryLoading === servant.servantId ? <ButtonLoader>جاري التسليم...</ButtonLoader> : 'تسليم المكافأة'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ) : !loading ? (
          <Card padding="lg" className="text-center">
            <IconTile icon={ChartBarIcon} tone="neutral" size="lg" className="mb-4" />
            <h3 className="text-lg font-bold text-gray-900 mb-2">
              لا يوجد خدام بمواظبة 4 أسابيع متتالية حالياً
            </h3>
            <p className="text-gray-600 mb-4">
              سيظهر الخدام هنا عندما يحافظون على الحضور لمدة 4 أسابيع متتالية
            </p>
            <Button className="mt-4" onClick={() => fetchConsecutiveAttendance()}>
              إعادة المحاولة
            </Button>
          </Card>
        ) : null}
      </main>
    </div>
  )
}

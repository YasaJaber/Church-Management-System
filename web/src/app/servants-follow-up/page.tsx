'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect } from 'react'
import { EnhancedStorage } from '@/utils/storage'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { API_BASE_URL } from '@/services/api'
import { ButtonLoader, PageLoader } from '@/components/ui/Loader'
import {
  ChartBarIcon,
  ChatBubbleLeftRightIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  LightBulbIcon,
  PhoneIcon,
  UserGroupIcon,
} from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Card, { StatCard, IconText, EmptyState } from '@/components/ui/Card'

interface ServantFollowUp {
  _id: string
  name: string
  phone: string
  lastAbsenceDate: string
  lastPresentDate: string | null
  status: string
}

interface ServantStats {
  totalServants: number
  presentToday: number
  attendanceRate: number
  averageAttendance: number
}

export default function ServantsFollowUpPage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()
  
  const [servantsNeedingFollowUp, setServantsNeedingFollowUp] = useState<ServantFollowUp[]>([])
  const [servantStats, setServantStats] = useState<ServantStats>({
    totalServants: 0,
    presentToday: 0,
    attendanceRate: 0,
    averageAttendance: 0
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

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
      
      fetchData()
    }
  }, [isAuthenticated, isLoading, router, user])

  const fetchData = async () => {
    try {
      setLoading(true)
      setError('')
      
      const token = EnhancedStorage.getAuthToken()
      
      // جلب الإحصائيات العامة للخدام
      const statsResponse = await fetch(`${API_BASE_URL}/servants/statistics/general`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      
      if (statsResponse.ok) {
        const statsData = await statsResponse.json()
        if (statsData.success) {
          setServantStats(statsData.data)
        }
      }
      
      // جلب الخدام الذين يحتاجون متابعة
      const followUpResponse = await fetch(`${API_BASE_URL}/servants/statistics/follow-up`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      
      if (!followUpResponse.ok) {
        throw new Error('فشل في جلب بيانات الخدام')
      }
      
      const followUpData = await followUpResponse.json()
      
      if (followUpData.success) {
        setServantsNeedingFollowUp(followUpData.data || [])
      } else {
        setError(followUpData.error || 'حدث خطأ في جلب البيانات')
      }
    } catch (error: unknown) {
      console.error('Error fetching servants data:', error)
      setError((error as Error).message || 'حدث خطأ في جلب البيانات')
    } finally {
      setLoading(false)
    }
  }

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'لم يحضر مطلقاً'
    return new Date(dateString).toLocaleDateString('ar-EG', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    })
  }

  const formatPhoneNumber = (phone: string) => {
    // تنسيق رقم الهاتف للعرض
    if (!phone) return ''
    return phone.replace(/(\d{4})(\d{3})(\d{4})/, '$1 $2 $3')
  }

  const handleCallServant = (phone: string) => {
    if (phone) {
      window.open(`tel:${phone}`, '_self')
    }
  }

  const handleWhatsApp = (phone: string) => {
    if (phone) {
      // Clean phone number and add Egypt country code +20
      const cleanPhone = phone.replace(/[^0-9]/g, '')
      const phoneWithCountryCode = '+20' + cleanPhone
      window.open(`https://wa.me/${phoneWithCountryCode}`, '_blank')
    }
  }

  const handleFollowUpComplete = async (servantId: string, servantName: string) => {
    try {
      const token = EnhancedStorage.getAuthToken()
      
      const response = await fetch(`${API_BASE_URL}/servants/follow-up/complete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          servantId,
          notes: `تم افتقاد ${servantName}`
        })
      })

      if (response.ok) {
        // Remove servant from the list immediately
        setServantsNeedingFollowUp(prev => 
          prev.filter(servant => servant._id !== servantId)
        )
        
        // Show success message
        alert(`تم تسجيل افتقاد ${servantName} بنجاح`)
      } else {
        alert('حدث خطأ في تسجيل الافتقاد')
      }
    } catch (error) {
      console.error('Error completing follow-up:', error)
      alert('حدث خطأ في تسجيل الافتقاد')
    }
  }

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'absent':
        return { label: 'غائب', color: 'bg-red-100 text-red-800' }
      case 'no_record':
        return { label: 'لا يوجد سجل', color: 'bg-amber-100 text-amber-800' }
      default:
        return { label: 'يحتاج متابعة', color: 'bg-amber-100 text-amber-800' }
    }
  }

  if (loading) {
    return <PageLoader message="جاري تحميل بيانات متابعة الخدام..." />
  }

  return (
    <div className="min-h-screen bg-gray-50" dir="rtl">
      <PageHeader title="متابعة الخدام" subtitle="الخدام الذين غابوا في آخر جمعة ويحتاجون للافتقاد" icon={PhoneIcon} />

      <main className="page-main">

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-xl mb-6 text-right">
          {error}
        </div>
      )}

      {/* إحصائيات عامة */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 mb-8">
        <StatCard icon={UserGroupIcon} tone="primary" label="إجمالي الخدام" value={servantStats.totalServants} />

        <StatCard icon={CheckCircleIcon} tone="success" label="الحاضرون اليوم" value={servantStats.presentToday} />

        <StatCard icon={ChartBarIcon} tone="primary" label="معدل الحضور" value={<>{servantStats.attendanceRate}%</>} />

        <StatCard icon={ExclamationTriangleIcon} tone="danger" label="يحتاجون متابعة" value={servantsNeedingFollowUp.length} />
      </div>

      {/* تحديث البيانات */}
      <Card padding="sm" className="mb-6">
        <div className="flex justify-between items-center">
          <Button onClick={fetchData} disabled={loading}>
            {loading ? <ButtonLoader>جاري التحديث...</ButtonLoader> : 'تحديث البيانات'}
          </Button>
          <div className="text-sm text-gray-600">
            آخر تحديث: {new Date().toLocaleTimeString('ar-EG')}
          </div>
        </div>
      </Card>

      {/* قائمة الخدام الذين يحتاجون متابعة */}
      <Card padding="none" className="overflow-hidden">
        <div className="px-6 py-4 bg-gray-50 border-b">
          <h2 className="text-xl font-bold text-gray-900 text-right">الخدام المحتاجين افتقاد</h2>
          <p className="text-sm text-gray-600 text-right mt-1">الخدام الذين غابوا في آخر يوم جمعة</p>
        </div>

        {servantsNeedingFollowUp.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                    اسم الخادم
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                    رقم الهاتف
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                    تاريخ الغياب
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                    آخر حضور
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                    الحالة
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                    الإجراءات
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {servantsNeedingFollowUp.map((servant) => {
                  const statusInfo = getStatusLabel(servant.status)
                  
                  return (
                    <tr key={servant._id} className="hover:bg-gray-50">
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <div className="text-sm font-medium text-gray-900">
                          {servant.name}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <div className="text-sm text-gray-900" dir="ltr">
                          {formatPhoneNumber(servant.phone)}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <div className="text-sm text-gray-900">
                          {formatDate(servant.lastAbsenceDate)}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <div className="text-sm text-gray-900">
                          {formatDate(servant.lastPresentDate)}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <span className={`inline-flex px-3 py-1 text-xs font-semibold rounded-full ${statusInfo.color}`}>
                          {statusInfo.label}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right">
                        <div className="flex items-center gap-2 justify-end">
                          <Button variant="success" size="sm" icon={PhoneIcon} onClick={() => handleCallServant(servant.phone)}>اتصال</Button>
                          <Button variant="soft" size="sm" icon={ChatBubbleLeftRightIcon} onClick={() => handleWhatsApp(servant.phone)}>واتساب</Button>
                          <Button size="sm" icon={CheckCircleIcon} onClick={() => handleFollowUpComplete(servant._id, servant.name)}>تم الافتقاد</Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={CheckCircleIcon} tone="success" title="ممتاز! لا يوجد خدام محتاجين افتقاد">جميع الخدام حضروا في آخر جمعة</EmptyState>
        )}
      </Card>

      {/* نصائح للافتقاد */}
      {servantsNeedingFollowUp.length > 0 && (
        <div className="bg-primary-50 p-6 rounded-xl border border-primary-200 mt-8">
          <h3 className="text-lg font-bold text-primary-900 mb-4 text-right">نصائح للافتقاد</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-primary-800">
            <div>
              <h4 className="font-medium mb-2"><IconText icon={PhoneIcon}>عند الاتصال:</IconText></h4>
              <ul className="space-y-1 text-right">
                <li>• اسأل عن أحواله وظروفه الشخصية</li>
                <li>• تأكد من عدم وجود مشاكل أو صعوبات</li>
                <li>• ذكّره بأهمية دوره في الخدمة</li>
                <li>• اعرض المساعدة إذا كان يحتاجها</li>
              </ul>
            </div>
            <div>
              <h4 className="font-medium mb-2"><IconText icon={ChatBubbleLeftRightIcon}>رسائل واتساب:</IconText></h4>
              <ul className="space-y-1 text-right">
                <li>• ابدأ بالسلام والاطمئنان</li>
                <li>• لا تظهر اللوم أو العتاب</li>
                <li>• اظهر الاشتياق لوجوده في الخدمة</li>
                <li>• تأكد من حضوره الجمعة القادمة</li>
              </ul>
            </div>
          </div>
          <div className="mt-4 text-center">
            <p className="text-primary-800 text-sm"><IconText icon={LightBulbIcon}>بعد الافتقاد، اضغط &quot;تم الافتقاد&quot; لإزالة الخادم من القائمة</IconText></p>
          </div>
        </div>
      )}
      </main>
    </div>
  )
}

'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect, useCallback } from 'react'
import { EnhancedStorage } from '@/utils/storage'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { API_BASE_URL } from '@/services/api'
import {
  AttendanceTrendLineChart,
  DailyAttendanceRateChart,
  ClassComparisonBarChart,
  AttendanceDistributionChart,
  WeeklyComparisonChart,
} from '@/components/AdvancedCharts'
import { PageLoader } from '@/components/ui/Loader'
import {
  ArrowDownIcon,
  ArrowTrendingUpIcon,
  ArrowUpIcon,
  CalendarDaysIcon,
  ChartBarIcon,
  ChartPieIcon,
  CheckCircleIcon,
  MinusIcon,
  ScaleIcon,
  TableCellsIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Card, { StatCard, SectionTitle, EmptyState } from '@/components/ui/Card'

console.log('🚀 Advanced Statistics API URL:', API_BASE_URL)

interface AttendanceTrend {
  date: string
  present: number
  absent: number
  total: number
}

interface ClassComparison {
  classId: string
  className: string
  category: string
  totalChildren: number
  totalSessions: number
  presentCount: number
  absentCount: number
  attendanceRate: number
  avgAttendancePerSession: number
}

interface ClassItem {
  _id: string
  name: string
  grade?: string
}

const tabs = [
  { id: 'trends', label: 'منحنى الاتجاهات', icon: ArrowTrendingUpIcon },
  { id: 'daily', label: 'التحليل اليومي', icon: CalendarDaysIcon },
  { id: 'weekly', label: 'المقارنة الأسبوعية', icon: ChartBarIcon },
  { id: 'comparison', label: 'مقارنة الفصول', icon: ScaleIcon },
  { id: 'distribution', label: 'التوزيع الإجمالي', icon: ChartPieIcon },
  { id: 'table', label: 'جدول المقارنة اليومية', icon: TableCellsIcon },
] as const

export default function AdvancedStatisticsPage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()
  
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('trends')
  const [selectedPeriod, setSelectedPeriod] = useState('month')
  const [selectedClass, setSelectedClass] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  
  // بيانات الإحصائيات
  const [trendsData, setTrendsData] = useState<AttendanceTrend[]>([])
  const [classComparison, setClassComparison] = useState<ClassComparison[]>([])
  const [availableClasses, setAvailableClasses] = useState<ClassItem[]>([])

  const fetchAvailableClasses = async () => {
    try {
      const token = EnhancedStorage.getAuthToken()
      const response = await fetch(`${API_BASE_URL}/classes`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      const data = await response.json()
      if (data.success) {
        setAvailableClasses(data.data)
      }
    } catch (error) {
      console.error('Error fetching classes:', error)
    }
  }

  const fetchStatistics = useCallback(async () => {
    try {
      setLoading(true)
      const token = EnhancedStorage.getAuthToken()
      
      console.log('🔍 Fetching statistics for tab:', activeTab)
      console.log('📊 Parameters:', { selectedPeriod, selectedClass, startDate, endDate })
      
      const params = new URLSearchParams({
        period: selectedPeriod,
        ...(selectedClass && { classId: selectedClass }),
        ...(startDate && { startDate }),
        ...(endDate && { endDate })
      })

      if (activeTab === 'trends' || activeTab === 'weekly' || activeTab === 'daily') {
        console.log('📈 Fetching trends...')
        const response = await fetch(`${API_BASE_URL}/advanced-statistics/attendance-trends?${params}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        })
        const data = await response.json()
        console.log('📈 Trends response:', data)
        if (data.success) {
          setTrendsData(data.data.trends)
        } else {
          console.error('❌ Trends error:', data.error)
        }
      }

      if (activeTab === 'comparison' && (user?.role === 'admin' || user?.role === 'serviceLeader')) {
        console.log('⚖️ Fetching comparison...')
        const response = await fetch(`${API_BASE_URL}/advanced-statistics/class-comparison?${params}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        })
        const data = await response.json()
        console.log('⚖️ Comparison response:', data)
        if (data.success) {
          setClassComparison(data.data.classComparisons)
        } else {
          console.error('❌ Comparison error:', data.error)
        }
      }

    } catch (error) {
      console.error('❌ Error fetching statistics:', error)
    } finally {
      setLoading(false)
    }
  }, [activeTab, selectedPeriod, selectedClass, startDate, endDate, user])

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login')
      return
    }
    
    if (isAuthenticated && user) {
      fetchAvailableClasses()
      
      // للمدرسين، نحط الفصل المخصص لهم تلقائياً
      if ((user.role === 'classTeacher' || user.role === 'servant') && user.assignedClass) {
        setSelectedClass(user.assignedClass._id)
      }
      
    }
  }, [isAuthenticated, isLoading, router, user])

  useEffect(() => {
    if (isAuthenticated && user) {
      if ((user.role === 'classTeacher' || user.role === 'servant') && selectedClass !== user.assignedClass?._id) {
        if (!user.assignedClass) setLoading(false)
        return
      }
      fetchStatistics()
    }
  }, [selectedPeriod, selectedClass, startDate, endDate, activeTab, isAuthenticated, fetchStatistics])

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('ar-EG', {
      day: '2-digit',
      month: '2-digit'
    })
  }

  const getAttendanceRateColor = (rate: number) => {
    if (rate >= 80) return 'bg-green-100 text-green-800'
    if (rate >= 60) return 'bg-amber-100 text-amber-800'
    return 'bg-red-100 text-red-800'
  }

  if (loading || isLoading) {
    return <PageLoader message="جاري تحميل الإحصائيات المتقدمة..." />
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-600">يرجى تسجيل الدخول أولاً</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50" dir="rtl">
      <PageHeader
        title="الإحصائيات المتقدمة والتحليلات البيانية"
        subtitle={user?.role === 'admin' || user?.role === 'serviceLeader'
          ? 'رسوم بيانية تفاعلية ومقارنات شاملة مع تحليل الاتجاهات'
          : 'رسوم بيانية وتحليلات مفصلة لفصلك'}
        icon={ChartPieIcon}
      />

      <main className="page-main">

        {/* Filters */}
        <Card className="mb-8">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">الفترة الزمنية</label>
              <select
                value={selectedPeriod}
                onChange={(e) => setSelectedPeriod(e.target.value)}
                className="input-field"
                title="اختر الفترة الزمنية"
              >
                <option value="week">أسبوع</option>
                <option value="month">شهر</option>
                <option value="quarter">ربع سنة</option>
                <option value="year">سنة</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">الفصل</label>
              {(user?.role === 'admin' || user?.role === 'serviceLeader') ? (
                <select
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                  className="input-field"
                  title="اختر الفصل"
                >
                  <option value="">جميع الفصول</option>
                  {availableClasses.map((classItem) => (
                    <option key={classItem._id} value={classItem._id}>
                      {classItem.name}{classItem.grade ? ` (${classItem.grade})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="w-full px-3 py-2 border border-gray-300 rounded-xl bg-gray-50">
                  {availableClasses.find(c => c._id === selectedClass)?.name || 'فصلك'}
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">من تاريخ</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="input-field"
                title="تاريخ البداية"
                placeholder="اختر تاريخ البداية"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">إلى تاريخ</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="input-field"
                title="تاريخ النهاية"
                placeholder="اختر تاريخ النهاية"
              />
            </div>
          </div>
        </Card>

        {/* Tabs */}
        <Card padding="none" className="mb-8">
          <div className="border-b border-gray-200">
            <nav className="-mb-px flex gap-6 overflow-x-auto px-5 sm:px-6">
              {tabs.filter(tab => tab.id !== 'comparison' || user?.role === 'admin' || user?.role === 'serviceLeader').map(({ id, label, icon: TabIcon }) => (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  aria-current={activeTab === id ? 'page' : undefined}
                  className={`inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-1 py-4 text-sm font-medium transition-colors ${
                    activeTab === id
                      ? 'border-gold-500 text-primary-700'
                      : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
                  }`}
                >
                  <TabIcon className="h-5 w-5" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </nav>
          </div>

          {/* Tab Content */}
          <div className="p-6">
            {/* منحنى الاتجاهات */}
            {activeTab === 'trends' && (
              <div>
                <SectionTitle icon={ArrowTrendingUpIcon} className="mb-2">منحنى الحضور والغياب عبر الوقت</SectionTitle>
                <p className="text-gray-600 mb-6">
                  رسم بياني خطي يوضح الاتجاهات والأنماط في الحضور والغياب
                </p>
                
                {trendsData.length > 0 ? (
                  <div className="space-y-8">
                    {/* Chart */}
                    <Card>
                      <AttendanceTrendLineChart data={trendsData} />
                    </Card>

                    {/* Summary Stats */}
                    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                      <StatCard icon={CheckCircleIcon} tone="success" label="إجمالي الحاضرين" value={<>{trendsData.reduce((sum, item) => sum + item.present, 0)}</>} />
                      
                      <StatCard icon={XCircleIcon} tone="danger" label="إجمالي الغائبين" value={<>{trendsData.reduce((sum, item) => sum + item.absent, 0)}</>} />
                      
                      <StatCard icon={CalendarDaysIcon} tone="primary" label="عدد الأيام" value={<>{trendsData.length}</>} />
                      
                      <StatCard icon={ChartBarIcon} tone="primary" label="متوسط معدل الحضور" value={<>{trendsData.length > 0 ? 
                                Math.round((trendsData.reduce((sum, item) => 
                                  sum + (item.total > 0 ? (item.present / item.total) * 100 : 0), 0
                                ) / trendsData.length) * 100) / 100 : 0}%</>} />
                    </div>
                  </div>
                ) : (
                  <EmptyState icon={ChartBarIcon} title="لا توجد بيانات للفترة المحددة">جرب تغيير الفترة الزمنية أو الفصل المحدد</EmptyState>
                )}
              </div>
            )}

            {/* التحليل اليومي */}
            {activeTab === 'daily' && (
              <div>
                <SectionTitle icon={CalendarDaysIcon} className="mb-2">معدل الحضور اليومي</SectionTitle>
                <p className="text-gray-600 mb-6">
                  رسم بياني يوضح معدل الحضور بالنسبة المئوية لكل يوم
                </p>
                
                {trendsData.length > 0 ? (
                  <div className="space-y-6">
                    <Card>
                      <DailyAttendanceRateChart data={trendsData} />
                    </Card>
                  </div>
                ) : (
                  <EmptyState icon={CalendarDaysIcon} title="لا توجد بيانات للفترة المحددة" />
                )}
              </div>
            )}

            {/* المقارنة الأسبوعية */}
            {activeTab === 'weekly' && (
              <div>
                <SectionTitle icon={ChartBarIcon} className="mb-2">المقارنة الأسبوعية</SectionTitle>
                <p className="text-gray-600 mb-6">
                  مقارنة متوسطات الحضور والغياب بين الأسابيع المختلفة
                </p>
                
                {trendsData.length > 0 ? (
                  <div className="space-y-6">
                    <Card>
                      <WeeklyComparisonChart data={trendsData} />
                    </Card>
                  </div>
                ) : (
                  <EmptyState icon={ChartBarIcon} title="لا توجد بيانات للفترة المحددة" />
                )}
              </div>
            )}

            {/* مقارنة الفصول */}
            {activeTab === 'comparison' && (user?.role === 'admin' || user?.role === 'serviceLeader') && (
              <div>
                <SectionTitle icon={ScaleIcon} className="mb-2">مقارنة معدلات الحضور بين الفصول</SectionTitle>
                <p className="text-gray-600 mb-6">
                  رسم بياني شريطي يوضح معدل الحضور لكل فصل
                </p>
                
                {classComparison.length > 0 ? (
                  <div className="space-y-6">
                    <Card>
                      <ClassComparisonBarChart 
                        data={classComparison.map(item => ({
                          className: item.className,
                          attendanceRate: item.attendanceRate,
                          presentCount: item.presentCount,
                          absentCount: item.absentCount,
                        }))} 
                      />
                    </Card>

                    {/* Summary Stats */}
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                      <div className="bg-primary-50 border border-primary-200 rounded-xl p-6">
                        <div className="text-2xl font-bold text-primary-600">
                          {classComparison.length}
                        </div>
                        <div className="text-sm text-primary-700">عدد الفصول</div>
                      </div>
                      
                      <div className="bg-green-50 border border-green-200 rounded-xl p-6">
                        <div className="text-2xl font-bold text-green-600">
                          {Math.round((classComparison.reduce((sum, item) => sum + item.attendanceRate, 0) / Math.max(classComparison.length, 1)) * 100) / 100}%
                        </div>
                        <div className="text-sm text-green-700">متوسط معدل الحضور</div>
                      </div>
                      
                      <div className="bg-primary-50 border border-primary-200 rounded-xl p-6">
                        <div className="text-2xl font-bold text-primary-600">
                          {classComparison.reduce((sum, item) => sum + item.presentCount, 0)}
                        </div>
                        <div className="text-sm text-primary-700">إجمالي الحضور</div>
                      </div>

                      <div className="bg-amber-50 border border-amber-200 rounded-xl p-6">
                        <div className="text-2xl font-bold text-amber-600">
                          {classComparison.reduce((sum, item) => sum + item.totalChildren, 0)}
                        </div>
                        <div className="text-sm text-amber-700">إجمالي الأطفال</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <EmptyState icon={ScaleIcon} title="لا توجد بيانات للمقارنة" />
                )}
              </div>
            )}

            {/* التوزيع الإجمالي */}
            {activeTab === 'distribution' && (
              <div>
                <SectionTitle icon={ChartPieIcon} className="mb-2">التوزيع الإجمالي للحضور والغياب</SectionTitle>
                <p className="text-gray-600 mb-6">
                  رسم دائري يوضح نسبة الحضور والغياب من الإجمالي
                </p>
                
                {trendsData.length > 0 ? (
                  <div className="space-y-6">
                    <Card className="flex justify-center">
                      <AttendanceDistributionChart data={trendsData} />
                    </Card>
                  </div>
                ) : (
                  <EmptyState icon={ChartPieIcon} title="لا توجد بيانات للفترة المحددة" />
                )}
              </div>
            )}

            {/* جدول المقارنة اليومية */}
            {activeTab === 'table' && (
              <div>
                <SectionTitle icon={TableCellsIcon} className="mb-2">جدول المقارنة اليومية للحضور والغياب</SectionTitle>
                <p className="text-gray-600 mb-6">
                  عرض تفصيلي لكل يوم مع إمكانية المقارنة المباشرة بين الأيام
                </p>
                
                {trendsData.length > 0 ? (
                  <div className="space-y-6">
                    {/* Summary Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      <div className="bg-primary-50 border border-primary-200 rounded-xl p-4">
                        <div className="text-sm text-primary-700 mb-1">عدد الأيام</div>
                        <div className="text-2xl font-bold text-primary-600">{trendsData.length}</div>
                      </div>
                      
                      <div className="bg-green-50 border border-green-200 rounded-xl p-4">
                        <div className="text-sm text-green-700 mb-1">أعلى حضور في يوم</div>
                        <div className="text-2xl font-bold text-green-600">
                          {Math.max(...trendsData.map(d => d.present))}
                        </div>
                      </div>
                      
                      <div className="bg-red-50 border border-red-200 rounded-xl p-4">
                        <div className="text-sm text-red-700 mb-1">أعلى غياب في يوم</div>
                        <div className="text-2xl font-bold text-red-600">
                          {Math.max(...trendsData.map(d => d.absent))}
                        </div>
                      </div>
                      
                      <div className="bg-primary-50 border border-primary-200 rounded-xl p-4">
                        <div className="text-sm text-primary-700 mb-1">متوسط الحضور يومياً</div>
                        <div className="text-2xl font-bold text-primary-600">
                          {Math.round(trendsData.reduce((sum, d) => sum + d.present, 0) / trendsData.length)}
                        </div>
                      </div>
                    </div>

                    {/* Detailed Table */}
                    <Card padding="none" className="overflow-hidden">
                      <div className="border-b border-gray-200 px-5 py-4 sm:px-6">
                        <SectionTitle icon={TableCellsIcon}>تفاصيل الحضور اليومي</SectionTitle>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-gray-200">
                          <thead className="bg-gray-50">
                            <tr>
                              <th className="px-6 py-4 text-right text-xs font-bold text-gray-700">
                                #
                              </th>
                              <th className="px-6 py-4 text-right text-xs font-bold text-gray-700">
                                التاريخ
                              </th>
                              <th className="px-6 py-4 text-right text-xs font-bold text-gray-700">
                                اليوم
                              </th>
                              <th className="px-6 py-4 text-right text-xs font-bold text-gray-700 bg-green-50">
                                الحاضرون
                              </th>
                              <th className="px-6 py-4 text-right text-xs font-bold text-gray-700 bg-red-50">
                                الغائبون
                              </th>
                              <th className="px-6 py-4 text-right text-xs font-bold text-gray-700">
                                الإجمالي
                              </th>
                              <th className="px-6 py-4 text-right text-xs font-bold text-gray-700 bg-primary-50">
                                معدل الحضور
                              </th>
                              <th className="px-6 py-4 text-right text-xs font-bold text-gray-700">
                                الفرق عن المتوسط
                              </th>
                            </tr>
                          </thead>
                          <tbody className="bg-white divide-y divide-gray-200">
                            {trendsData.map((item, index) => {
                              const attendanceRate = item.total > 0 ? Math.round((item.present / item.total) * 100) : 0
                              const avgPresent = Math.round(trendsData.reduce((sum, d) => sum + d.present, 0) / trendsData.length)
                              const diff = item.present - avgPresent
                              const date = new Date(item.date)
                              const dayName = date.toLocaleDateString('ar-EG', { weekday: 'long' })
                              
                              return (
                                <tr 
                                  key={item.date} 
                                  className={`${index % 2 === 0 ? 'bg-white' : 'bg-gray-50'} hover:bg-primary-50 transition-all duration-200`}
                                >
                                  <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-gray-500">
                                    {index + 1}
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                                    {date.toLocaleDateString('ar-EG', { 
                                      year: 'numeric',
                                      month: 'long',
                                      day: 'numeric'
                                    })}
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                                    <span className="inline-flex px-2 py-1 text-xs font-medium rounded-full bg-primary-100 text-primary-800">
                                      {dayName}
                                    </span>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-green-600 bg-green-50">
                                    <div className="flex items-center">
                                      <CheckCircleIcon className="ml-2 h-5 w-5" aria-hidden="true" />
                                      <span className="text-lg">{item.present}</span>
                                    </div>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-red-600 bg-red-50">
                                    <div className="flex items-center">
                                      <XCircleIcon className="ml-2 h-5 w-5" aria-hidden="true" />
                                      <span className="text-lg">{item.absent}</span>
                                    </div>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-gray-700">
                                    {item.total}
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap bg-primary-50">
                                    <div className="flex items-center space-x-2 space-x-reverse">
                                      <div className="flex-1">
                                        <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                                          <div 
                                            className={`h-full ${
                                              attendanceRate >= 80 ? 'bg-green-500' :
                                              attendanceRate >= 60 ? 'bg-amber-500' : 'bg-red-500'
                                            }`}
                                            style={{ width: `${attendanceRate}%` }}
                                          ></div>
                                        </div>
                                      </div>
                                      <span className={`inline-flex px-3 py-1 text-xs font-bold rounded-full ${
                                        attendanceRate >= 80 ? 'bg-green-100 text-green-800' :
                                        attendanceRate >= 60 ? 'bg-amber-100 text-amber-800' : 
                                        'bg-red-100 text-red-800'
                                      }`}>
                                        {attendanceRate}%
                                      </span>
                                    </div>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold">
                                    {diff > 0 ? (
                                      <span className="inline-flex items-center px-2 py-1 rounded-full bg-green-100 text-green-800">
                                        <ArrowUpIcon className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
                                        +{diff}
                                      </span>
                                    ) : diff < 0 ? (
                                      <span className="inline-flex items-center px-2 py-1 rounded-full bg-red-100 text-red-800">
                                        <ArrowDownIcon className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
                                        {diff}
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center px-2 py-1 rounded-full bg-gray-100 text-gray-800">
                                        <MinusIcon className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
                                        0
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                          <tfoot className="bg-primary-50">
                            <tr>
                              <td colSpan={3} className="px-6 py-4 text-sm font-bold text-gray-700">
                                الإجمالي الكلي
                              </td>
                              <td className="px-6 py-4 text-sm font-bold text-green-700 bg-green-100">
                                {trendsData.reduce((sum, item) => sum + item.present, 0)}
                              </td>
                              <td className="px-6 py-4 text-sm font-bold text-red-700 bg-red-100">
                                {trendsData.reduce((sum, item) => sum + item.absent, 0)}
                              </td>
                              <td className="px-6 py-4 text-sm font-bold text-gray-700">
                                {trendsData.reduce((sum, item) => sum + item.total, 0)}
                              </td>
                              <td className="px-6 py-4 text-sm font-bold text-primary-700 bg-primary-100">
                                {trendsData.length > 0 ? 
                                  Math.round((trendsData.reduce((sum, item) => 
                                    sum + (item.total > 0 ? (item.present / item.total) * 100 : 0), 0
                                  ) / trendsData.length) * 100) / 100 : 0}%
                              </td>
                              <td className="px-6 py-4"></td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </Card>

                    {/* Statistics Summary */}
                    <div className="rounded-2xl bg-primary-50 p-5 sm:p-6">
                      <SectionTitle icon={ArrowTrendingUpIcon} className="mb-4">ملخص الإحصائيات</SectionTitle>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                        <Card padding="sm">
                          <div className="text-gray-600 mb-1">أفضل يوم حضور</div>
                          <div className="font-bold text-green-600 text-lg">
                            {(() => {
                              const bestDay = trendsData.reduce((best, current) => 
                                current.present > best.present ? current : best
                              , trendsData[0])
                              return new Date(bestDay.date).toLocaleDateString('ar-EG', { 
                                weekday: 'short', 
                                day: 'numeric',
                                month: 'short'
                              })
                            })()}
                          </div>
                          <div className="text-xs text-gray-500 mt-1">
                            {Math.max(...trendsData.map(d => d.present))} حاضر
                          </div>
                        </Card>
                        
                        <Card padding="sm">
                          <div className="text-gray-600 mb-1">أسوأ يوم حضور</div>
                          <div className="font-bold text-red-600 text-lg">
                            {(() => {
                              const worstDay = trendsData.reduce((worst, current) => 
                                current.present < worst.present ? current : worst
                              , trendsData[0])
                              return new Date(worstDay.date).toLocaleDateString('ar-EG', { 
                                weekday: 'short', 
                                day: 'numeric',
                                month: 'short'
                              })
                            })()}
                          </div>
                          <div className="text-xs text-gray-500 mt-1">
                            {Math.min(...trendsData.map(d => d.present))} حاضر
                          </div>
                        </Card>
                        
                        <Card padding="sm">
                          <div className="text-gray-600 mb-1">الفرق بين الأفضل والأسوأ</div>
                          <div className="font-bold text-primary-600 text-lg">
                            {Math.max(...trendsData.map(d => d.present)) - Math.min(...trendsData.map(d => d.present))}
                          </div>
                          <div className="text-xs text-gray-500 mt-1">
                            تفاوت في الحضور
                          </div>
                        </Card>
                      </div>
                    </div>
                  </div>
                ) : (
                  <EmptyState icon={TableCellsIcon} title="لا توجد بيانات للفترة المحددة">جرب تغيير الفترة الزمنية أو الفصل المحدد</EmptyState>
                )}
              </div>
            )}
          </div>
        </Card>
      </main>
    </div>
  )
}

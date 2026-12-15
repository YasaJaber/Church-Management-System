'use client'

export const dynamic = 'force-dynamic'




import { useState, useEffect } from 'react'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { api } from '@/services/api'
import PageBackButton from '@/components/ui/PageBackButton'
import useSWR from 'swr'

interface AttendanceStats {
  totalChildren: number
  presentToday: number
  absentToday: number
  attendanceRate: number
  date: string
  weeklyStats: WeeklyData[]
  classStats: ClassStats[]
  classes: { _id: string; name: string }[]
  consecutiveAbsent?: any[]
}

interface ClassStats {
  className: string
  totalChildren: number
  presentToday: number
  attendanceRate: number
}

interface WeeklyData {
  date: string
  present: number
  total: number
  rate: number
}

export default function StatisticsPage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()
  
  const [selectedDate, setSelectedDate] = useState('')
  const [selectedClass, setSelectedClass] = useState('')
  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.push('/login')
  }, [isAuthenticated, isLoading, router])

  const { data: stats, error, mutate } = useSWR<AttendanceStats>(
    isAuthenticated && user ? ['attendance-summary', user._id, user.role, user.assignedClass?._id, selectedDate, selectedClass] : null,
    async () => (await api.get('/statistics/summary', {
      params: { date: selectedDate || undefined, classId: selectedClass || undefined }
    })).data.data,
    { shouldRetryOnError: false, revalidateOnMount: true, dedupingInterval: 0 }
  )

  if (error) return <div className="p-6 text-center" role="alert">تعذر تحميل الإحصائيات. <button onClick={() => mutate()}>إعادة المحاولة</button></div>
  if (!stats) {
    return (
      <div className="flex justify-center items-center min-h-screen bg-gray-50 dark:bg-gray-900">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary-600"></div>
      </div>
    )
  }

  const { weeklyStats: weeklyData, classStats } = stats
  return (
    <div className="p-6" dir="rtl">
      <div className="mb-6">
        <PageBackButton className="mb-3" />
        <h1 className="text-3xl font-bold text-gray-900 text-right">الإحصائيات</h1>
        <p className="text-gray-600 text-right mt-2">تقارير الحضور والإحصائيات العامة</p>
      </div>

      {/* Date and Class Selection */}
      <div className="bg-white p-6 rounded-lg shadow mb-8">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2 text-right">
              اختر التاريخ
            </label>
            <input
              type="date"
              value={selectedDate || stats.date}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="border border-gray-300 rounded-lg px-3 py-2 text-right w-full"
              title="اختر التاريخ"
              placeholder="اختر التاريخ"
            />
          </div>
          
          {/* اختيار الفصل - لأمين الخدمة والأدمن فقط */}
          {(user?.role === 'admin' || user?.role === 'serviceLeader') && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2 text-right">
                اختر الفصل
              </label>
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="border border-gray-300 rounded-lg px-3 py-2 text-right w-full"
              >
                <option value="">جميع الفصول</option>
                {stats.classes.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select>
            </div>
          )}
          
          {/* عرض اسم الفصل لمدرسي الفصول */}
          {(user?.role === 'classTeacher' || user?.role === 'servant') && user?.assignedClass && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2 text-right">
                الفصل المخصص
              </label>
              <div className="border border-gray-300 rounded-lg px-3 py-2 bg-gray-50 text-right">
                {user.assignedClass.name}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Overall Statistics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <div className="bg-white p-6 rounded-lg shadow">
          <div className="text-center">
            <div className="w-12 h-12 bg-blue-500 rounded-lg flex items-center justify-center mx-auto mb-4">
              <span className="text-white text-xl">👥</span>
            </div>
            <div className="text-2xl font-bold text-gray-900">{stats.totalChildren}</div>
            <div className="text-sm text-gray-600">إجمالي الأطفال</div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg shadow">
          <div className="text-center">
            <div className="w-12 h-12 bg-green-500 rounded-lg flex items-center justify-center mx-auto mb-4">
              <span className="text-white text-xl">✅</span>
            </div>
            <div className="text-2xl font-bold text-gray-900">{stats.presentToday}</div>
            <div className="text-sm text-gray-600">الحاضرون اليوم</div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg shadow">
          <div className="text-center">
            <div className="w-12 h-12 bg-red-500 rounded-lg flex items-center justify-center mx-auto mb-4">
              <span className="text-white text-xl">❌</span>
            </div>
            <div className="text-2xl font-bold text-gray-900">{stats.absentToday}</div>
            <div className="text-sm text-gray-600">الغائبون اليوم</div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-lg shadow">
          <div className="text-center">
            <div className="w-12 h-12 bg-purple-500 rounded-lg flex items-center justify-center mx-auto mb-4">
              <span className="text-white text-xl">📊</span>
            </div>
            <div className="text-2xl font-bold text-gray-900">{stats.attendanceRate.toFixed(1)}%</div>
            <div className="text-sm text-gray-600">معدل الحضور</div>
          </div>
        </div>
      </div>

      {/* Weekly Attendance Chart */}
      {weeklyData.length > 0 && (
        <div className="bg-white p-6 rounded-lg shadow mb-8">
          <h2 className="text-xl font-bold text-gray-900 mb-4 text-right">الحضور الأسبوعي (آخر 4 جمعات)</h2>
          <div className="flex items-end justify-between gap-4 h-40">
            {weeklyData.map((week, index) => (
              <div key={index} className="flex-1 flex flex-col items-center">
                <div className="text-sm font-medium text-gray-700 mb-2">{week.present}</div>
                <div 
                  className="w-full bg-blue-500 rounded-t-lg min-h-[10px] flex items-end justify-center transition-all duration-300"
                  style={{ height: `${(week.rate / 100) * 120}px` }}
                >
                </div>
                <div className="text-xs text-gray-600 mt-2 text-center">
                  {new Date(week.date).toLocaleDateString('ar-EG', { day: '2-digit', month: '2-digit' })}
                </div>
                <div className="text-xs text-gray-500">{week.rate.toFixed(0)}%</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Consecutive Absent Children */}
      {stats.consecutiveAbsent && stats.consecutiveAbsent.length > 0 && (
        <div className="bg-white p-6 rounded-lg shadow mb-8">
          <h2 className="text-xl font-bold text-gray-900 mb-4 text-right">الأطفال المتغيبون باستمرار</h2>
          <div className="space-y-3">
            {stats.consecutiveAbsent.slice(0, 10).map((child: any, index: number) => (
              <div key={index} className="flex items-center justify-between p-3 bg-red-50 rounded-lg">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-red-500 rounded-full flex items-center justify-center text-white text-sm">
                    {child.consecutiveAbsences || 0}
                  </div>
                  <div>
                    <div className="font-medium text-gray-900">{child.name}</div>
                    <div className="text-sm text-gray-600">{child.className}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-medium text-red-600">
                    {child.consecutiveAbsences || 0} جمعة متتالية
                  </div>
                  <div className="text-xs text-gray-500">
                    آخر حضور: {child.lastAttendance ? new Date(child.lastAttendance).toLocaleDateString('ar-EG') : 'لم يحضر مطلقاً'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Attendance Rate Chart */}
      <div className="bg-white p-6 rounded-lg shadow mb-8">
        <h2 className="text-xl font-bold text-gray-900 mb-4 text-right">معدل الحضور العام</h2>
        <div className="w-full bg-gray-200 rounded-full h-4">
          <div 
            className="bg-green-500 h-4 rounded-full transition-all duration-300"
            style={{ width: `${stats.attendanceRate}%` }}
          ></div>
        </div>
        <div className="flex justify-between mt-2 text-sm text-gray-600">
          <span>0%</span>
          <span className="font-medium">{stats.attendanceRate.toFixed(1)}%</span>
          <span>100%</span>
        </div>
      </div>

      {/* Class Statistics */}
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <div className="px-6 py-4 bg-gray-50 border-b">
          <h2 className="text-xl font-bold text-gray-900 text-right">إحصائيات الفصول</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  اسم الفصل
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  إجمالي الأطفال
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  الحاضرون
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  معدل الحضور
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  التقدم
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {classStats.map((classItem, index) => (
                <tr key={index} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <div className="text-sm font-medium text-gray-900">
                      {classItem.className}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <div className="text-sm text-gray-900">
                      {classItem.totalChildren}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <div className="text-sm text-gray-900">
                      {classItem.presentToday}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                      classItem.attendanceRate >= 80 
                        ? 'bg-green-100 text-green-800' 
                        : classItem.attendanceRate >= 60
                        ? 'bg-yellow-100 text-yellow-800'
                        : 'bg-red-100 text-red-800'
                    }`}>
                      {classItem.attendanceRate.toFixed(1)}%
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <div className="w-full bg-gray-200 rounded-full h-2">
                      <div 
                        className={`h-2 rounded-full transition-all duration-300 ${
                          classItem.attendanceRate >= 80 
                            ? 'bg-green-500' 
                            : classItem.attendanceRate >= 60
                            ? 'bg-yellow-500'
                            : 'bg-red-500'
                        }`}
                        style={{ width: `${classItem.attendanceRate}%` }}
                      ></div>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {classStats.length === 0 && (
          <div className="text-center py-12">
            <p className="text-gray-500">لا توجد بيانات إحصائية متاحة</p>
          </div>
        )}
      </div>

      {/* Summary Cards - لأمين الخدمة فقط */}
      {(user?.role === 'admin' || user?.role === 'serviceLeader') && classStats.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-8">
          <div className="bg-green-50 p-6 rounded-lg border border-green-200">
            <div className="text-center">
              <div className="text-2xl font-bold text-green-600 mb-2">
                {classStats.filter(c => c.attendanceRate >= 80).length}
              </div>
              <div className="text-sm text-green-700">فصول بحضور ممتاز (80%+)</div>
            </div>
          </div>

          <div className="bg-yellow-50 p-6 rounded-lg border border-yellow-200">
            <div className="text-center">
              <div className="text-2xl font-bold text-yellow-600 mb-2">
                {classStats.filter(c => c.attendanceRate >= 60 && c.attendanceRate < 80).length}
              </div>
              <div className="text-sm text-yellow-700">فصول بحضور متوسط (60-80%)</div>
            </div>
          </div>

          <div className="bg-red-50 p-6 rounded-lg border border-red-200">
            <div className="text-center">
              <div className="text-2xl font-bold text-red-600 mb-2">
                {classStats.filter(c => c.attendanceRate < 60).length}
              </div>
              <div className="text-sm text-red-700">فصول تحتاج متابعة (&lt;60%)</div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

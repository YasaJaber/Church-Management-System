'use client'

import { useEffect, useState } from 'react'
import { toast } from 'react-hot-toast'
import ChildAvatar from '@/components/ChildAvatar'
import { SectionLoader } from '@/components/ui/Loader'
import { statisticsAPI } from '@/services/api'
import {
  CalendarDaysIcon,
  ChartBarIcon,
  CheckCircleIcon,
  ClipboardDocumentListIcon,
  ClockIcon,
  TrophyIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline'
import Button from '@/components/ui/Button'
import { IconText } from '@/components/ui/Card'
import Modal from '@/components/ui/Modal'

interface ChildStatistics {
  child: {
    _id: string
    name: string
    class?: { name: string } | null
    parentName?: string
    phone?: string
    notes?: string
  }
  summary: {
    totalRecords: number
    presentCount: number
    absentCount: number
    attendanceRate: number
    currentStreak: number
    currentStreakType: string | null
    maxPresentStreak: number
  }
  dates: {
    presentDates: string[]
    absentDates: string[]
  }
  recentActivity: Array<{
    date: string
    status: string
    dayName: string
  }>
  monthlyBreakdown: Array<{
    month: string
    monthName: string
    present: number
    absent: number
    total: number
    rate: string
  }>
  // The cycle the church counts: four consecutive Fridays from the child's last reset.
  cycle?: CycleInfo | null
  // The same records, grouped by reset cycle instead of by calendar month.
  history?: HistoryGroup[]
}

interface HistoryRecord {
  date: string
  status: string
  notes?: string
}

interface HistoryGroup {
  key: string
  kind: 'cycle' | 'current' | 'before'
  resetDate: string | null
  previousResetDate: string | null
  month: string | null
  firstDate: string
  lastDate: string
  records: HistoryRecord[]
  attended: number
  total: number
  complete: boolean
  giftDelivered: boolean
}

interface CycleFriday {
  date: string
  status: string | null
  elapsed: boolean
  pending: boolean
}

interface CycleInfo {
  weeksPerCycle: number
  resetDate: string | null
  firstFriday: string | null
  lastFriday: string
  today: string
  fridays: CycleFriday[]
  attended: number
  streak: number
  complete: boolean
  remaining: number
  completionDate: string
  giftDate: string
  previous: {
    resetDate: string
    firstFriday: string | null
    lastFriday: string | null
    fridays: Array<{ date: string; status: string | null }>
    attended: number
    complete: boolean
    giftDelivered: boolean
  } | null
}

const formatCycleDate = (date: string) =>
  new Date(date + 'T00:00:00').toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' })

// Arabic counts 1, 2 and 3-10 differently.
const weeksLabel = (count: number) =>
  count === 1 ? 'جمعة واحدة' : count === 2 ? 'جمعتين' : `${count} جمع`

interface Props {
  child: { _id: string; name: string; image?: string | null }
  onClose: () => void
}

/** One child's attendance record. Every role sees this same view. */
export default function ChildStatsModal({ child, onClose }: Props) {
  const [childStats, setChildStats] = useState<ChildStatistics | null>(null)
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [activityFilter, setActivityFilter] = useState<'all' | 'present' | 'absent' | 'late'>('all')

  useEffect(() => {
    let current = true
    setLoading(true)
    setChildStats(null)
    setActivityFilter('all')
    statisticsAPI.getChildStatistics(child._id)
      .then(result => {
        if (!current) return
        if (result.success) setChildStats(result.data)
        else toast.error(result.error || 'فشل في تحميل إحصائيات الطفل')
      })
      .catch(error => {
        console.error('Error loading child statistics:', error)
        if (current) toast.error('حدث خطأ في تحميل الإحصائيات')
      })
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => { current = false }
  }, [child._id, attempt])

  // Filter activities based on selected filter
  const getFilteredActivities = () => {
    if (!childStats?.recentActivity) return []
    
    if (activityFilter === 'all') {
      return childStats.recentActivity
    }
    
    return childStats.recentActivity.filter(activity => activity.status === activityFilter)
  }

  // Get activity statistics for quick filters
  const getActivityStats = () => {
    if (!childStats?.recentActivity) return { present: 0, absent: 0, late: 0, total: 0 }
    
    const activities = childStats.recentActivity
    return {
      present: activities.filter(a => a.status === 'present').length,
      absent: activities.filter(a => a.status === 'absent').length,
      late: activities.filter(a => a.status === 'late').length,
      total: activities.length
    }
  }

  // The records, split by reset cycle: each block is one cycle, not one month.
  const getCycleGroups = () => {
    const groups = childStats?.history || []
    return groups
      .map(group => ({
        ...group,
        visible: activityFilter === 'all'
          ? group.records
          : group.records.filter(activity => activity.status === activityFilter),
      }))
      .filter(group => group.visible.length > 0)
  }

  const groupLabel = (group: HistoryGroup) => {
    if (group.kind === 'current') return group.resetDate ? 'الدورة الحالية' : 'كل السجل (مفيش ريسيت مسجل)'
    if (group.kind === 'cycle') return group.resetDate ? `الدورة اللي خلصت في ${formatCycleDate(group.resetDate)}` : 'دورة سابقة'
    return group.month
      ? new Date(group.month + '-01T00:00:00').toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' })
      : 'قبل أول ريسيت مسجل'
  }

  // One line per block: how the cycle ended, and whether its gift was given. Only the
  // cycle that just closed is still being handed out; older ones only state the count.
  const groupSummary = (group: HistoryGroup, index: number) => {
    if (group.kind === 'before') return `${group.total} سجل قبل أول ريسيت مسجل`
    const done = `حضر ${group.attended} من ${group.total}`
    if (group.kind === 'current') return `${done} — الدورة لسه ماشية`
    if (!group.complete) return `${done} — مكمّلش الأربع`
    if (group.giftDelivered) return `${done} — كمّل الأربع، الهدية اتسلمت`
    return index === 1 ? `${done} — كمّل الأربع، الهدية لسه مستحقة` : `${done} — كمّل الأربع`
  }

  return (
    <Modal
      open
      size="xl"
      title={
        <span className="flex items-center gap-3">
          <ChildAvatar name={child.name} image={child.image} />
          إحصائيات {child.name}
        </span>
      }
      onClose={onClose}
    >
      {loading ? (
        <SectionLoader message="جاري تحميل الإحصائيات..." />
      ) : childStats ? (
        <div className="space-y-6">
          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-green-50 p-4 rounded-xl">
              <div className="flex items-center">
                <CheckCircleIcon className="w-8 h-8 text-green-600 ml-3" />
                <div>
                  <p className="text-sm text-gray-600">أيام الحضور</p>
                  <p className="text-2xl font-bold text-green-700">
                    {childStats.summary.presentCount}
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-red-50 p-4 rounded-xl">
              <div className="flex items-center">
                <XCircleIcon className="w-8 h-8 text-red-600 ml-3" />
                <div>
                  <p className="text-sm text-gray-600">أيام الغياب</p>
                  <p className="text-2xl font-bold text-red-700">
                    {childStats.summary.absentCount}
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-primary-50 p-4 rounded-xl">
              <div className="flex items-center">
                <ChartBarIcon className="w-8 h-8 text-primary-600 ml-3" />
                <div>
                  <p className="text-sm text-gray-600">نسبة الحضور</p>
                  <p className="text-2xl font-bold text-primary-700">
                    {childStats.summary.attendanceRate}%
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-amber-50 p-4 rounded-xl">
              <div className="flex items-center">
                <TrophyIcon className="w-8 h-8 text-amber-600 ml-3" />
                <div>
                  <p className="text-sm text-gray-600">أطول مواظبة</p>
                  <p className="text-2xl font-bold text-amber-700">
                    {childStats.summary.maxPresentStreak} أسبوع
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Attendance cycle — counted from the last reset, like الانتظام */}
          {childStats.cycle && (
            <div className="bg-white border rounded-xl">
              <div className="p-4 border-b flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-medium text-gray-900 flex items-center">
                  <TrophyIcon className="w-5 h-5 ml-2" />
                  الدورة الحالية
                </h3>
                <span className="text-sm text-gray-600">
                  {childStats.cycle.resetDate
                    ? `من ريسيت ${formatCycleDate(childStats.cycle.resetDate)}`
                    : 'لا يوجد ريسيت مسجل — آخر ٤ جمع'}
                </span>
              </div>
              <div className="p-4 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {childStats.cycle.fridays.map((friday, index) => {
                    const tone =
                      friday.status === 'present' ? 'bg-green-50 border-green-200 text-green-700' :
                      friday.status === 'absent' ? 'bg-red-50 border-red-200 text-red-700' :
                      friday.status === 'late' ? 'bg-amber-50 border-amber-200 text-amber-700' :
                      'bg-gray-50 border-gray-200 text-gray-500'
                    const label =
                      friday.status === 'present' ? 'حضر' :
                      friday.status === 'absent' ? 'غاب' :
                      friday.status === 'late' ? 'متأخر' :
                      friday.pending ? 'لسه متسجلش' :
                      friday.elapsed ? 'مفيش سجل' : 'قادمة'
                    return (
                      <div key={friday.date} className={`rounded-xl border p-3 text-center ${tone}`}>
                        <p className="text-xs text-gray-500 mb-1">الجمعة {index + 1}</p>
                        <p className="text-sm font-medium text-gray-900">{formatCycleDate(friday.date)}</p>
                        <p className="mt-2 text-xs font-medium">{label}</p>
                      </div>
                    )
                  })}
                </div>

                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div
                    className={`h-2 rounded-full ${childStats.cycle.complete ? 'bg-green-600' : 'bg-green-500'}`}
                    style={{ width: `${Math.min(100, (childStats.cycle.attended / childStats.cycle.weeksPerCycle) * 100)}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-medium text-gray-800">
                    حضر {childStats.cycle.attended} من {childStats.cycle.weeksPerCycle}
                  </span>
                  <span className={childStats.cycle.complete ? 'text-green-700 font-medium' : 'text-gray-700'}>
                    {childStats.cycle.complete
                      ? `كمّل الأربع يوم ${formatCycleDate(childStats.cycle.completionDate)} — الهدية مستحقة`
                      : `فاضل ${weeksLabel(childStats.cycle.remaining)} — الأربع بتكتمل ${formatCycleDate(childStats.cycle.completionDate)}`}
                  </span>
                </div>

                {childStats.cycle.previous && (
                  <div className="border-t pt-3 text-sm text-gray-700">
                    <span className="font-medium">الدورة اللي فاتت</span>
                    {childStats.cycle.previous.firstFriday && childStats.cycle.previous.lastFriday
                      ? ` (${formatCycleDate(childStats.cycle.previous.firstFriday)} - ${formatCycleDate(childStats.cycle.previous.lastFriday)}): `
                      : ': '}
                    <span className={childStats.cycle.previous.complete ? 'text-green-700 font-medium' : ''}>
                      {childStats.cycle.previous.attended} من {childStats.cycle.weeksPerCycle}
                    </span>
                    {childStats.cycle.previous.complete &&
                      (childStats.cycle.previous.giftDelivered ? ' — الهدية اتسلمت' : ' — الهدية لسه مستحقة')}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Total Records Badge */}
          <div className="text-center">
            <span className="inline-flex items-center px-4 py-2 bg-gray-100 text-gray-800 rounded-full text-sm font-medium"><IconText icon={ClipboardDocumentListIcon}>إجمالي السجلات: {childStats.summary.totalRecords}</IconText></span>
          </div>


          {/* Recent Activity */}
          <div className="bg-white border rounded-xl">
            <div className="p-4 border-b">
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-medium text-gray-900 flex items-center">
                    <CalendarDaysIcon className="w-5 h-5 ml-2" />
                    سجل الحضور الكامل بالدورة ({getFilteredActivities().length} من {childStats.recentActivity?.length || 0})
                  </h3>
                </div>
                
                {/* Quick Filter Buttons */}
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => setActivityFilter('all')}
                    className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${
                      activityFilter === 'all' 
                        ? 'bg-primary-500 text-white' 
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    جميع السجلات ({getActivityStats().total})
                  </button>
                  <button
                    onClick={() => setActivityFilter('present')}
                    className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${
                      activityFilter === 'present' 
                        ? 'bg-green-500 text-white' 
                        : 'bg-green-100 text-green-700 hover:bg-green-200'
                    }`}
                  ><IconText icon={CheckCircleIcon}>حضور ({getActivityStats().present})</IconText></button>
                  <button
                    onClick={() => setActivityFilter('absent')}
                    className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${
                      activityFilter === 'absent' 
                        ? 'bg-red-500 text-white' 
                        : 'bg-red-100 text-red-700 hover:bg-red-200'
                    }`}
                  ><IconText icon={XCircleIcon}>غياب ({getActivityStats().absent})</IconText></button>
                  {getActivityStats().late > 0 && (
                    <button
                      onClick={() => setActivityFilter('late')}
                      className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${
                        activityFilter === 'late' 
                          ? 'bg-amber-500 text-white' 
                          : 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                      }`}
                    ><IconText icon={ClockIcon}>تأخير ({getActivityStats().late})</IconText></button>
                  )}
                </div>
              </div>
            </div>
            <div className="p-4">
              {getFilteredActivities().length > 0 ? (
                <div className="space-y-6 max-h-96 overflow-y-auto">
                  {getCycleGroups().map((cycleGroup, cycleIndex) => (
                    <div key={cycleGroup.key} className="border border-gray-200 rounded-xl overflow-hidden">
                      {/* Cycle Header */}
                      <div className="bg-gray-50 px-4 py-2 border-b">
                        <div className="flex items-center justify-between">
                          <div>
                            <h4 className="font-medium text-gray-900">{groupLabel(cycleGroup)}</h4>
                            <p className="text-xs text-gray-500">
                              {formatCycleDate(cycleGroup.firstDate)} - {formatCycleDate(cycleGroup.lastDate)}
                            </p>
                          </div>
                          <div className="flex items-center gap-4 text-sm">
                            <span className="text-green-600"><IconText icon={CheckCircleIcon}>{cycleGroup.visible.filter(a => a.status === 'present').length}</IconText></span>
                            <span className="text-red-600"><IconText icon={XCircleIcon}>{cycleGroup.visible.filter(a => a.status === 'absent').length}</IconText></span>
                            {cycleGroup.visible.filter(a => a.status === 'late').length > 0 && (
                              <span className="text-amber-600"><IconText icon={ClockIcon}>{cycleGroup.visible.filter(a => a.status === 'late').length}</IconText></span>
                            )}
                            <span className="text-gray-600 font-medium">
                              المجموع: {cycleGroup.visible.length}
                            </span>
                          </div>
                        </div>
                        <p className={`text-xs mt-1 ${
                          cycleGroup.complete && cycleGroup.kind !== 'current' ? 'text-green-700' : 'text-gray-600'
                        }`}>
                          {groupSummary(cycleGroup, cycleIndex)}
                        </p>
                      </div>
                      
                      {/* Cycle Activities */}
                      <div className="divide-y divide-gray-100">
                        {cycleGroup.visible.map((activity, index) => (
                          <div key={index} className={`flex items-center justify-between py-3 px-4 hover:bg-gray-50 transition-colors ${
                            activity.status === 'present' ? 'shadow-[inset_-4px_0_0_#22c55e]' :
                            activity.status === 'absent' ? 'shadow-[inset_-4px_0_0_#ef4444]' :
                            'shadow-[inset_-4px_0_0_#f59e0b]'
                          }`}>
                            <div className="flex items-center">
                              {activity.status === 'present' ? (
                                <CheckCircleIcon className="w-5 h-5 text-green-600 ml-3" />
                              ) : activity.status === 'absent' ? (
                                <XCircleIcon className="w-5 h-5 text-red-600 ml-3" />
                              ) : (
                                <ClockIcon className="w-5 h-5 text-amber-600 ml-3" />
                              )}
                              <div>
                                <span className="text-sm font-medium block">
                                  {activity.status === 'present' ? 'حضر' : 
                                   activity.status === 'absent' ? 'غاب' : 'متأخر'}
                                </span>
                                <span className="text-xs text-gray-500">
                                  {new Date(activity.date).toLocaleDateString('ar-EG', {
                                    weekday: 'long'
                                  })}
                                </span>
                              </div>
                            </div>
                            <div className="text-sm text-gray-600 text-left">
                              <div className="font-medium">
                                {new Date(activity.date).toLocaleDateString('ar-EG', {
                                  day: 'numeric',
                                  month: 'short'
                                })}
                              </div>
                              <div className="text-xs text-gray-400">
                                {new Date(activity.date).toLocaleDateString('ar-EG', {
                                  year: 'numeric'
                                })}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8">
                  <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                    <CalendarDaysIcon className="w-8 h-8 text-gray-400" />
                  </div>
                  {activityFilter === 'all' ? (
                    <>
                      <p className="text-gray-500 font-medium">لا توجد سجلات حضور</p>
                      <p className="text-gray-400 text-sm">ستظهر سجلات الحضور هنا عند تسجيلها</p>
                    </>
                  ) : (
                    <>
                      <p className="text-gray-500 font-medium">
                        لا توجد سجلات للفلتر المحدد
                      </p>
                      <p className="text-gray-400 text-sm">
                        {activityFilter === 'present' && 'لا توجد سجلات حضور'}
                        {activityFilter === 'absent' && 'لا توجد سجلات غياب'}
                        {activityFilter === 'late' && 'لا توجد سجلات تأخير'}
                      </p>
                      <Button variant="soft" size="sm" className="mt-2" onClick={() => setActivityFilter('all')}>
                        عرض جميع السجلات
                      </Button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Monthly Breakdown */}
          {childStats.monthlyBreakdown && childStats.monthlyBreakdown.length > 0 && (
            <div className="bg-white border rounded-xl">
              <div className="p-4 border-b">
                <h3 className="text-lg font-medium text-gray-900 flex items-center">
                  <ChartBarIcon className="w-5 h-5 ml-2" />
                  الإحصائيات الشهرية (للسجل)
                </h3>
              </div>
              <div className="p-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {childStats.monthlyBreakdown.map((month, index) => (
                    <div key={index} className="bg-gray-50 p-4 rounded-xl border">
                      <h4 className="font-bold text-gray-900 mb-3 text-center">{month.monthName}</h4>
                      <div className="space-y-2">
                        <div className="flex justify-between items-center">
                          <span className="text-sm text-gray-600">حضر:</span>
                          <div className="flex items-center">
                            <span className="text-green-600 font-bold text-lg ml-1">{month.present}</span>
                            <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                          </div>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-sm text-gray-600">غاب:</span>
                          <div className="flex items-center">
                            <span className="text-red-600 font-bold text-lg ml-1">{month.absent}</span>
                            <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                          </div>
                        </div>
                        <div className="border-t pt-2">
                          <div className="flex justify-between items-center">
                            <span className="text-sm font-medium text-gray-700">النسبة:</span>
                            <span className={`font-bold text-lg ${
                              parseFloat(month.rate) >= 80 ? 'text-green-600' :
                              parseFloat(month.rate) >= 60 ? 'text-amber-600' : 'text-red-600'
                            }`}>
                              {month.rate}%
                            </span>
                          </div>
                          {/* Progress Bar */}
                          <div className="w-full bg-gray-200 rounded-full h-2 mt-2">
                            <div 
                              className={`h-2 rounded-full ${
                                parseFloat(month.rate) >= 80 ? 'bg-green-500' :
                                parseFloat(month.rate) >= 60 ? 'bg-amber-500' : 'bg-red-500'
                              }`}
                              style={{ width: `${month.rate}%` }}
                            ></div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Child Info */}
          <div className="bg-gray-50 p-4 rounded-xl">
            <h3 className="text-lg font-medium text-gray-900 mb-3">معلومات الطفل</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div>
                <span className="font-medium">الاسم:</span> {childStats.child.name}
              </div>
              {childStats.child.class && (
                <div>
                  <span className="font-medium">الفصل:</span> {childStats.child.class.name}
                </div>
              )}
              {childStats.child.parentName && (
                <div>
                  <span className="font-medium">ولي الأمر:</span> {childStats.child.parentName}
                </div>
              )}
              {childStats.child.phone && (
                <div>
                  <span className="font-medium">الهاتف:</span> {childStats.child.phone}
                </div>
              )}
              {childStats.child.notes && (
                <div className="md:col-span-2">
                  <span className="font-medium">ملاحظات:</span> {childStats.child.notes}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="text-center py-12">
          <p className="text-gray-500">فشل في تحميل الإحصائيات</p>
          <Button className="mt-2" onClick={() => setAttempt(n => n + 1)}>
            إعادة المحاولة
          </Button>
        </div>
      )}
    </Modal>
  )
}

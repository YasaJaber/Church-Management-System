'use client'

import type { ComponentType, ReactNode, SVGProps } from 'react'
import useSWR from 'swr'
import {
  CakeIcon,
  CalendarDaysIcon,
  ChartBarIcon,
  CheckCircleIcon,
  ClockIcon,
  GiftIcon,
  PhoneIcon,
  StarIcon,
  TrophyIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline'
import ChildAvatar from '@/components/ChildAvatar'
import { SectionLoader } from '@/components/ui/Loader'
import { api } from '@/services/api'
import ChildQr from './ChildQr'

type Icon = ComponentType<SVGProps<SVGSVGElement>>

interface AttendanceRecord {
  _id: string
  date: string
  status: string
  notes?: string
}

interface Card {
  child: {
    _id: string
    name: string
    phone?: string
    parentName?: string
    class: { _id: string; name: string }
    birthDate?: string | null
    notes?: string
    image?: string | null
    nextBirthday?: { date: string; age: number; daysLeft: number } | null
  }
  attendance: {
    summary: {
      total: number
      present: number
      absent: number
      rate: number
      currentStreak: number
      maxStreak: number
    }
    records: AttendanceRecord[]
  }
  points: {
    score: number
    startedAt: string | null
    categories: { name: string; points: number }[]
    recent: { _id: string; date: string; name: string; points: number; note: string }[]
  }
  gifts: { _id: string; type: 'attendance' | 'birthday'; title: string; date: string; deliveredBy: string }[]
  // null when the pastoral care section is closed to this user
  pastoralCare: {
    _id: string
    absentDate: string
    isActive: boolean
    called: boolean
    calledBy: string
    calledAt: string | null
    reason: 'attended' | 'contacted' | 'manual' | null
    closedBy: string
    closedAt: string | null
    notes: string
  }[] | null
}

// Dates are YYYY-MM-DD; noon keeps them on the same day in every time zone.
const formatDate = (date: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('ar-EG', options)

const statuses: Record<string, { label: string; icon: Icon; color: string; edge: string }> = {
  present: { label: 'حضر', icon: CheckCircleIcon, color: 'text-green-600', edge: 'border-green-500' },
  absent: { label: 'غاب', icon: XCircleIcon, color: 'text-red-600', edge: 'border-red-500' },
}
const otherStatus = { label: 'متأخر', icon: ClockIcon, color: 'text-yellow-600', edge: 'border-yellow-500' }

const closingReasons = { attended: 'حضر بعدها', contacted: 'تم الافتقاد', manual: 'إزالة يدوية' }

function Section({ title, icon: Icon, badge, children }: { title: string; icon: Icon; badge?: string; children: ReactNode }) {
  return (
    <section className="bg-white rounded-lg shadow">
      <div className="p-4 border-b border-gray-200 flex items-center justify-between gap-3">
        <h3 className="text-lg font-medium text-gray-900 flex items-center">
          <Icon className="w-5 h-5 ml-2 text-blue-600" />
          {title}
        </h3>
        {badge && <span className="text-sm text-gray-500 whitespace-nowrap">{badge}</span>}
      </div>
      <div className="p-4">{children}</div>
    </section>
  )
}

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="text-center text-gray-500 py-8">{children}</p>
)

const Points = ({ value }: { value: number }) => (
  <span dir="ltr" className={`font-bold ${value < 0 ? 'text-red-600' : 'text-green-600'}`}>
    {value > 0 ? `+${value}` : value}
  </span>
)

export default function ChildDetails({ childId, userId }: { childId: string; userId: string }) {
  const { data: card, error, isLoading, mutate } = useSWR<Card>(
    ['child-card', userId, childId],
    async () => (await api.get(`/children/${encodeURIComponent(childId)}/card`)).data.data,
    { shouldRetryOnError: false }
  )

  if (isLoading) return <SectionLoader message="جاري تحميل بطاقة الطفل..." />
  if (!card) {
    const missing = [400, 404].includes(error?.response?.status)
    return (
      <div role="alert" className="bg-white rounded-lg shadow text-center py-12 px-4">
        <p className="text-gray-500 text-lg">
          {missing ? 'الطفل غير موجود أو غير متاح لك' : 'تعذر تحميل بطاقة الطفل'}
        </p>
        {!missing && (
          <button
            type="button"
            onClick={() => mutate()}
            className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
          >
            إعادة المحاولة
          </button>
        )}
      </div>
    )
  }

  const { child, attendance, points, gifts, pastoralCare } = card
  const { summary } = attendance
  const birthday = child.nextBirthday

  const months = new Map<string, AttendanceRecord[]>()
  for (const record of attendance.records) {
    const month = record.date.slice(0, 7)
    months.set(month, [...(months.get(month) || []), record])
  }

  const tiles = [
    { label: 'نسبة الحضور', value: `${summary.rate}%`, icon: ChartBarIcon, box: 'bg-blue-50', color: 'text-blue-600' },
    { label: 'المواظبة الحالية', value: `${summary.currentStreak} أسبوع`, icon: TrophyIcon, box: 'bg-green-50', color: 'text-green-600' },
    { label: 'النقاط الحالية', value: points.score, icon: StarIcon, box: 'bg-yellow-50', color: 'text-yellow-600' },
    { label: 'الهدايا المستلمة', value: gifts.length, icon: GiftIcon, box: 'bg-red-50', color: 'text-red-600' },
  ]

  return (
    <div className="space-y-6">
      {/* Child info */}
      <section className="bg-white rounded-lg shadow p-6 flex flex-col md:flex-row md:items-start md:justify-between gap-6">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-4">
            <ChildAvatar name={child.name} image={child.image} size="xl" />
            <div className="min-w-0">
              <h2 className="text-xl font-bold text-gray-900 break-words">{child.name}</h2>
              <p className="text-blue-600 font-medium">{child.class.name}</p>
            </div>
          </div>
          <dl className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-gray-500 flex items-center"><PhoneIcon className="w-4 h-4 ml-1" />الهاتف</dt>
              <dd className="mt-1 text-gray-900">
                {child.phone
                  ? <a href={`tel:${child.phone.replace(/[^\d+]/g, '')}`} dir="ltr" className="text-blue-600 hover:underline">{child.phone}</a>
                  : 'غير مسجل'}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500 flex items-center"><CakeIcon className="w-4 h-4 ml-1" />عيد الميلاد</dt>
              <dd className="mt-1 text-gray-900">
                {child.birthDate && birthday ? (
                  <>
                    {formatDate(child.birthDate)}
                    <span className="block text-gray-500">
                      {birthday.daysLeft === 0
                        ? `🎉 عيد ميلاده النهارده، بقى عنده ${birthday.age} سنة`
                        : `هيكمل ${birthday.age} سنة يوم ${formatDate(birthday.date, { day: 'numeric', month: 'long' })}، بعد ${birthday.daysLeft} يوم`}
                    </span>
                  </>
                ) : 'غير مسجل'}
              </dd>
            </div>
            {/* The child's own name is stored when no parent name was entered. */}
            {child.parentName && child.parentName !== child.name && (
              <div>
                <dt className="text-gray-500">ولي الأمر</dt>
                <dd className="mt-1 text-gray-900">{child.parentName}</dd>
              </div>
            )}
            {child.notes && (
              <div className="sm:col-span-2">
                <dt className="text-gray-500">ملاحظات</dt>
                <dd className="mt-1 text-gray-900 whitespace-pre-line break-words">{child.notes}</dd>
              </div>
            )}
          </dl>
        </div>
        <ChildQr childId={child._id} name={child.name} className={child.class.name} />
      </section>

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {tiles.map(({ label, value, icon: Icon, box, color }) => (
          <div key={label} className={`${box} p-4 rounded-lg flex items-center`}>
            <Icon className={`w-8 h-8 ml-3 flex-shrink-0 ${color}`} />
            <div className="min-w-0">
              <p className="text-sm text-gray-600">{label}</p>
              <p className={`text-xl sm:text-2xl font-bold ${color}`}>{value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <Section title="الحضور" icon={CalendarDaysIcon} badge={`حضر ${summary.present} · غاب ${summary.absent}`}>
          {attendance.records.length === 0 ? <Empty>لا توجد سجلات حضور</Empty> : (
            <>
              <p className="text-sm text-gray-600 mb-4">أطول مواظبة: {summary.maxStreak} أسبوع متتالي</p>
              <div className="space-y-4 max-h-96 overflow-y-auto">
                {Array.from(months).map(([month, records]) => (
                  <div key={month} className="border border-gray-200 rounded-lg overflow-hidden">
                    <div className="bg-gray-50 px-4 py-2 flex items-center justify-between text-sm">
                      <h4 className="font-medium text-gray-900">{formatDate(`${month}-01`, { month: 'long', year: 'numeric' })}</h4>
                      <span className="text-gray-600">
                        {records.filter(r => r.status === 'present').length} من {records.length}
                      </span>
                    </div>
                    <ul>
                      {records.map(record => {
                        const { label, icon: Icon, color, edge } = statuses[record.status] || otherStatus
                        return (
                          <li key={record._id} className={`px-4 py-2 border-r-4 ${edge} flex items-center justify-between gap-3 text-sm`}>
                            <span className={`flex items-center font-medium flex-shrink-0 ${color}`}>
                              <Icon className="w-5 h-5 ml-2" />
                              {label}
                            </span>
                            {record.notes && <span className="text-gray-500 flex-1 min-w-0 break-words">{record.notes}</span>}
                            <span className="text-gray-600 whitespace-nowrap">
                              {formatDate(record.date, { weekday: 'long', day: 'numeric', month: 'short' })}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </>
          )}
        </Section>

        <Section title="النقاط" icon={StarIcon} badge={points.startedAt ? 'الدورة الحالية' : undefined}>
          {points.recent.length === 0 ? <Empty>لا توجد نقاط في الدورة الحالية</Empty> : (
            <>
              <div className="flex flex-wrap gap-2 mb-4">
                {points.categories.map(category => (
                  <span key={category.name} className="px-3 py-1 rounded-full text-sm border border-gray-200 text-gray-700">
                    {category.name} <Points value={category.points} />
                  </span>
                ))}
              </div>
              <ul className="max-h-80 overflow-y-auto">
                {points.recent.map(entry => (
                  <li key={entry._id} className="py-2 border-t border-gray-200 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900">{entry.name}</p>
                      <p className="text-gray-500 break-words">
                        {formatDate(entry.date, { day: 'numeric', month: 'long' })}{entry.note && ` · ${entry.note}`}
                      </p>
                    </div>
                    <Points value={entry.points} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </Section>

        <Section title="الهدايا" icon={GiftIcon} badge={gifts.length ? `${gifts.length} هدية` : undefined}>
          {gifts.length === 0 ? <Empty>لم يستلم هدايا بعد</Empty> : (
            <ul className="max-h-80 overflow-y-auto space-y-3">
              {gifts.map(gift => (
                <li key={gift._id} className="flex items-center gap-3 text-sm">
                  <span className="text-2xl" aria-hidden="true">{gift.type === 'birthday' ? '🎂' : '🏆'}</span>
                  <div className="min-w-0">
                    <p className="font-medium text-gray-900">{gift.title}</p>
                    <p className="text-gray-500">
                      {formatDate(gift.date)}{gift.deliveredBy && ` · سلّمها ${gift.deliveredBy}`}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {pastoralCare && (
          <Section title="الافتقاد" icon={PhoneIcon} badge={pastoralCare.length ? `${pastoralCare.length} مرة` : undefined}>
            {pastoralCare.length === 0 ? <Empty>لا توجد سجلات افتقاد</Empty> : (
              <ul className="max-h-80 overflow-y-auto space-y-3">
                {pastoralCare.map(record => (
                  <li key={record._id} className="border border-gray-200 rounded-lg p-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium text-gray-900">غياب {formatDate(record.absentDate)}</span>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${
                        record.isActive ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700'
                      }`}>
                        {record.isActive ? 'قيد المتابعة' : (record.reason && closingReasons[record.reason]) || 'انتهت المتابعة'}
                      </span>
                    </div>
                    {record.called && record.calledAt && (
                      <p className="mt-1 text-gray-600">
                        📞 اتصال يوم {formatDate(record.calledAt)}{record.calledBy && ` · ${record.calledBy}`}
                      </p>
                    )}
                    {!record.called && record.reason === 'contacted' && record.closedAt && (
                      <p className="mt-1 text-gray-600">
                        ✅ افتقاد يوم {formatDate(record.closedAt)}{record.closedBy && ` · ${record.closedBy}`}
                      </p>
                    )}
                    {record.notes && <p className="mt-1 text-gray-500 whitespace-pre-line break-words">{record.notes}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}
      </div>
    </div>
  )
}

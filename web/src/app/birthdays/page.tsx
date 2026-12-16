'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect } from 'react'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { toast } from 'react-hot-toast'
import { ButtonLoader, PageLoader } from '@/components/ui/Loader'
import ChildAvatar from '@/components/ChildAvatar'
import { childrenAPI } from '@/services/api'
import {
  CakeIcon,
  CalendarIcon,
  GiftIcon,
  LightBulbIcon,
  PhoneIcon,
  UserGroupIcon,
} from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Card, { IconTile } from '@/components/ui/Card'

interface BirthdayChild {
  _id: string
  name: string
  birthDate: string
  // The date the birthday is celebrated on (YYYY-MM-DD)
  birthdayDate?: string
  age: number
  phone?: string
  image?: string | null
  thumbnail?: string | null
  className?: string
}

interface ClassBirthdays {
  class: {
    _id: string
    name: string
  }
  children: BirthdayChild[]
}

interface BirthdayData {
  data: ClassBirthdays[]
  totalBirthdays: number
  weekRange: {
    from: string
    to: string
  }
  nextFriday: string
  // Birthdays since this date stay listed until their gift is delivered
  trackingFrom?: string
}

export default function BirthdaysPage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()

  const [birthdayData, setBirthdayData] = useState<BirthdayData | null>(null)
  // The child whose gift is being saved, or 'all' while delivering to everyone
  const [delivering, setDelivering] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login')
      return
    }

    if (isAuthenticated && user) {
      if (user.role === 'admin' || user.role === 'serviceLeader' ||
          user.role === 'classTeacher' || user.role === 'servant') {
        loadBirthdays()
      } else {
        toast.error('ليس لديك صلاحية للوصول لهذه الصفحة')
        router.push('/dashboard')
      }
    }
  }, [isAuthenticated, isLoading, user, router])

  const loadBirthdays = async () => {
    setLoading(true)
    try {
      const response = await childrenAPI.getBirthdays()

      if (response.success) {
        setBirthdayData(response)
      } else {
        toast.error(response.error || 'فشل في تحميل أعياد الميلاد')
      }
    } catch (error) {
      console.error('Error loading birthdays:', error)
      toast.error('حدث خطأ في تحميل أعياد الميلاد')
    } finally {
      setLoading(false)
    }
  }

  // Format date from YYYY-MM-DD to Arabic readable format
  const formatDate = (dateStr: string) => {
    try {
      const parts = dateStr.split('-')
      const date = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]))
      return date.toLocaleDateString('ar-EG', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      })
    } catch {
      return dateStr
    }
  }

  const deliverGift = async (child?: BirthdayChild) => {
    const count = birthdayData?.totalBirthdays || 0
    const question = child
      ? `تأكيد تسليم هدية عيد الميلاد لـ ${child.name}؟`
      : `تأكيد تسليم هدايا أعياد الميلاد لجميع الأطفال (${count})؟`
    if (!window.confirm(question)) return
    setDelivering(child?._id ?? 'all')
    try {
      const response = await childrenAPI.deliverBirthdayGift(child?._id)
      if (!response.success) {
        toast.error(response.error || 'حدث خطأ في تسجيل تسليم الهدية')
        return
      }
      toast.success(child ? `تم تسليم هدية ${child.name}` : `تم تسليم الهدايا لـ ${response.delivered} طفل`)
      // Remove the delivered children right away instead of waiting for a reload.
      setBirthdayData(data => {
        if (!data) return data
        const groups = data.data
          .map(group => ({ ...group, children: group.children.filter(c => child && c._id !== child._id) }))
          .filter(group => group.children.length)
        return { ...data, data: groups, totalBirthdays: groups.reduce((n, g) => n + g.children.length, 0) }
      })
    } finally {
      setDelivering(null)
    }
  }

  // Has the celebration date already passed? (dates are YYYY-MM-DD)
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo' }).format(new Date())

  // Format the week range
  const formatWeekRange = (from: string, to: string) => {
    return `${formatDate(from)} - ${formatDate(to)}`
  }

  if (isLoading || loading) {
    return <PageLoader message="جاري تحميل أعياد الميلاد..." />
  }

  if (!isAuthenticated) {
    return null
  }

  const totalBirthdays = birthdayData?.totalBirthdays || 0
  const classGroups = birthdayData?.data || []
  const weekRange = birthdayData?.weekRange
  const nextFriday = birthdayData?.nextFriday

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <PageHeader title="أعياد الميلاد" icon={CakeIcon} className={user?.assignedClass?.name} />

      {/* Main Content */}
      <main className="page-main">
        {/* Week Info Banner */}
        <div className="bg-gradient-to-r from-primary-900 to-primary-700 rounded-2xl shadow-card border-r-4 border-gold-500 p-6 mb-8 text-white">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="bg-white/10 rounded-full p-3">
                <CakeIcon className="w-8 h-8 text-gold-400" />
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-bold">أعياد ميلاد الأسبوع</h2>
                {weekRange && (
                  <p className="text-primary-100 text-sm mt-1">
                    <CalendarIcon className="w-4 h-4 inline ml-1" />
                    {formatWeekRange(weekRange.from, weekRange.to)}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-center bg-white/10 rounded-xl px-4 py-2">
                <div className="text-3xl font-bold">{totalBirthdays}</div>
                <div className="text-xs text-primary-100">عيد ميلاد</div>
              </div>
              {nextFriday && (
                <div className="text-center bg-white/10 rounded-xl px-4 py-2">
                  <div className="text-sm font-semibold">الجمعة القادمة</div>
                  <div className="text-xs text-primary-100">{formatDate(nextFriday)}</div>
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-3">
            <p className="text-primary-100 text-sm text-center sm:text-right">
              أطفال عيد ميلادهم هذا الأسبوع، ومعهم من لم يستلم هديته بعد - يفضل الطفل ظاهراً حتى تسليم الهدية
            </p>
            {totalBirthdays > 0 && (
              <Button
                variant="gold"
                className="flex-shrink-0"
                icon={delivering === 'all' ? undefined : GiftIcon}
                onClick={() => deliverGift()}
                disabled={delivering !== null}
              >
                {delivering === 'all' ? <ButtonLoader>جاري التسليم...</ButtonLoader> : 'تم التسليم لجميع الأطفال'}
              </Button>
            )}
          </div>
        </div>

        {/* Birthday Cards */}
        {totalBirthdays === 0 ? (
          <Card padding="lg" className="text-center">
            <div className="bg-gray-100 rounded-full w-24 h-24 flex items-center justify-center mx-auto mb-6">
              <CakeIcon className="w-12 h-12 text-gray-400" />
            </div>
            <h3 className="text-xl font-semibold text-gray-700 mb-2">
              لا توجد هدايا أعياد ميلاد مستحقة
            </h3>
            <p className="text-gray-500">
              لا يوجد أطفال عيد ميلادهم هذا الأسبوع ({weekRange ? formatWeekRange(weekRange.from, weekRange.to) : ''})
              {' '}ولم يستلموا هديتهم بعد
            </p>
            <p className="text-gray-400 text-sm mt-2">
              تأكد من إضافة تاريخ الميلاد لكل طفل في قسم إدارة الأطفال
            </p>
          </Card>
        ) : (
          <div className="space-y-6">
            {classGroups.map((group) => (
              <Card padding="none" className="overflow-hidden" key={group.class._id}>
                {/* Class Header */}
                <div className="border-b border-gray-200 text-gray-900 px-5 py-4 sm:px-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <IconTile icon={UserGroupIcon} size="sm" />
                      <h3 className="text-lg font-semibold">{group.class.name}</h3>
                    </div>
                    <span className="bg-gold-100 text-gold-800 px-3 py-1 rounded-full text-sm font-medium">
                      {group.children.length} {group.children.length === 1 ? 'عيد ميلاد' : 'أعياد ميلاد'}
                    </span>
                  </div>
                </div>

                {/* Children Grid */}
                <div className="p-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {group.children.map((child) => (
                      <div
                        key={child._id}
                        className="rounded-2xl border border-gray-200 p-5 transition-shadow hover:shadow-card-hover"
                      >
                        
                        
                        

                        <div className="flex items-center gap-4 mb-4">
                          {/* Avatar */}
                          <ChildAvatar name={child.name} image={child.image} size="lg" border="border-2 border-gold-300" placeholder="bg-gold-100 text-gold-600" />

                          <div className="flex-1 min-w-0">
                            <h4 className="font-bold text-gray-900 text-base truncate">{child.name}</h4>
                            <div className="flex items-center gap-1 mt-1">
                              <GiftIcon className="w-4 h-4 text-gold-500" />
                              <span className="text-sm font-semibold text-gold-600">
                                {child.age} سنة
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Birthday Date */}
                        <div className="bg-gold-50 rounded-xl p-3 mb-3">
                          <div className="flex items-center gap-2">
                            <CalendarIcon className="w-4 h-4 text-gold-500 flex-shrink-0" />
                            <span className="text-sm text-gray-700 font-medium">
                              عيد ميلاده: {formatDate(child.birthdayDate ?? child.birthDate)}
                            </span>
                            {child.birthdayDate && child.birthdayDate < today && (
                              <span className="mr-auto text-xs font-semibold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                                فات
                              </span>
                            )}
                            {child.birthdayDate === today && (
                              <span className="mr-auto text-xs font-semibold text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
                                النهارده
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Phone */}
                        {child.phone && (
                          <div className="flex items-center gap-2 text-sm text-gray-600">
                            <PhoneIcon className="w-4 h-4 text-gray-400 flex-shrink-0" />
                            <a
                              href={`tel:${child.phone}`}
                              className="text-primary-600 hover:text-primary-800 hover:underline"
                              dir="ltr"
                            >
                              {child.phone}
                            </a>
                          </div>
                        )}

                        {/* Gift delivery */}
                        <Button
                            className="mt-4 w-full"
                            icon={delivering === child._id ? undefined : GiftIcon}
                            onClick={() => deliverGift(child)}
                            disabled={delivering !== null}
                          >
                            {delivering === child._id ? <ButtonLoader>جاري الحفظ...</ButtonLoader> : 'تم تسليم الهدية'}
                          </Button>
                      </div>
                    ))}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}

        {/* Info Note */}
        <div className="mt-8 bg-amber-50 border border-amber-200 rounded-xl p-4">
          <div className="flex items-start gap-3">
            <LightBulbIcon className="h-5 w-5 flex-shrink-0 text-amber-600" aria-hidden="true" />
            <div>
              <h4 className="font-semibold text-amber-800 mb-1">ملاحظة</h4>
              <p className="text-sm text-amber-700">
                يتم عرض الأطفال الذين عيد ميلادهم خلال الأسبوع الحالي (من السبت للجمعة) لنحتفل بهم يوم الجمعة في الكنيسة، ويفضل الطفل ظاهراً في الأسابيع التالية حتى تضغط «تم تسليم الهدية».
                تأكد من إضافة تاريخ الميلاد لكل طفل في صفحة{' '}
                <button
                  onClick={() => router.push('/children')}
                  className="text-amber-900 font-semibold underline hover:text-amber-700"
                >
                  إدارة الأطفال
                </button>
                .
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

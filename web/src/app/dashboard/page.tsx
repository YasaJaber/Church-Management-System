'use client'

export const dynamic = 'force-dynamic'

import { useAuth } from '@/context/AuthContextSimple'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { PageLoader, Spinner } from '@/components/ui/Loader'
import { api } from '@/services/api'
import { EnhancedStorage } from '@/utils/storage'
import logger from '@/utils/logger'
import {
  AcademicCapIcon,
  ArrowLeftOnRectangleIcon,
  ArrowTrendingUpIcon,
  CakeIcon,
  ChartBarIcon,
  ChartPieIcon,
  CheckCircleIcon,
  ChevronLeftIcon,
  ClipboardDocumentCheckIcon,
  ClipboardDocumentListIcon,
  DocumentArrowDownIcon,
  IdentificationIcon,
  PhoneIcon,
  PresentationChartLineIcon,
  StarIcon,
  TrophyIcon,
  UserGroupIcon,
  UsersIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Button, { type Icon } from '@/components/ui/Button'
import { IconTile, StatCard, SectionTitle, type Tone } from '@/components/ui/Card'

interface DashboardStats {
  totalChildren: number
  todayAttendance: number
  todayAbsence: number
  attendanceRate: number
  totalClasses?: number
  totalServants?: number
}

interface NavLink {
  href: string
  title: string
  text: string
  icon: Icon
  // Who sees the link; everyone when left out.
  roles?: string[]
}

const leaders = ['admin', 'serviceLeader']
const teachers = ['classTeacher', 'servant']

const sections: { title: string; icon: Icon; tone: Tone; links: NavLink[] }[] = [
  {
    title: 'الأطفال',
    icon: UserGroupIcon,
    tone: 'primary',
    links: [
      { href: '/attendance', title: 'تسجيل حضور الأطفال', text: 'تسجيل حضور الأطفال وإدارة الغياب', icon: ClipboardDocumentCheckIcon },
      { href: '/children', title: 'إدارة الأطفال', text: 'عرض وإدارة بيانات الأطفال والتسجيل', icon: UserGroupIcon },
      { href: '/child-card', title: 'بطاقة الطفل', text: 'حضور ونقاط وهدايا كل طفل و QR خاص بيه في مكان واحد', icon: IdentificationIcon },
      { href: '/points', title: 'نظام النقاط', text: 'تحفيز الأطفال ومتابعة صاحب أعلى نقاط كل ٤ جمعات', icon: StarIcon, roles: [...leaders, ...teachers] },
      { href: '/consecutive-attendance', title: 'المواظبون على الحضور', text: 'تقرير الأطفال المواظبين لـ 4 أسابيع متتالية', icon: TrophyIcon, roles: leaders },
      { href: '/consecutive-attendance', title: 'المواظبون في فصلي', text: 'أطفال فصلك المواظبين لـ 4 أسابيع متتالية', icon: TrophyIcon, roles: teachers },
      { href: '/pastoral-care', title: 'الافتقاد', text: 'متابعة الأطفال الغائبين والاتصال بهم', icon: PhoneIcon, roles: [...leaders, 'classTeacher'] },
      { href: '/birthdays', title: 'أعياد الميلاد', text: 'أعياد ميلاد الأطفال هذا الأسبوع للاحتفال يوم الجمعة', icon: CakeIcon },
      { href: '/individual-tracking', title: 'المتابعة الفردية للأطفال', text: 'إحصائيات فردية تفصيلية لكل طفل', icon: ArrowTrendingUpIcon, roles: ['serviceLeader', 'classTeacher'] },
      { href: '/children-tracking', title: 'متابعة الأطفال الفردية', text: 'إحصائيات الأطفال مقسمة حسب الفصول', icon: PresentationChartLineIcon, roles: leaders },
    ],
  },
  {
    title: 'الخدام',
    icon: UsersIcon,
    tone: 'gold',
    links: [
      { href: '/servants-attendance', title: 'تسجيل حضور الخدام', text: 'تسجيل حضور الخدام مع إمكانية الملاحظات', icon: ClipboardDocumentCheckIcon, roles: leaders },
      { href: '/servants', title: 'إدارة الخدام', text: 'إدارة بيانات الخدام وإحصائياتهم', icon: UsersIcon, roles: leaders },
      { href: '/servants-follow-up', title: 'متابعة الخدام', text: 'الخدام الذين يحتاجون للمتابعة والاتصال', icon: PhoneIcon, roles: leaders },
      { href: '/servants-tracking', title: 'متابعة الخدام الفردية', text: 'إحصائيات الخدام مقسمة حسب الفصول', icon: ArrowTrendingUpIcon, roles: leaders },
      { href: '/servants-consecutive-attendance', title: 'مواظبة الخدام المتتالية', text: 'الخدام المواظبين لـ 4 أسابيع متتالية والجوائز', icon: TrophyIcon, roles: leaders },
    ],
  },
  {
    title: 'التقارير والإدارة',
    icon: ChartBarIcon,
    tone: 'primary',
    links: [
      { href: '/service-leader-dashboard', title: 'لوحة تحكم أمين الخدمة', text: 'نظرة شاملة على إحصائيات الخدمة والحضور', icon: PresentationChartLineIcon, roles: leaders },
      { href: '/classes', title: 'إدارة الفصول', text: 'تنظيم الفصول وتوزيع الأطفال', icon: AcademicCapIcon, roles: leaders },
      { href: '/statistics', title: 'الإحصائيات الأساسية', text: 'عرض تقارير الحضور والإحصائيات الأساسية', icon: ChartBarIcon },
      { href: '/advanced-statistics', title: 'الإحصائيات المتقدمة', text: 'تحليلات متقدمة ومقارنات وتكرار أخذ الحضور', icon: ChartPieIcon },
      { href: '/export-attendance', title: 'تصدير الغياب', text: 'تصدير سجلات الغياب إلى ملف PDF', icon: DocumentArrowDownIcon },
      { href: '/audit-logs', title: 'سجل العمليات', text: 'عرض جميع العمليات على البيانات', icon: ClipboardDocumentListIcon, roles: leaders },
      { href: '/audit-logs', title: 'سجل العمليات', text: 'عرض العمليات في فصلك', icon: ClipboardDocumentListIcon, roles: teachers },
    ],
  },
]

export default function DashboardPage() {
  const { user, isAuthenticated, isLoading, logout } = useAuth()
  const router = useRouter()
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [loadingStats, setLoadingStats] = useState(true)

  useEffect(() => {
    logger.debug('🔄 Dashboard useEffect - Auth state changed:', { isLoading, isAuthenticated, hasUser: !!user })
    
    let isMounted = true
    
    if (!isLoading) {
      if (!isAuthenticated) {
        logger.debug('❌ المستخدم غير مسجل دخول - إعادة توجيه للتسجيل')
        if (isMounted) {
          router.push('/login')
        }
        return
      }
      
      if (isAuthenticated && user && isMounted) {
        logger.debug('✅ المستخدم مسجل دخول - جلب الإحصائيات')
        fetchDashboardStats()
      }
    }

    return () => {
      isMounted = false
    }
  }, [isAuthenticated, isLoading, router, user])

  // Additional effect to handle page focus/visibility for mobile
  useEffect(() => {
    const handleFocus = () => {
      logger.debug('🔄 Page gained focus - refreshing auth state')
      if (isAuthenticated && user) {
        fetchDashboardStats()
      }
    }

    const handleVisibilityChange = () => {
      if (!document.hidden && isAuthenticated && user) {
        logger.debug('📱 Page became visible - refreshing data')
        fetchDashboardStats()
      }
    }

    window.addEventListener('focus', handleFocus)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.removeEventListener('focus', handleFocus)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [isAuthenticated, user])

  const fetchDashboardStats = async () => {
    if ((user?.role === 'servant' || user?.role === 'classTeacher') && !user.assignedClass?._id) {
      setLoadingStats(false)
      return
    }
    try {
      setLoadingStats(true)
      logger.debug('🔍 بدء جلب الإحصائيات...')
      logger.debug('👤 Current user:', user)
      logger.debug('🔐 Is authenticated:', isAuthenticated)
      
      // التحقق من وجود توكن مع أولوية للـ cookies
      const token = EnhancedStorage.getAuthToken()
      
      if (!token) {
        logger.debug('❌ لا يوجد توكن مصادقة - إعادة توجيه للتسجيل')
        router.push('/login')
        return
      }
      
      // جلب الإحصائيات من API المخصص للكنيسة
      logger.debug('📊 جلب إحصائيات الكنيسة من:', `${api.defaults.baseURL}/statistics/church`)
      logger.debug('🔗 API Base URL:', api.defaults.baseURL)
      
      // التأكد من استخدام الرابط الصحيح
      if (api.defaults.baseURL && api.defaults.baseURL.includes('i51l')) {
        logger.error('❌ خطأ: يتم استخدام رابط API خاطئ!', api.defaults.baseURL)
        throw new Error('رابط API خاطئ - يرجى التحقق من الإعدادات')
      }
      
      const statsResponse = await api.get('/statistics/church')
      logger.debug('✅ استجابة الإحصائيات:', statsResponse.data)
      
      const statsData = statsResponse.data.data || {}
      const dashboardStats: DashboardStats = {
        totalChildren: statsData.totalChildren || 0,
        todayAttendance: statsData.presentToday || 0,
        todayAbsence: statsData.absentToday || 0, // استخدم البيانات الفعلية من API
        attendanceRate: Math.round(statsData.attendanceRate || 0)
      }

      logger.debug('📈 الإحصائيات المحولة للعرض:', dashboardStats)

      // للأدمن وأمين الخدمة - البيانات ستأتي من API الإحصائيات
      if (user?.role === 'admin' || user?.role === 'serviceLeader') {
        dashboardStats.totalClasses = statsData.totalClasses || 0
        dashboardStats.totalServants = statsData.totalServants || 0
        logger.debug('✅ إحصائيات إضافية من API الإحصائيات:', { classes: dashboardStats.totalClasses, servants: dashboardStats.totalServants })
      }

      logger.debug('📈 النتيجة النهائية:', dashboardStats)
      
      // التأكد من أن المكون ما زال mounted قبل تحديث الحالة
      setStats(dashboardStats)
      logger.debug('✅ تم تحديث الإحصائيات بنجاح')
    } catch (error: any) {
      logger.error('❌ خطأ في جلب إحصائيات Dashboard:', error)
      logger.error('📝 Error details:', {
        message: error.message,
        status: error.response?.status,
        statusText: error.response?.statusText,
        data: error.response?.data
      })
      
      // تحقق من نوع الخطأ
      if (error?.response?.status === 401) {
        logger.debug('🔐 خطأ في المصادقة - مسح البيانات وإعادة توجيه للتسجيل')
        
        // مسح جميع بيانات المصادقة باستخدام EnhancedStorage
        EnhancedStorage.clearAuth()
        
        // إعادة توجيه للتسجيل
        router.push('/login')
        return
      }
      
      // في حالة الخطأ، استخدم قيم افتراضية
      setStats({
        totalChildren: 0,
        todayAttendance: 0,
        todayAbsence: 0,
        attendanceRate: 0
      })
    } finally {
      setLoadingStats(false)
    }
  }

  const handleLogout = async () => {
    await logout()
    router.push('/login')
  }

  if (isLoading) {
    return <PageLoader message="جاري التحميل..." />
  }

  if (!isAuthenticated || !user) {
    logger.debug('🚨 إعادة توجيه للتسجيل - isAuthenticated:', isAuthenticated, 'user:', user)
    return <PageLoader message="جاري إعادة التوجيه..." />
  }

  const isLeader = user.role === 'admin' || user.role === 'serviceLeader'
  const isTeacher = user.role === 'classTeacher' || user.role === 'servant'
  const figure = (value?: number, suffix = '') => {
    if (loadingStats) return <Spinner className="text-primary-600" />
    if (!stats?.totalChildren) return <span className="text-base font-medium text-gray-400">لا توجد بيانات</span>
    return `${value || 0}${suffix}`
  }

  return (
    <div className="min-h-screen bg-gray-50" dir="rtl">
      <PageHeader
        back={false}
        logo
        title={
          <>
            <span className="hidden sm:inline">كنيسة الشهيد مار جرجس - بأولاد علي</span>
            <span className="sm:hidden">مار جرجس</span>
          </>
        }
        className={user.assignedClass?.name}
        subtitle="نظام إدارة الكنيسة"
        meta={user.name || user.username}
        actions={
          <Button variant="onDark" size="sm" icon={ArrowLeftOnRectangleIcon} onClick={handleLogout} aria-label="تسجيل الخروج">
            <span className="hidden sm:inline">تسجيل الخروج</span>
          </Button>
        }
      />

      <main className="page-main">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-gray-900 sm:text-2xl">لوحة التحكم الرئيسية</h2>
          <p className="mt-1 text-sm text-gray-600 sm:text-base">
            مرحباً بك {user.name || user.username}. يمكنك الوصول لجميع الخدمات من هنا.
          </p>
        </div>

        {isTeacher && !user.assignedClass?._id && (
          <p role="status" className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">لم يتم تعيين فصل لحسابك. تواصل مع المسؤول لربط الحساب بفصل.</p>
        )}

        {/* Quick Stats */}
        <div className={`mb-10 grid grid-cols-2 gap-3 sm:gap-4 ${isLeader ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>
          <StatCard icon={UserGroupIcon} label="إجمالي الأطفال" value={figure(stats?.totalChildren)} />
          <StatCard icon={CheckCircleIcon} tone="success" label="الحضور اليوم" value={figure(stats?.todayAttendance)} />
          <StatCard icon={XCircleIcon} tone="danger" label="الغياب اليوم" value={figure(stats?.todayAbsence)} />
          <StatCard icon={ChartBarIcon} tone="gold" label="متوسط الحضور" value={figure(stats?.attendanceRate, '%')} />
          {/* الفصول والخدام - لأمين الخدمة والأدمن فقط */}
          {isLeader && <StatCard icon={AcademicCapIcon} label="الفصول" value={loadingStats ? '--' : stats?.totalClasses || 0} />}
          {isLeader && <StatCard icon={UsersIcon} label="الخدام" value={loadingStats ? '--' : stats?.totalServants || 0} />}
        </div>

        {/* Navigation */}
        <div className="space-y-10">
          {sections.map(section => {
            const links = section.links.filter(link => !link.roles || link.roles.includes(user.role))
            return links.length > 0 && (
              <section key={section.title}>
                <SectionTitle icon={section.icon} className="mb-4">{section.title}</SectionTitle>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
                  {links.map(link => (
                    <Link key={link.title} href={link.href} className="card card-link group flex items-center gap-4 p-4 sm:p-5">
                      <IconTile icon={link.icon} tone={section.tone} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold text-gray-900">{link.title}</span>
                        <span className="mt-0.5 block text-sm text-gray-500">{link.text}</span>
                      </span>
                      <ChevronLeftIcon className="h-5 w-5 flex-shrink-0 text-gray-300 transition group-hover:-translate-x-1 group-hover:text-gold-500" aria-hidden="true" />
                    </Link>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      </main>
    </div>
  )
}

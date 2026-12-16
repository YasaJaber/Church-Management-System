'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'react-hot-toast'
import ChildAvatar from '@/components/ChildAvatar'
import { PageLoader, SectionLoader } from '@/components/ui/Loader'
import { useAuth } from '@/context/AuthContextSimple'
import { classesAPI, pointsAPI } from '@/services/api'
import {
  ArrowDownIcon,
  ArrowPathIcon,
  ArrowUpIcon,
  CalendarDaysIcon,
  CheckBadgeIcon,
  Cog6ToothIcon,
  FireIcon,
  GiftIcon,
  PencilSquareIcon,
  PlusIcon,
  StarIcon,
  TrophyIcon,
  UserGroupIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Card, { StatCard } from '@/components/ui/Card'

interface ClassItem {
  _id: string
  name: string
  grade?: string
}

interface Category {
  _id: string
  name: string
}

interface LeaderboardChild {
  _id: string
  name: string
  score: number
  image?: string | null
}

interface PointCycle {
  _id: string
  startedAt: string
}

interface PointEntry {
  _id: string
  points: number
  createdAt: string
  entryType?: 'category' | 'bonus'
  child?: { _id: string; name: string }
  category?: { _id: string; name: string }
}

interface PendingPointEntry {
  childId: string
  categoryId?: string
  entryType: 'category' | 'bonus'
  points: number
}

interface PointsDashboard {
  class: ClassItem
  cycle: PointCycle | null
  categories: Category[]
  leaderboard: LeaderboardChild[]
  bonusByChild?: Record<string, number>
  categoryScoresByKey?: Record<string, number>
  recentEntries: PointEntry[]
}

const roleCanUsePoints = (role?: string) =>
  role === 'admin' || role === 'serviceLeader' || role === 'classTeacher' || role === 'servant'

const formatDate = (date?: string) => {
  if (!date) return '--'
  return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short' }).format(new Date(date))
}

const getLastFridayInput = () => {
  const date = new Date()
  const daysSinceFriday = (date.getDay() + 2) % 7
  date.setDate(date.getDate() - daysSinceFriday)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const isFridayInput = (value: string) => {
  const date = new Date(`${value}T12:00:00`)
  return !Number.isNaN(date.getTime()) && date.getDay() === 5
}

export default function PointsPage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()
  const [classes, setClasses] = useState<ClassItem[]>([])
  const [selectedClassId, setSelectedClassId] = useState('')
  const [selectedDate, setSelectedDate] = useState('')
  const [dashboard, setDashboard] = useState<PointsDashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [newCategory, setNewCategory] = useState('')
  const [editingCategory, setEditingCategory] = useState<Category | null>(null)
  const [editingName, setEditingName] = useState('')
  const [pendingEntries, setPendingEntries] = useState<PendingPointEntry[]>([])

  const isSupervisor = user?.role === 'admin' || user?.role === 'serviceLeader'

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.push('/login')
  }, [isAuthenticated, isLoading, router])

  useEffect(() => {
    setSelectedDate(getLastFridayInput())
  }, [])

  useEffect(() => {
    if (!isLoading && isAuthenticated && !roleCanUsePoints(user?.role)) {
      toast.error('ليس لديك صلاحية للوصول إلى نظام النقاط')
      router.push('/dashboard')
    }
  }, [isAuthenticated, isLoading, router, user?.role])

  const loadClasses = useCallback(async () => {
    const response = await classesAPI.getAllClasses()
    if (!response.success || !response.data?.length) {
      toast.error(response.error || 'لا توجد فصول متاحة')
      return
    }

    const filtered = (response.data as ClassItem[]).filter((item) => {
      const name = item.name.toLowerCase()
      return !name.includes('تجريبي') && !name.includes('اختبار') && !name.includes('test')
    })
    setClasses(filtered)
    const assignedId = user?.assignedClass?._id
    setSelectedClassId(isSupervisor ? filtered[0]?._id || '' : assignedId || filtered[0]?._id || '')
  }, [isSupervisor, user?.assignedClass?._id])

  const loadDashboard = useCallback(async () => {
    if (!selectedClassId || !selectedDate) return
    setLoading(true)
    const response = await pointsAPI.getDashboard(selectedClassId, selectedDate)
    if (response.success) setDashboard(response.data)
    else toast.error(response.error)
    setLoading(false)
  }, [selectedClassId, selectedDate])

  useEffect(() => {
    if (isAuthenticated && user && roleCanUsePoints(user.role)) loadClasses()
  }, [isAuthenticated, user, loadClasses])

  useEffect(() => {
    loadDashboard()
  }, [loadDashboard])

  const savedStatusByKey = useMemo(() => {
    const statuses: Record<string, number> = { ...(dashboard?.categoryScoresByKey || {}) }
    dashboard?.recentEntries.forEach((entry) => {
      const childId = entry.child?._id
      const categoryId = entry.category?._id
      if (!childId || !categoryId) return
      const key = `${childId}:${categoryId}`
      // Fallback for older API responses that do not include the aggregated
      // count map. New responses already contain the exact selected-date sum.
      if (!dashboard?.categoryScoresByKey) statuses[key] = (statuses[key] || 0) + entry.points
    })
    return statuses
  }, [dashboard?.categoryScoresByKey, dashboard?.recentEntries])

  const pendingStatusByKey = useMemo(() => {
    return pendingEntries.reduce<Record<string, number>>((statuses, entry) => {
      if (entry.entryType !== 'category' || !entry.categoryId) return statuses
      const key = `${entry.childId}:${entry.categoryId}`
      statuses[key] = (statuses[key] || 0) + entry.points
      return statuses
    }, {})
  }, [pendingEntries])

  const pendingBonusByChild = useMemo(() => {
    return pendingEntries.reduce<Record<string, number>>((bonuses, entry) => {
      if (entry.entryType !== 'bonus') return bonuses
      bonuses[entry.childId] = (bonuses[entry.childId] || 0) + entry.points
      return bonuses
    }, {})
  }, [pendingEntries])

  const getPointStatus = (childId: string, categoryId: string) =>
    (savedStatusByKey[`${childId}:${categoryId}`] || 0) + (pendingStatusByKey[`${childId}:${categoryId}`] || 0)

  const pendingScoreByChild = useMemo(() => {
    return pendingEntries.reduce<Record<string, number>>((scores, entry) => {
      if (entry.entryType === 'bonus') {
        scores[entry.childId] = (scores[entry.childId] || 0) + entry.points
        return scores
      }
      if (!entry.categoryId) return scores
      scores[entry.childId] = (scores[entry.childId] || 0) + entry.points
      return scores
    }, {})
  }, [pendingEntries, savedStatusByKey])

  const getBonusScore = (childId: string) =>
    (dashboard?.bonusByChild?.[childId] || 0) + (pendingBonusByChild[childId] || 0)

  const displayLeaderboard = useMemo(() => {
    if (!dashboard) return []
    return dashboard.leaderboard
      .map((child) => ({
        ...child,
        pending: pendingScoreByChild[child._id] || 0,
        score: child.score + (pendingScoreByChild[child._id] || 0),
      }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'ar'))
  }, [dashboard, pendingScoreByChild])

  const pendingSummary = useMemo(() => {
    const childNames = new Map((dashboard?.leaderboard || []).map((child) => [child._id, child.name]))
    const categoryNames = new Map((dashboard?.categories || []).map((category) => [category._id, category.name]))
    const items = pendingEntries.map((entry, index) => {
      const key = entry.categoryId ? `${entry.childId}:${entry.categoryId}` : ''
      const savedStatus = entry.entryType === 'bonus' ? 0 : (savedStatusByKey[key] || 0)
      return {
        ...entry,
        index,
        savedStatus,
        delta: entry.points,
        childName: childNames.get(entry.childId) || 'طفل غير معروف',
        categoryName: entry.entryType === 'bonus' ? 'بونص' : (categoryNames.get(entry.categoryId || '') || 'بند غير معروف'),
      }
    })
    return {
      additions: items.reduce((total, item) => total + (item.delta > 0 ? item.delta : 0), 0),
      deductions: items.reduce((total, item) => total + (item.delta < 0 ? Math.abs(item.delta) : 0), 0),
      net: items.reduce((total, item) => total + item.delta, 0),
      items,
    }
  }, [dashboard, pendingEntries, savedStatusByKey])

  const queueEntry = (child: LeaderboardChild, category: Category, points: number) => {
    const key = `${child._id}:${category._id}`
    setPendingEntries((current) => {
      const existingIndex = current.findIndex((entry) => entry.entryType === 'category' && `${entry.childId}:${entry.categoryId}` === key)
      const existingPoints = existingIndex === -1 ? 0 : current[existingIndex].points
      const nextPoints = existingPoints + points
      if (nextPoints === 0) return current.filter((_, index) => index !== existingIndex)
      const nextEntry: PendingPointEntry = { childId: child._id, categoryId: category._id, entryType: 'category', points: nextPoints }
      if (existingIndex === -1) return [...current, nextEntry]
      return current.map((entry, index) => index === existingIndex ? nextEntry : entry)
    })
  }

  const queueBonus = (child: LeaderboardChild, points: number) => {
    setPendingEntries((current) => {
      const existingIndex = current.findIndex((entry) => entry.entryType === 'bonus' && entry.childId === child._id)
      const existing = existingIndex === -1 ? 0 : current[existingIndex].points
      const nextPoints = existing + points
      if (nextPoints === 0) return current.filter((_, index) => index !== existingIndex)
      const nextEntry: PendingPointEntry = { childId: child._id, entryType: 'bonus', points: nextPoints }
      if (existingIndex === -1) return [...current, nextEntry]
      return current.map((entry, index) => index === existingIndex ? nextEntry : entry)
    })
  }

  const removePendingEntry = (index: number) => {
    setPendingEntries((current) => current.filter((_, entryIndex) => entryIndex !== index))
  }

  const savePendingEntries = async () => {
    if (!pendingEntries.length || !selectedClassId || !selectedDate) return
    setSaving(true)
    const response = await pointsAPI.addEntriesBatch({
      classId: selectedClassId,
      date: selectedDate,
      entries: pendingEntries,
    })
    if (response.success) {
      setPendingEntries([])
      toast.success(response.message || 'تم حفظ كل النقاط بنجاح')
      await loadDashboard()
    } else {
      toast.error(response.error)
    }
    setSaving(false)
  }

  const addCategory = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!newCategory.trim()) return
    setSaving(true)
    const response = await pointsAPI.addCategory(selectedClassId, newCategory.trim())
    if (response.success) {
      setNewCategory('')
      toast.success('تمت إضافة بند النقاط')
      await loadDashboard()
    } else toast.error(response.error)
    setSaving(false)
  }

  const saveCategoryName = async () => {
    if (!editingCategory || !editingName.trim()) return
    setSaving(true)
    const response = await pointsAPI.renameCategory(editingCategory._id, editingName.trim())
    if (response.success) {
      setEditingCategory(null)
      toast.success('تم تعديل اسم البند')
      await loadDashboard()
    } else toast.error(response.error)
    setSaving(false)
  }

  const archiveCategory = async (category: Category) => {
    if (!window.confirm(`إخفاء بند «${category.name}» من الجدول؟`)) return
    setSaving(true)
    const response = await pointsAPI.archiveCategory(category._id)
    if (response.success) {
      toast.success('تم إخفاء البند')
      await loadDashboard()
    } else toast.error(response.error)
    setSaving(false)
  }

  const resetCycle = async () => {
    if (!window.confirm('سيتم حفظ الدورة الحالية كسجل وبدء دورة جديدة بنقاط صفر. هل تريد المتابعة؟')) return
    setSaving(true)
    const response = await pointsAPI.resetCycle(selectedClassId)
    if (response.success) {
      toast.success(response.message || 'تم تصفير الدورة، وستبدأ الجديدة مع أول نقطة')
      await loadDashboard()
    } else toast.error(response.error)
    setSaving(false)
  }

  const handleDateChange = (value: string) => {
    if (value && !isFridayInput(value)) {
      toast.error('نظام النقاط مخصص ليوم الجمعة فقط')
      return
    }
    if (pendingEntries.length && !window.confirm('هناك نقاط لم يتم حفظها. تغيير التاريخ سيحذف التعديلات المعلقة. هل تريد المتابعة؟')) return
    setPendingEntries([])
    setSelectedDate(value)
  }

  const handleClassChange = (value: string) => {
    if (pendingEntries.length && !window.confirm('هناك نقاط لم يتم حفظها. تغيير الفصل سيحذف التعديلات المعلقة. هل تريد المتابعة؟')) return
    setPendingEntries([])
    setSelectedClassId(value)
  }

  if (isLoading || (!isAuthenticated && loading)) {
    return <PageLoader message="جاري تحميل نظام النقاط..." />
  }

  return (
    <div className="min-h-screen bg-gray-50 text-right" dir="rtl">
      <PageHeader
        title="نظام النقاط"
        subtitle="سجّل السلوكيات الإيجابية بسهولة، تابع ترتيب أطفال الفصل، واختَر صاحب أعلى نقاط في نهاية الدورة."
        icon={StarIcon}
        className={dashboard?.class?.name}
        meta="دورة ٤ جمعات"
      />
      <main className="page-main">

        <Card className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            {isSupervisor && (
              <label className="min-w-[11rem] flex-1 text-sm font-medium text-gray-700 sm:flex-none">
                <span className="mb-1.5 block">الفصل</span>
                <select
                  value={selectedClassId}
                  onChange={(event) => handleClassChange(event.target.value)}
                  className="input-field"
                  aria-label="اختيار الفصل"
                >
                  {classes.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
                </select>
              </label>
            )}
            <label className="min-w-[11rem] flex-1 text-sm font-medium text-gray-700 sm:flex-none">
              <span className="mb-1.5 block">التاريخ</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(event) => handleDateChange(event.target.value)}
                className="input-field"
                aria-label="اختيار تاريخ تسجيل النقاط"
              />
            </label>
            <Button type="button" variant="secondary" icon={CalendarDaysIcon} onClick={() => handleDateChange(getLastFridayInput())}>
              آخر جمعة
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="success"
              icon={CheckBadgeIcon}
              onClick={savePendingEntries}
              disabled={saving || !pendingEntries.length}
            >
              حفظ الكل{pendingEntries.length ? ` (${pendingEntries.length})` : ''}
            </Button>
            <Button variant="gold" icon={ArrowPathIcon} onClick={resetCycle} disabled={saving || !dashboard?.cycle}>
              بدء دورة جديدة
            </Button>
          </div>
        </Card>
        <div className="mt-4 flex flex-wrap gap-2 text-xs font-medium">
          <span className="rounded-full bg-primary-50 px-3 py-1.5 text-primary-700">{dashboard?.cycle ? `بدأت الدورة ${formatDate(dashboard.cycle.startedAt)}` : 'لم تبدأ الدورة بعد'}</span>
          <span className="rounded-full bg-gold-100 px-3 py-1.5 text-gold-800">التسجيل ليوم {formatDate(selectedDate)}</span>
        </div>

        {loading ? (
          <SectionLoader message="جاري تحميل نقاط الفصل..." className="min-h-[360px]" />
        ) : dashboard ? (
          <>
            <section className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard icon={UserGroupIcon} label="أطفال الفصل" value={dashboard.leaderboard.length} tone="primary" />
              <StatCard icon={FireIcon} label="إجمالي النقاط" value={displayLeaderboard.reduce((sum, child) => sum + child.score, 0)} tone="warning" />
              <StatCard icon={CheckBadgeIcon} label="بنود التقييم" value={dashboard.categories.length} tone="success" />
              <StatCard icon={GiftIcon} label="المتصدر" value={displayLeaderboard[0]?.score || 0} hint={displayLeaderboard[0]?.name || 'لم يبدأ التسجيل'} tone="gold" />
            </section>

            <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
              <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-card">
                <div className="flex flex-col gap-3 border-b border-gray-100 px-5 py-5 dark:border-gray-700 sm:flex-row sm:items-center sm:justify-between sm:px-7">
                  <div>
                    <h2 className="text-xl font-black text-gray-900 dark:text-gray-100">ترتيب الأطفال</h2>
                    <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">اضغط + أو − لكل الأطفال، ثم احفظ كل الحركات مرة واحدة. البونص يتجمع مع كل ضغطة.</p>
                  </div>
                  <div className="inline-flex items-center gap-2 self-start rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                    <TrophyIcon className="h-4 w-4" /> أعلى نقاط يفوز بالجائزة
                  </div>
                  <div className="flex flex-wrap items-center gap-2 self-start text-[11px] font-bold text-gray-500 dark:text-gray-400">
                    <span className="rounded-full bg-green-50 px-2.5 py-1 text-green-700 dark:bg-green-900/30 dark:text-green-300">أخضر رصيد موجب</span>
                    <span className="rounded-full bg-red-50 px-2.5 py-1 text-red-700 dark:bg-red-900/30 dark:text-red-300">أحمر رصيد سالب</span>
                    <span className="rounded-full bg-gold-50 px-2.5 py-1 text-gold-700 dark:bg-gold-900/30 dark:text-gold-300">بونص متجمع</span>
                    <span className="rounded-full bg-gray-100 px-2.5 py-1 dark:bg-gray-800">لم يسجل</span>
                  </div>
                </div>

                {displayLeaderboard.length === 0 ? (
                  <div className="px-6 py-20 text-center text-gray-500 dark:text-gray-400">لا يوجد أطفال نشطون في هذا الفصل.</div>
                ) : (
                  <>
                  {pendingEntries.length > 0 && (
                    <div className="mx-5 mt-4 flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-800 dark:border-amber-800/60 dark:bg-amber-900/20 dark:text-amber-200 sm:mx-7">
                      <span>هناك {pendingEntries.length} حركة معلقة لم تُحفظ بعد.</span>
                      <button type="button" onClick={() => setPendingEntries([])} className="shrink-0 text-amber-700 underline hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-100">مسح التعديلات</button>
                    </div>
                  )}
                  <div className="divide-y divide-gray-100 dark:divide-gray-700">
                    {displayLeaderboard.map((child, index) => (
                      <div key={child._id} className="group px-4 py-4 transition hover:bg-gray-50/80 dark:hover:bg-gray-800/70 sm:px-7">
                        <div className="flex items-center gap-3">
                          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-black ${index === 0 && child.score > 0 ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'}`}>
                            {index < 3 && child.score > 0 ? <TrophyIcon className="h-5 w-5" /> : index + 1}
                          </div>
                          <ChildAvatar name={child.name} image={child.image} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="truncate font-extrabold text-gray-900 dark:text-gray-100">{child.name}</p>
                              {index === 0 && child.score > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">المتصدر</span>}
                            </div>
                            <div className="mt-1 h-1.5 max-w-[260px] overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700">
                              <div className="h-full rounded-full bg-gradient-to-l from-primary-600 to-primary-400 transition-all" style={{ width: `${Math.min(100, Math.max(0, child.score) / Math.max(1, (displayLeaderboard[0]?.score || 1)) * 100)}%` }} />
                            </div>
                          </div>
                          <div className="min-w-[58px] text-center">
                            <span className="block text-xl font-black text-gray-900 dark:text-gray-100">{child.score}</span>
                            {child.pending !== 0 && <span className="block text-[10px] font-bold text-amber-600 dark:text-amber-300">{child.pending > 0 ? '+' : ''}{child.pending} غير محفوظ</span>}
                            <span className="text-[10px] font-bold text-gray-400 dark:text-gray-500">نقطة</span>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2 pr-12 sm:pr-12">
                          {dashboard.categories.map((category) => {
                            const status = getPointStatus(child._id, category._id)
                            const isPending = pendingStatusByKey[`${child._id}:${category._id}`] !== undefined
                            return (
                            <div key={category._id} className={`inline-flex items-center overflow-hidden rounded-xl border shadow-sm ${status > 0 ? 'border-green-300 bg-green-50 dark:border-green-700 dark:bg-green-900/30' : status < 0 ? 'border-red-300 bg-red-50 dark:border-red-700 dark:bg-red-900/30' : 'border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800'} ${isPending ? 'ring-2 ring-amber-300/70 dark:ring-amber-600/60' : ''}`}>
                              <button
                                onClick={() => queueEntry(child, category, -1)}
                                disabled={saving}
                                title={`خصم نقطة: ${category.name}`}
                                className={`flex h-8 w-8 items-center justify-center transition disabled:opacity-50 ${status < 0 ? 'bg-red-500 text-white' : 'text-red-500 hover:bg-red-100 dark:hover:bg-red-900/40'}`}
                              ><ArrowDownIcon className="h-4 w-4" /></button>
                              <span className={`flex max-w-[130px] items-center gap-1 border-x px-2 text-xs font-bold ${status > 0 ? 'border-green-200 text-green-800 dark:border-green-700 dark:text-green-200' : status < 0 ? 'border-red-200 text-red-800 dark:border-red-700 dark:text-red-200' : 'border-gray-100 text-gray-600 dark:border-gray-700 dark:text-gray-300'}`} title={`${category.name}: ${status > 0 ? '+' : ''}${status}`}><span className="truncate">{category.name}</span><span className="shrink-0 font-black">{status > 0 ? '+' : ''}{status}</span></span>
                              <button
                                onClick={() => queueEntry(child, category, 1)}
                                disabled={saving}
                                title={`إضافة نقطة: ${category.name}`}
                                className={`flex h-8 w-8 items-center justify-center transition disabled:opacity-50 ${status > 0 ? 'bg-green-500 text-white' : 'text-green-600 hover:bg-green-100 dark:hover:bg-green-900/40'}`}
                              ><ArrowUpIcon className="h-4 w-4" /></button>
                            </div>
                            )
                          })}
                          <div className={`inline-flex items-center overflow-hidden rounded-xl border shadow-sm ${getBonusScore(child._id) > 0 ? 'border-gold-300 bg-gold-50 dark:border-gold-700 dark:bg-gold-900/30' : getBonusScore(child._id) < 0 ? 'border-red-300 bg-red-50 dark:border-red-700 dark:bg-red-900/30' : 'border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800'} ${pendingBonusByChild[child._id] !== undefined ? 'ring-2 ring-amber-300/70 dark:ring-amber-600/60' : ''}`}>
                            <button
                              onClick={() => queueBonus(child, -1)}
                              disabled={saving}
                              title="خصم نقطة بونص"
                              className={`flex h-8 w-8 items-center justify-center transition disabled:opacity-50 ${getBonusScore(child._id) < 0 ? 'bg-red-500 text-white' : 'text-red-500 hover:bg-red-100 dark:hover:bg-red-900/40'}`}
                            ><ArrowDownIcon className="h-4 w-4" /></button>
                            <span className={`border-x px-2 text-xs font-black ${getBonusScore(child._id) !== 0 ? 'border-gold-200 text-gold-800 dark:border-gold-700 dark:text-gold-200' : 'border-gray-100 text-gray-600 dark:border-gray-700 dark:text-gray-300'}`}>بونص {getBonusScore(child._id) > 0 ? '+' : ''}{getBonusScore(child._id)}</span>
                            <button
                              onClick={() => queueBonus(child, 1)}
                              disabled={saving}
                              title="إضافة نقطة بونص"
                              className={`flex h-8 w-8 items-center justify-center transition disabled:opacity-50 ${getBonusScore(child._id) > 0 ? 'bg-gold-500 text-white' : 'text-gold-600 hover:bg-gold-100 dark:hover:bg-gold-900/40'}`}
                            ><ArrowUpIcon className="h-4 w-4" /></button>
                          </div>
                          {dashboard.categories.length === 0 && <span className="text-xs text-gray-400 dark:text-gray-500">أضف بنودًا من لوحة البنود لبدء التسجيل.</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                  </>
                )}
              </section>

              <aside className="space-y-6">
                {pendingEntries.length > 0 && (
                  <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <CheckBadgeIcon className="h-5 w-5 text-amber-600 dark:text-amber-300" />
                          <h2 className="font-black text-amber-950 dark:text-amber-100">عداد التعديلات</h2>
                        </div>
                        <p className="mt-1 text-xs font-bold text-amber-700/80 dark:text-amber-300/80">التغييرات التي ستُحفظ معًا</p>
                      </div>
                      <span className="rounded-full bg-amber-200 px-3 py-1 text-sm font-black text-amber-900 dark:bg-amber-900/60 dark:text-amber-100">{pendingEntries.length}</span>
                    </div>
                    <div className="mb-4 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-2xl bg-white/80 px-2 py-2 dark:bg-gray-900/70"><span className="block text-lg font-black text-green-600 dark:text-green-300">+{pendingSummary.additions}</span><span className="text-[10px] font-bold text-gray-500 dark:text-gray-400">إضافة</span></div>
                      <div className="rounded-2xl bg-white/80 px-2 py-2 dark:bg-gray-900/70"><span className="block text-lg font-black text-red-600 dark:text-red-300">-{pendingSummary.deductions}</span><span className="text-[10px] font-bold text-gray-500 dark:text-gray-400">خصم</span></div>
                      <div className="rounded-2xl bg-white/80 px-2 py-2 dark:bg-gray-900/70"><span className="block text-lg font-black text-gray-800 dark:text-gray-100">{pendingSummary.net > 0 ? '+' : ''}{pendingSummary.net}</span><span className="text-[10px] font-bold text-gray-500 dark:text-gray-400">الصافي</span></div>
                    </div>
                    <div className="max-h-64 space-y-2 overflow-y-auto pl-1">
                      {pendingSummary.items.slice().reverse().map((item) => (
                        <div key={`${item.index}-${item.childId}-${item.categoryId}`} className="flex items-center gap-2 rounded-2xl bg-white/80 px-3 py-2.5 dark:bg-gray-900/70">
                          <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${item.delta > 0 ? 'bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300' : 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300'}`}>
                            {item.delta > 0 ? <ArrowUpIcon className="h-4 w-4" /> : <ArrowDownIcon className="h-4 w-4" />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-black text-gray-800 dark:text-gray-100">{item.childName}</p>
                            <p className="truncate text-[11px] font-bold text-gray-500 dark:text-gray-400">{item.entryType === 'bonus' ? `${item.categoryName} • ${item.points > 0 ? '+' : ''}${item.points}` : `${item.categoryName} • حركة ${item.points > 0 ? '+' : ''}${item.points}`}</p>
                          </div>
                          <span className={`text-sm font-black ${item.delta > 0 ? 'text-green-600 dark:text-green-300' : 'text-red-600 dark:text-red-300'}`} title="التغيير الفعلي في الإجمالي">{item.delta > 0 ? '+' : ''}{item.delta}</span>
                          <button type="button" onClick={() => removePendingEntry(item.index)} className="text-gray-400 transition hover:text-red-600 dark:text-gray-500 dark:hover:text-red-300" title="تراجع عن الحركة" aria-label={`التراجع عن حركة ${item.childName}`}><XMarkIcon className="h-4 w-4" /></button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
                <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-card">
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Cog6ToothIcon className="h-5 w-5 text-primary-600" />
                      <h2 className="font-black text-gray-900 dark:text-gray-100">بنود النقاط</h2>
                    </div>
                    <span className="rounded-full bg-primary-50 px-2 py-1 text-xs font-bold text-primary-700 dark:bg-primary-900/30 dark:text-primary-300">{dashboard.categories.length} بنود</span>
                  </div>
                  <form onSubmit={addCategory} className="mb-4 flex gap-2">
                    <input value={newCategory} onChange={(event) => setNewCategory(event.target.value)} placeholder="مثال: حضور القداس" className="input-field min-w-0 flex-1" aria-label="اسم بند نقاط جديد" />
                    <Button size="icon" className="h-11 w-11 shrink-0" disabled={saving || !newCategory.trim()} title="إضافة بند"><PlusIcon className="h-5 w-5" /></Button>
                  </form>
                  <div className="space-y-2">
                    {dashboard.categories.map((category) => (
                      <div key={category._id} className="flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2.5 dark:bg-gray-800">
                        <span className="h-2 w-2 rounded-full bg-primary-500" />
                        {editingCategory?._id === category._id ? (
                          <input autoFocus value={editingName} onChange={(event) => setEditingName(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && saveCategoryName()} className="input-field min-w-0 flex-1" />
                        ) : <span className="min-w-0 flex-1 truncate text-sm font-bold text-gray-700 dark:text-gray-200">{category.name}</span>}
                        {editingCategory?._id === category._id ? (
                          <><button onClick={saveCategoryName} className="text-green-600" title="حفظ"><CheckBadgeIcon className="h-5 w-5" /></button><button onClick={() => setEditingCategory(null)} className="text-gray-400" title="إلغاء"><XMarkIcon className="h-5 w-5" /></button></>
                        ) : (
                          <><button onClick={() => { setEditingCategory(category); setEditingName(category.name) }} className="text-gray-400 transition hover:text-primary-600" title="تعديل"><PencilSquareIcon className="h-4 w-4" /></button><button onClick={() => archiveCategory(category)} className="text-gray-400 transition hover:text-red-600" title="إخفاء البند"><XMarkIcon className="h-4 w-4" /></button></>
                        )}
                      </div>
                    ))}
                  </div>
                  <p className="mt-4 text-xs leading-5 text-gray-400 dark:text-gray-500">كل ضغطة على زر الإضافة أو الخصم تغيّر عداد البند بنقطة واحدة، ويمكنك تكرار الضغط على نفس البند.</p>
                </section>

                <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-card">
                  <div className="mb-4 flex items-center gap-2"><CalendarDaysIcon className="h-5 w-5 text-primary-500" /><h2 className="font-black text-gray-900 dark:text-gray-100">حركات {formatDate(selectedDate)}</h2></div>
                  <div className="space-y-3">
                    {dashboard.recentEntries.slice(0, 6).map((entry) => (
                      <div key={entry._id} className="flex items-start gap-3">
                        <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${entry.points > 0 ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-600'}`}>
                          {entry.points > 0 ? <ArrowUpIcon className="h-4 w-4" /> : <ArrowDownIcon className="h-4 w-4" />}
                        </div>
                        <div className="min-w-0 flex-1"><p className="truncate text-xs font-extrabold text-gray-700 dark:text-gray-200">{entry.child?.name || 'طفل'} • {entry.entryType === 'bonus' ? 'بونص' : (entry.category?.name || 'بند')}</p><p className="mt-0.5 text-[11px] text-gray-400 dark:text-gray-500">{formatDate(entry.createdAt)}</p></div>
                        <span className={`text-sm font-black ${entry.points > 0 ? 'text-green-600' : 'text-red-600'}`}>{entry.points > 0 ? '+' : ''}{entry.points}</span>
                      </div>
                    ))}
                    {dashboard.recentEntries.length === 0 && <p className="py-4 text-center text-xs text-gray-400 dark:text-gray-500">لا توجد حركات مسجلة بعد.</p>}
                  </div>
                </section>
              </aside>
            </div>
          </>
        ) : null}
      </main>
    </div>
  )
}

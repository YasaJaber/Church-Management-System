'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect, useRef } from 'react'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { toast } from 'react-hot-toast'
import { ButtonLoader, PageLoader, SectionLoader } from '@/components/ui/Loader'
import AttendanceModal from '@/components/AttendanceModal'
import ChildAvatar from '@/components/ChildAvatar'
import { useAttendanceSync, type SavedAttendance, type Status } from './useAttendanceSync'
import { classesAPI, attendanceAPI } from '@/services/api'
import {
  CalendarIcon,
  ChatBubbleLeftEllipsisIcon,
  CheckCircleIcon,
  ClipboardDocumentCheckIcon,
  DocumentCheckIcon,
  ExclamationTriangleIcon,
  MagnifyingGlassIcon,
  TrashIcon,
  UserGroupIcon,
  XCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Card, { IconText } from '@/components/ui/Card'
import Modal from '@/components/ui/Modal'

interface Child {
  _id: string
  name: string
  classId: string
  className?: string
  isPresent?: boolean
  attendanceId?: string
  notes?: string
  hasAttendanceRecord?: boolean // جديد: لمعرفة إذا كان له تسجيل حضور أصلاً
  // Image fields
  image?: string | null
  thumbnail?: string | null
  optimizedImage?: string | null
}

interface Class {
  _id: string
  name: string
}

interface AttendanceSession {
  today: string
  date: string
  group: Class
  children: Child[]
}

const sessionKey = (id: string) => 'attendance:session:' + id

function activeClasses(groups: Class[]) {
  return groups.filter(group => !/تجريبي|اختبار|test|experimental/i.test(group.name))
}

function readSession(id: string): AttendanceSession | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(sessionKey(id)) || 'null')
    if (saved?.today === new Date().toISOString().slice(0, 10) && Array.isArray(saved.children)) return saved
  } catch { /* The browser may have disabled session storage. */ }
}

function savedStatus(child: Child) {
  if (!child.hasAttendanceRecord) return null
  return child.isPresent ? 'present' : 'absent'
}

function applySavedAttendance(children: Child[], saved: Map<string, SavedAttendance>) {
  return children.map(child => {
    const record = saved.get(child._id)
    if (!record) return child
    return {
      ...child,
      isPresent: record.status === 'present',
      hasAttendanceRecord: true,
      attendanceId: record.attendanceId,
      notes: record.notes ?? child.notes ?? '',
    }
  })
}

export default function AttendancePage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()

  const [children, setChildren] = useState<Child[]>([])
  const [classes, setClasses] = useState<Class[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedClass, setSelectedClass] = useState('')
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0])
  const [saving, setSaving] = useState(false)
  const [attendanceModal, setAttendanceModal] = useState<{
    isOpen: boolean
    child: Child | null
  }>({
    isOpen: false,
    child: null
  })

  // Batch mode state
  const [batchMode, setBatchMode] = useState(false)
  const [cachedRoster, setCachedRoster] = useState(false)
  const [snapshotFailed, setSnapshotFailed] = useState(false)
  const requestId = useRef(0)
  const confirmedWhileLoading = useRef(new Map<string, SavedAttendance>())
  const sync = useAttendanceSync(user?._id, { classId: selectedClass, date: selectedDate }, (scope, records) => {
    if (scope.classId !== selectedClass || scope.date !== selectedDate) return
    const saved = new Map(records.map(record => [record.childId, record]))
    if (loading) records.forEach(record => confirmedWhileLoading.current.set(record.childId, record))
    setChildren(prev => applySavedAttendance(prev, saved))
  })

  // Delete day confirmation dialog state
  const [showDeleteDayDialog, setShowDeleteDayDialog] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')

  // Search state
  const [searchQuery, setSearchQuery] = useState('')
  const [deletingDay, setDeletingDay] = useState(false)

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login')
    }
  }, [isAuthenticated, isLoading, router])

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return
    if (!('serviceWorker' in navigator)) {
      setSnapshotFailed(true)
      return
    }
    const bundle = performance.getEntriesByType('resource').find(entry => entry.name.includes('/app/attendance/page-'))
    const build = bundle?.name.split('/').pop() || 'v1'
    navigator.serviceWorker.register('/attendance-sw.js?build=' + encodeURIComponent(build), {
      scope: '/attendance/',
    }).catch(() => setSnapshotFailed(true))
  }, [])

  useEffect(() => {
    if (!isAuthenticated || !user) return
    let active = true
    const session = readSession(user._id)
    const assigned = user.role === 'classTeacher' || user.role === 'servant'
    async function loadClasses() {
      let groups: Class[] = []
      if (assigned && user?.assignedClass) {
        groups = [{ _id: user.assignedClass._id, name: user.assignedClass.name }]
      } else if (!assigned) {
        const response = await classesAPI.getAllClasses()
        if (!active) return
        if (response.success) {
          groups = activeClasses(response.data || [])
        } else if (session) {
          groups = [session.group]
          window.addEventListener('online', restoreClassOptions, { once: true })
        } else toast.error('فشل في تحميل بيانات الفصول')
      }
      const restore = session && groups.some(group => group._id === session.group._id)
      setClasses(groups)
      setSelectedClass(restore ? session.group._id : groups[0]?._id || '')
      if (restore) {
        setSelectedDate(session.date)
        setBatchMode(true)
      }
      if (!groups.length) setLoading(false)
    }
    async function restoreClassOptions() {
      const response = await classesAPI.getAllClasses()
      if (active && response.success) setClasses(activeClasses(response.data || []))
    }
    loadClasses()
    return () => {
      active = false
      window.removeEventListener('online', restoreClassOptions)
    }
  }, [isAuthenticated, user])

  useEffect(() => {
    if (selectedClass && selectedDate) loadAttendanceData()
    else setChildren([])
    return () => { requestId.current++ }
  }, [selectedClass, selectedDate])

  useEffect(() => {
    if (!user || !batchMode || loading || !children.length) return
    const group = classes.find(item => item._id === selectedClass)
    if (!group) return
    try {
      // Only keep the current class in this tab. No images, phone numbers or auth tokens.
      const snapshot: AttendanceSession = {
        today: new Date().toISOString().slice(0, 10), date: selectedDate,
        group: { _id: group._id, name: group.name },
        children: children.map(({ _id, name, classId, className, isPresent, hasAttendanceRecord, attendanceId, notes }) =>
          ({ _id, name, classId, className, isPresent, hasAttendanceRecord, attendanceId, notes })),
      }
      sessionStorage.setItem(sessionKey(user._id), JSON.stringify(snapshot))
    } catch { setSnapshotFailed(true) }
  }, [batchMode, loading, children, selectedDate, selectedClass, classes, user])

  useEffect(() => {
    if (!sync.online || !cachedRoster || sync.current.size || !batchMode) return
    const timer = setTimeout(() => loadAttendanceData(), 1000)
    return () => clearTimeout(timer)
  }, [cachedRoster, sync.online, sync.current.size, batchMode, selectedClass, selectedDate])

  const loadAttendanceData = async () => {
    if (!selectedDate || !selectedClass || !user) return
    const id = ++requestId.current
    confirmedWhileLoading.current.clear()
    setLoading(true)
    const response = await attendanceAPI.getChildrenWithStatus(selectedDate, selectedClass)
    if (id !== requestId.current) return
    let roster: Child[] = []
    if (response.success && response.data) {
      roster = response.data.map((child: any) => ({
        _id: child._id,
        name: child.name,
        classId: child.class?._id || child.classId,
        className: child.className,
        isPresent: child.attendance ? child.attendance.status === 'present' : undefined,
        attendanceId: child.attendance?._id,
        notes: child.attendance?.notes || '',
        hasAttendanceRecord: !!child.attendance,
        image: child.image || null,
        thumbnail: child.thumbnail || null,
        optimizedImage: child.optimizedImage || null,
      }))
      setCachedRoster(false)
    } else {
      const session = readSession(user._id)
      if (session && session.date === selectedDate && session.group._id === selectedClass &&
          (!response.status || response.status >= 500 || response.status === 429)) {
        roster = session.children
        setCachedRoster(true)
      } else {
        toast.error(response.error || 'فشل في تحميل بيانات الحضور')
        setCachedRoster(false)
      }
    }
    setChildren(applySavedAttendance(roster, confirmedWhileLoading.current))
    setLoading(false)
  }

  const openAttendanceModal = (child: Child) => {
    setAttendanceModal({
      isOpen: true,
      child
    })
  }

  const closeAttendanceModal = () => {
    setAttendanceModal({
      isOpen: false,
      child: null
    })
  }

  const handleAttendanceSave = async (childId: string, status: 'present' | 'absent', notes?: string) => {
    const childIndex = children.findIndex(c => c._id === childId)
    if (childIndex === -1) return

    const child = children[childIndex]

    // Optimistically update UI
    const updatedChildren = [...children]
    updatedChildren[childIndex] = {
      ...child,
      isPresent: status === 'present',
      hasAttendanceRecord: true,
      notes: notes || ''
    }
    setChildren(updatedChildren)

    try {
      const response = await attendanceAPI.markAttendance({
        childId,
        date: selectedDate,
        status,
        classId: selectedClass,
        notes
      })

      if (!response.success) {
        throw new Error(response.error || 'فشل في تسجيل الحضور')
      }


    } catch (error: any) {
      console.error('Error saving attendance:', error)

      // Revert UI change on error
      const revertedChildren = [...children]
      revertedChildren[childIndex] = child
      setChildren(revertedChildren)

      throw error // Re-throw to let modal handle the error
    }
  }

  const handleAttendanceDelete = async (childId: string) => {
    const childIndex = children.findIndex(c => c._id === childId)
    if (childIndex === -1) return

    const child = children[childIndex]

    // Optimistically update UI - remove attendance record
    const updatedChildren = [...children]
    updatedChildren[childIndex] = {
      ...child,
      isPresent: undefined,
      hasAttendanceRecord: false,
      notes: '',
      attendanceId: undefined
    }
    setChildren(updatedChildren)

    try {
      const response = await attendanceAPI.deleteAttendance(childId, selectedDate)

      if (!response.success) {
        throw new Error(response.error || 'فشل في مسح تسجيل الحضور')
      }


    } catch (error: any) {
      console.error('Error deleting attendance:', error)

      // Revert UI change on error
      const revertedChildren = [...children]
      revertedChildren[childIndex] = child
      setChildren(revertedChildren)

      throw error // Re-throw to let modal handle the error
    }
  }

  const markAllPresent = async () => {
    if (!selectedClass || !selectedDate || saving) return

    setSaving(true)
    try {
      const response = await attendanceAPI.markAllPresent(selectedClass, selectedDate)

      if (response.success) {
        toast.success('تم تسجيل حضور جميع الأطفال')
        const records: SavedAttendance[] = response.data.successful ?? []
        const saved = new Map(records.map(record => [record.childId, record]))
        if (saved.size === children.length && children.every(child => saved.has(child._id))) {
          setChildren(applySavedAttendance(children, saved))
        } else {
          // The class roster changed, or the server only returned a count.
          await loadAttendanceData()
        }
      } else {
        toast.error(response.error || 'فشل في تسجيل الحضور الجماعي')
      }
    } catch (error) {
      console.error('Error marking all present:', error)
      toast.error('حدث خطأ في تسجيل الحضور الجماعي')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteDayAttendance = async () => {
    if (!selectedDate || deletingDay) return

    // التحقق من كتابة كلمة التأكيد
    if (deleteConfirmText !== 'مسح') {
      toast.error('يرجى كتابة "مسح" للتأكيد')
      return
    }

    setDeletingDay(true)
    try {
      const response = await attendanceAPI.deleteAttendanceByDay(selectedDate, selectedClass)

      if (response.success) {
        toast.success(`تم مسح ${response.data.deletedCount} سجل حضور بنجاح`)
        setShowDeleteDayDialog(false)
        setDeleteConfirmText('')
        loadAttendanceData()
      } else {
        toast.error(response.error || 'فشل في مسح سجلات الحضور')
      }
    } catch (error) {
      console.error('Error deleting day attendance:', error)
      toast.error('حدث خطأ في مسح سجلات الحضور')
    } finally {
      setDeletingDay(false)
    }
  }

  const statusOf = (child: Child) => sync.current.get(child._id)?.status ?? savedStatus(child)

  const markChildren = (targets: Child[], status: Status) => {
    const changes = targets.filter(child => statusOf(child) !== status || sync.current.get(child._id)?.error)
    if (changes.length) sync.enqueue(changes.map(child => ({ childId: child._id, status })))
  }

  const finishBatch = () => {
    if (user) {
      try { sessionStorage.removeItem(sessionKey(user._id)) } catch { setSnapshotFailed(true) }
    }
    setBatchMode(false)
  }

  const renderBatchControls = () => {
    const errors = sync.pending.filter(row => row.error)
    const pending = sync.pending.length
    if (!batchMode && !pending) return null
    return (
      <section className="mb-6 rounded-xl border border-primary-200 bg-primary-50 p-4">
        {batchMode && (
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-semibold text-primary-900">
              <DocumentCheckIcon className="h-5 w-5" />
              التسجيل الجماعي
            </h3>
            <Button variant="secondary" size="sm" className="border-primary-200" onClick={finishBatch}>
              إنهاء التسجيل
            </Button>
          </div>
        )}
        <div role="status" className="my-2 text-sm leading-6">
          <p className={errors.length ? 'text-red-700' : pending || !sync.online ? 'text-amber-800' : 'text-green-800'}>
            {!sync.online ? 'الإنترنت مفصول. هنبعت التسجيلات تلقائيًا لما الاتصال يرجع.'
              : errors.length ? 'فيه تسجيلات محتاجة مراجعة.'
              : pending ? (sync.sending.size ? 'جاري الحفظ على السيرفر…' : 'في انتظار المزامنة التلقائية…')
              : 'الحفظ تلقائي بمجرد اختيار حاضر أو غائب.'}
          </p>
          {pending > 0 && (
            <div className="flex flex-wrap items-center gap-3 text-amber-900">
              <span>{sync.storageFailed ? 'لم يتأكد الحفظ' : 'محفوظ على الجهاز فقط'} ({pending})</span>
              {sync.online && !sync.sending.size && (
                <button className="font-semibold underline" onClick={sync.retry}>إعادة المحاولة</button>
              )}
            </div>
          )}
          {pending > sync.current.size && <p>فيه {pending - sync.current.size} تسجيلات معلّقة لفصل أو تاريخ تاني.</p>}
          {sync.storageFailed && <p className="text-red-700">تعذر التخزين في المتصفح. خليك في الصفحة لحد ما الحفظ يتأكد.</p>}
          {snapshotFailed && <p className="text-amber-800">فتح القائمة من غير إنترنت بعد التحديث ممكن ما يشتغلش على المتصفح ده.</p>}
          {cachedRoster && <p>بتشوف آخر نسخة من قائمة الفصل على الجهاز.</p>}
        </div>
        {errors.map(row => (
          <div key={row.revision} className="mb-3 text-sm text-red-800">
            <p>{classes.find(group => group._id === row.classId)?.name} · {row.date} · {children.find(child => child._id === row.childId)?.name || 'طفل غير متاح'}</p>
            <p>{row.error}</p>
            <button className="underline" onClick={() => {
              if (window.confirm('تجاهل التغيير المعلّق على الجهاز؟ لن يتم حذف أي سجل من السيرفر.')) sync.discard(row)
            }}>تجاهل التغيير المعلّق</button>
          </div>
        ))}
        {batchMode && (
          <div className="flex flex-wrap gap-2">
            <Button variant="softSuccess" size="sm" onClick={() => markChildren(children, 'present')} disabled={loading}>
              تسجيل الكل حاضر
            </Button>
            <Button variant="softDanger" size="sm" onClick={() => markChildren(children, 'absent')} disabled={loading}>
              تسجيل الكل غائب
            </Button>
          </div>
        )}
      </section>
    )
  }

  // Render child row for batch mode
  const renderChildRowBatch = (child: Child) => {
    const pending = sync.current.get(child._id)
    const currentStatus = statusOf(child)

    return (
      <Card padding="sm" key={child._id}>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            {/* Child Image */}
            <ChildAvatar name={child.name} image={child.image} />
            <div>
              <h3 className="font-medium text-gray-900">{child.name}</h3>
              <p className="text-sm text-gray-500">{child.className}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={() => markChildren([child], 'present')}
              aria-pressed={currentStatus === 'present'}
              className={`p-2 rounded-full transition-colors ${currentStatus === "present"
                  ? "bg-green-100 text-green-600 ring-2 ring-green-300"
                  : "bg-gray-100 text-gray-400 hover:bg-green-50 hover:text-green-500"
                }`}
              title="حاضر"
            >
              <CheckCircleIcon className="h-5 w-5" />
            </button>
            <button
              onClick={() => markChildren([child], 'absent')}
              aria-pressed={currentStatus === 'absent'}
              className={`p-2 rounded-full transition-colors ${currentStatus === "absent"
                  ? "bg-red-100 text-red-600 ring-2 ring-red-300"
                  : "bg-gray-100 text-gray-400 hover:bg-red-50 hover:text-red-500"
                }`}
              title="غائب"
            >
              <XCircleIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div>
          <textarea
            disabled={!currentStatus}
            value={pending?.notes ?? child.notes ?? ''}
            onChange={e => currentStatus && sync.enqueue([{ childId: child._id, status: currentStatus, notes: e.target.value }], 650)}
            aria-label={`ملاحظات ${child.name}`}
            placeholder={currentStatus ? 'ملاحظات...' : 'حدّد حاضر أو غائب الأول'}
            className="input-field resize-none"
            rows={2}
          />
          <p className={`mt-1 text-xs ${pending?.error ? 'text-red-700' : pending ? 'text-amber-800' : currentStatus ? 'text-green-700' : 'text-gray-500'}`}>
            {pending ? pending.error || (sync.sending.has(pending.revision) ? 'جاري الحفظ…'
              : sync.storageFailed ? 'لم يتأكد الحفظ' : 'محفوظ على الجهاز فقط')
              : currentStatus ? 'تم الحفظ على السيرفر' : 'لم يُسجل'}
          </p>
        </div>
      </Card>
    );
  };

  // فلترة الأطفال حسب البحث
  const filteredChildren = children.filter(child =>
    child.name.toLowerCase().includes(searchQuery.toLowerCase())
  )

  // حساب الإحصائيات
  const presentCount = children.filter(child => statusOf(child) === 'present').length
  const absentCount = children.filter(child => statusOf(child) === 'absent').length
  const notRecordedCount = children.length - presentCount - absentCount
  const totalCount = children.length
  const attendanceRate = totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0

  if (isLoading) {
    return <PageLoader message="جاري تحميل بيانات الحضور..." />
  }

  if (!isAuthenticated) {
    return null
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <PageHeader
        title="تسجيل الحضور"
        icon={ClipboardDocumentCheckIcon}
        className={user?.assignedClass?.name}
        meta={new Date().toLocaleTimeString('ar-EG')}
        actions={!batchMode && (
          <Button
            variant="gold"
            size="sm"
            icon={DocumentCheckIcon}
            onClick={() => setBatchMode(true)}
            disabled={loading || saving || !selectedClass || !selectedDate || !children.length}
          >
            <span className="hidden sm:inline">التسجيل الجماعي</span>
            <span className="sm:hidden">جماعي</span>
          </Button>
        )}
      />

      {/* Main Content */}
      <main className="page-main">
        {/* Controls */}
        <Card className="mb-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            {/* Class Selection - مخفي للمدرسين */}
            {(user?.role === 'admin' || user?.role === 'serviceLeader') && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  الفصل
                </label>
                <select
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                  className="input-field"
                  title="اختر الفصل"
                  disabled={batchMode || saving}
                >
                  <option value="">اختر الفصل</option>
                  {classes.map(classItem => (
                    <option key={classItem._id} value={classItem._id}>
                      {classItem.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* عرض اسم الفصل للمدرسين */}
            {((user?.role === 'classTeacher' || user?.role === 'servant') && user?.assignedClass) && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  الفصل
                </label>
                <div className="input-field bg-gray-50 text-gray-700">
                  {user.assignedClass.name}
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                التاريخ
              </label>
              <div className="relative">
                <CalendarIcon className="w-5 h-5 absolute right-3 top-3 text-gray-400" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="input-field pr-10"
                  title="اختر التاريخ"
                  disabled={batchMode || saving}
                />
              </div>
            </div>

            {!batchMode && <div className="flex items-end">
              <Button
                variant="success"
                className="w-full"
                icon={saving ? undefined : CheckCircleIcon}
                onClick={markAllPresent}
                disabled={saving || loading || sync.current.size > 0 || !selectedDate || !selectedClass || children.length === 0}
              >
                {saving ? <ButtonLoader>جاري الحفظ...</ButtonLoader> : 'تسجيل حضور الكل'}
              </Button>
            </div>}
          </div>

          {/* Delete Day Attendance Button */}
          {!batchMode && selectedClass && (presentCount > 0 || absentCount > 0) && (
            <div className="mt-4 pt-4 border-t border-gray-200">
              <Button
                variant="softDanger"
                className="w-full"
                icon={TrashIcon}
                onClick={() => setShowDeleteDayDialog(true)}
                disabled={saving || deletingDay || sync.current.size > 0}
              >
                مسح الحضور في هذا اليوم
              </Button>
              <p className="text-xs text-red-600 text-center mt-2">
                هذا الإجراء سيمسح كل سجلات الحضور في هذا التاريخ نهائياً
              </p>
            </div>
          )}

          {/* Statistics */}
          {selectedClass && children.length > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-4 border-t">
              <div className="text-center">
                <div className="text-2xl font-bold text-green-600">{presentCount}</div>
                <div className="text-sm text-gray-600">حاضر</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-red-600">{absentCount}</div>
                <div className="text-sm text-gray-600">غائب</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-gray-600">{notRecordedCount}</div>
                <div className="text-sm text-gray-600">لم يُسجل</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-primary-600">{attendanceRate}%</div>
                <div className="text-sm text-gray-600">نسبة الحضور</div>
              </div>
            </div>
          )}
        </Card>

        {/* Batch Controls */}
        {renderBatchControls()}

        {/* Children List */}
        {loading ? (
          <Card padding="lg">
            <SectionLoader message="جاري تحميل قائمة الأطفال..." />
          </Card>
        ) : !selectedClass ? (
          <Card padding="lg">
            <div className="text-center text-gray-500">
              <UserGroupIcon className="w-12 h-12 mx-auto mb-4 text-gray-300" />
              <p>يرجى اختيار فصل لبدء تسجيل الحضور</p>
            </div>
          </Card>
        ) : children.length === 0 ? (
          <Card padding="lg">
            <div className="text-center text-gray-500">
              <UserGroupIcon className="w-12 h-12 mx-auto mb-4 text-gray-300" />
              <p>لا توجد أطفال مسجلين في هذا الفصل</p>
            </div>
          </Card>
        ) : (
          <Card padding="none" className="overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <h2 className="text-lg font-medium text-gray-900">
                  قائمة أطفال {classes.find(c => c._id === selectedClass)?.name}
                </h2>
                {/* Search Input */}
                <div className="relative">
                  <MagnifyingGlassIcon className="w-5 h-5 absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ابحث عن طفل..."
                    className="input-field sm:w-64 pl-8 pr-10"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute left-2 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      title="مسح البحث"
                    >
                      <XMarkIcon className="w-5 h-5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {batchMode ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-6">
                {filteredChildren.length === 0 ? (
                  <div className="col-span-full text-center py-8 text-gray-500">
                    <MagnifyingGlassIcon className="w-12 h-12 mx-auto mb-4 text-gray-300" />
                    <p>لا توجد نتائج للبحث "{searchQuery}"</p>
                  </div>
                ) : (
                  filteredChildren.map((child) => renderChildRowBatch(child))
                )}
              </div>
            ) : (
              <div className="divide-y divide-gray-200">
                {filteredChildren.length === 0 ? (
                  <div className="text-center py-8 text-gray-500">
                    <MagnifyingGlassIcon className="w-12 h-12 mx-auto mb-4 text-gray-300" />
                    <p>لا توجد نتائج للبحث "{searchQuery}"</p>
                  </div>
                ) : (
                  filteredChildren.map((child) => (
                    <div
                      key={child._id}
                      className={`flex items-center justify-between p-4 hover:bg-gray-50 transition-colors ${child.hasAttendanceRecord
                          ? child.isPresent
                            ? 'bg-green-50 border-r-4 border-green-500'
                            : 'bg-red-50 border-r-4 border-red-500'
                          : 'bg-gray-50 border-r-4 border-gray-300'
                        }`}
                    >
                      <div className="flex items-center gap-3">
                        {/* Child Image with preview button */}
                        <ChildAvatar name={child.name} image={child.image} />
                        <div>
                          <div className="text-sm font-medium text-gray-900">
                            {child.name}
                          </div>
                          <div className="text-xs text-gray-500">
                            {child.className}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center space-x-3 space-x-reverse">
                        {/* عرض حالة الحضور */}
                        {sync.current.has(child._id) ? (
                          <span className="px-2 py-1 text-xs rounded-full bg-amber-100 text-amber-900">
                            {statusOf(child) === 'present' ? 'حاضر' : 'غائب'} · معلّق
                          </span>
                        ) : child.hasAttendanceRecord ? (
                          <span className={`px-2 py-1 text-xs rounded-full ${child.isPresent
                              ? 'bg-green-100 text-green-800'
                              : 'bg-red-100 text-red-800'
                            }`}>
                            {child.isPresent ? 'حاضر' : 'غائب'}
                            {child.notes && (
                              <ChatBubbleLeftEllipsisIcon className="mr-1 inline h-3.5 w-3.5" title={child.notes} aria-label="توجد ملاحظة" />
                            )}
                          </span>
                        ) : (
                          <span className="px-2 py-1 text-xs rounded-full bg-gray-100 text-gray-600">
                            لم يُسجل
                          </span>
                        )}

                        {/* زر تسجيل الحضور */}
                        <Button
                          size="sm"
                          onClick={() => openAttendanceModal(child)}
                          disabled={saving || sync.current.size > 0}
                          title="تسجيل الحضور"
                        >
                          {child.hasAttendanceRecord ? 'تعديل' : 'تسجيل'}
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </Card>
        )}
      </main>

      {/* Attendance Modal - only show in normal mode */}
      {!batchMode && (
        <AttendanceModal
          isOpen={attendanceModal.isOpen}
          onClose={closeAttendanceModal}
          child={attendanceModal.child || { _id: '', name: '' }}
          onSave={handleAttendanceSave}
          onDelete={handleAttendanceDelete}
        />
      )}


      {/* Delete Day Confirmation Dialog */}
      {showDeleteDayDialog && (
        <Modal
          open
          title="تأكيد مسح الحضور"
          description="عملية لا يمكن التراجع عنها"
          busy={deletingDay}
          onClose={() => {
            setShowDeleteDayDialog(false)
            setDeleteConfirmText('')
          }}
        >
            

            <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-xl">
              <p className="mb-2 text-sm font-bold text-red-800">
                <IconText icon={ExclamationTriangleIcon}>تحذير: هذا الإجراء خطير!</IconText>
              </p>
              <ul className="text-sm text-red-700 space-y-1 list-disc list-inside">
                <li>سيتم مسح <strong>كل</strong> سجلات الحضور في التاريخ: <strong>{selectedDate}</strong></li>
                <li>المسح نهائي من قاعدة البيانات</li>
                <li>لا يمكن استرجاع البيانات بعد المسح</li>
                <li>سيعود الأطفال كأن الحضور لم يُسجل أصلاً</li>
              </ul>
            </div>

            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                للتأكيد، اكتب كلمة "<strong className="text-red-600">مسح</strong>" في الحقل أدناه:
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder='اكتب "مسح" للتأكيد'
                className="input-field"
                disabled={deletingDay}
              />
            </div>

            <div className="flex gap-3">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => {
                  setShowDeleteDayDialog(false)
                  setDeleteConfirmText('')
                }}
                disabled={deletingDay}
              >
                إلغاء
              </Button>
              <Button
                variant="danger"
                className="flex-1"
                icon={deletingDay ? undefined : TrashIcon}
                onClick={handleDeleteDayAttendance}
                disabled={deletingDay || deleteConfirmText !== 'مسح'}
              >
                {deletingDay ? <ButtonLoader>جاري المسح...</ButtonLoader> : 'مسح نهائياً'}
              </Button>
            </div>
          </Modal>
      )}
    </div>
  )
}

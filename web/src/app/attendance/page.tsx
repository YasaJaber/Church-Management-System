'use client'

export const dynamic = 'force-dynamic'




import { useState, useEffect, useRef } from 'react'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { toast } from 'react-hot-toast'
import PageBackButton from '@/components/ui/PageBackButton'
import {
  CheckCircleIcon,
  XCircleIcon,
  CalendarIcon,
  UserGroupIcon,
  ClockIcon,
  DocumentCheckIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
  EyeIcon,
  UserIcon
} from '@heroicons/react/24/outline'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import AttendanceModal from '@/components/AttendanceModal'
import ImageModal from '@/components/ImageModal'
import { useAttendanceSync, type SavedAttendance, type Status } from './useAttendanceSync'
import { classesAPI, attendanceAPI } from '@/services/api'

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

  // Image modal state
  const [imageModal, setImageModal] = useState<{
    isOpen: boolean
    imageUrl: string | null
    childName: string
  }>({
    isOpen: false,
    imageUrl: null,
    childName: ''
  })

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
      <section className="mb-6 rounded-lg border border-blue-200 bg-blue-50 p-4">
        {batchMode && (
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-semibold text-blue-900">
              <DocumentCheckIcon className="h-5 w-5" />
              التسجيل الجماعي
            </h3>
            <button onClick={finishBatch} className="rounded-md bg-white px-3 py-2 text-sm text-blue-800 border border-blue-200">
              إنهاء التسجيل
            </button>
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
            <button onClick={() => markChildren(children, 'present')}
              disabled={loading}
              className="px-3 py-2 bg-green-100 text-green-800 rounded-md text-sm hover:bg-green-200">
              تسجيل الكل حاضر
            </button>
            <button onClick={() => markChildren(children, 'absent')}
              disabled={loading}
              className="px-3 py-2 bg-red-100 text-red-800 rounded-md text-sm hover:bg-red-200">
              تسجيل الكل غائب
            </button>
          </div>
        )}
      </section>
    )
  }

  // Open image modal
  const openImageModal = (imageUrl: string | null | undefined, childName: string) => {
    if (!imageUrl) return
    setImageModal({
      isOpen: true,
      imageUrl: imageUrl.replace('/upload/', '/upload/f_auto,q_auto/'), // Use optimized version
      childName
    })
  }

  // Close image modal
  const closeImageModal = () => {
    setImageModal({
      isOpen: false,
      imageUrl: null,
      childName: ''
    })
  }

  // Render child row for batch mode
  const renderChildRowBatch = (child: Child) => {
    const pending = sync.current.get(child._id)
    const currentStatus = statusOf(child)

    return (
      <div key={child._id} className="bg-white border rounded-lg p-4 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            {/* Child Image */}
            <div className="relative flex-shrink-0">
              {child.thumbnail || child.image ? (
                <img
                  src={child.thumbnail || child.image || ''}
                  alt={child.name}
                  className="w-12 h-12 rounded-full object-cover border-2 border-gray-200"
                  loading="lazy"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-blue-100 to-blue-200 flex items-center justify-center border-2 border-gray-200">
                  <UserIcon className="w-6 h-6 text-blue-500" />
                </div>
              )}
              {/* Preview button */}
              {(child.thumbnail || child.image) && (
                <button
                  onClick={() => openImageModal(child.optimizedImage || child.image, child.name)}
                  className="absolute -bottom-1 -right-1 bg-white rounded-full p-1 shadow-md hover:bg-gray-100 transition-colors"
                  title="عرض الصورة"
                >
                  <EyeIcon className="w-3 h-3 text-blue-600" />
                </button>
              )}
            </div>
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
            className="w-full p-2 border border-gray-200 rounded-md text-sm resize-none"
            rows={2}
          />
          <p className={`mt-1 text-xs ${pending?.error ? 'text-red-700' : pending ? 'text-amber-800' : currentStatus ? 'text-green-700' : 'text-gray-500'}`}>
            {pending ? pending.error || (sync.sending.has(pending.revision) ? 'جاري الحفظ…'
              : sync.storageFailed ? 'لم يتأكد الحفظ' : 'محفوظ على الجهاز فقط')
              : currentStatus ? 'تم الحفظ على السيرفر' : 'لم يُسجل'}
          </p>
        </div>
      </div>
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
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <LoadingSpinner size="lg" />
          <p className="text-gray-600 mt-4">جاري تحميل بيانات الحضور...</p>
        </div>
      </div>
    )
  }

  if (!isAuthenticated) {
    return null
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center min-w-0 flex-1">
              <PageBackButton className="ml-4" />
              <h1 className="text-lg sm:text-xl font-semibold text-gray-900 truncate">
                تسجيل الحضور
                {user?.assignedClass && (
                  <span className="text-blue-600 font-medium text-base"> - {user.assignedClass.name}</span>
                )}
              </h1>
            </div>
            <div className="flex items-center space-x-2 sm:space-x-4 space-x-reverse">
              {!batchMode && (
                <button
                  onClick={() => setBatchMode(true)}
                  disabled={loading || saving || !selectedClass || !selectedDate || !children.length}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors text-sm"
                >
                  <DocumentCheckIcon className="h-4 w-4" />
                  التسجيل الجماعي
                </button>
              )}
              <div className="text-sm text-gray-600 hidden sm:flex items-center">
                <ClockIcon className="w-4 h-4 inline ml-1" />
                {new Date().toLocaleTimeString('ar-EG')}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Controls */}
        <div className="bg-white p-6 rounded-lg shadow mb-6">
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
              <button
                onClick={markAllPresent}
                disabled={saving || loading || sync.current.size > 0 || !selectedDate || !selectedClass || children.length === 0}
                className="btn-success w-full disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <LoadingSpinner size="sm" color="text-white" className="ml-2" />
                    جاري الحفظ...
                  </>
                ) : (
                  'تسجيل حضور الكل'
                )}
              </button>
            </div>}
          </div>

          {/* Delete Day Attendance Button */}
          {!batchMode && selectedClass && (presentCount > 0 || absentCount > 0) && (
            <div className="mt-4 pt-4 border-t border-gray-200">
              <button
                onClick={() => setShowDeleteDayDialog(true)}
                disabled={saving || deletingDay || sync.current.size > 0}
                className="w-full px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-50 transition-colors font-medium flex items-center justify-center gap-2"
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                </svg>
                مسح الحضور في هذا اليوم
              </button>
              <p className="text-xs text-red-600 text-center mt-2">
                ⚠️ هذا الإجراء سيمسح كل سجلات الحضور في هذا التاريخ نهائياً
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
                <div className="text-2xl font-bold text-blue-600">{attendanceRate}%</div>
                <div className="text-sm text-gray-600">نسبة الحضور</div>
              </div>
            </div>
          )}
        </div>

        {/* Batch Controls */}
        {renderBatchControls()}

        {/* Children List */}
        {loading ? (
          <div className="bg-white rounded-lg shadow p-8">
            <div className="text-center">
              <LoadingSpinner size="lg" />
              <p className="text-gray-600 mt-4">جاري تحميل قائمة الأطفال...</p>
            </div>
          </div>
        ) : !selectedClass ? (
          <div className="bg-white rounded-lg shadow p-8">
            <div className="text-center text-gray-500">
              <UserGroupIcon className="w-12 h-12 mx-auto mb-4 text-gray-300" />
              <p>يرجى اختيار فصل لبدء تسجيل الحضور</p>
            </div>
          </div>
        ) : children.length === 0 ? (
          <div className="bg-white rounded-lg shadow p-8">
            <div className="text-center text-gray-500">
              <UserGroupIcon className="w-12 h-12 mx-auto mb-4 text-gray-300" />
              <p>لا توجد أطفال مسجلين في هذا الفصل</p>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-lg shadow overflow-hidden">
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
                    className="w-full sm:w-64 pl-8 pr-10 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-right"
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
                        <div className="relative flex-shrink-0">
                          {child.thumbnail || child.image ? (
                            <img
                              src={child.thumbnail || child.image || ''}
                              alt={child.name}
                              className="w-12 h-12 rounded-full object-cover border-2 border-gray-200"
                              loading="lazy"
                            />
                          ) : (
                            <div className={`w-12 h-12 rounded-full flex items-center justify-center border-2 ${child.hasAttendanceRecord
                                ? child.isPresent
                                  ? 'bg-green-100 text-green-600 border-green-200'
                                  : 'bg-red-100 text-red-600 border-red-200'
                                : 'bg-gray-100 text-gray-400 border-gray-200'
                              }`}>
                              <UserIcon className="w-6 h-6" />
                            </div>
                          )}
                          {/* Preview button */}
                          {(child.thumbnail || child.image) && (
                            <button
                              onClick={() => openImageModal(child.optimizedImage || child.image, child.name)}
                              className="absolute -bottom-1 -right-1 bg-blue-600 rounded-full p-1 shadow-md hover:bg-blue-700 transition-colors"
                              title="عرض الصورة"
                            >
                              <EyeIcon className="w-3 h-3 text-white" />
                            </button>
                          )}
                        </div>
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
                              <span className="mr-1 text-gray-500" title={child.notes}>📝</span>
                            )}
                          </span>
                        ) : (
                          <span className="px-2 py-1 text-xs rounded-full bg-gray-100 text-gray-600">
                            لم يُسجل
                          </span>
                        )}

                        {/* زر تسجيل الحضور */}
                        <button
                          onClick={() => openAttendanceModal(child)}
                          disabled={saving || sync.current.size > 0}
                          className="px-3 py-1 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
                          title="تسجيل الحضور"
                        >
                          {child.hasAttendanceRecord ? 'تعديل' : 'تسجيل'}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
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

      {/* Image Modal */}
      <ImageModal
        isOpen={imageModal.isOpen}
        imageUrl={imageModal.imageUrl || ''}
        childName={imageModal.childName}
        onClose={closeImageModal}
      />

      {/* Delete Day Confirmation Dialog */}
      {showDeleteDayDialog && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="flex-shrink-0 w-12 h-12 bg-red-100 rounded-full flex items-center justify-center">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-6 h-6 text-red-600">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900">تأكيد مسح الحضور</h3>
                <p className="text-sm text-gray-500">عملية لا يمكن التراجع عنها</p>
              </div>
            </div>

            <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-md">
              <p className="text-sm text-red-800 font-medium mb-2">
                ⚠️ تحذير: هذا الإجراء خطير!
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
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-red-500"
                disabled={deletingDay}
              />
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => {
                  setShowDeleteDayDialog(false)
                  setDeleteConfirmText('')
                }}
                disabled={deletingDay}
                className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 disabled:opacity-50 transition-colors"
              >
                إلغاء
              </button>
              <button
                onClick={handleDeleteDayAttendance}
                disabled={deletingDay || deleteConfirmText !== 'مسح'}
                className="flex-1 px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-50 transition-colors font-bold flex items-center justify-center gap-2"
              >
                {deletingDay ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                    جاري المسح...
                  </>
                ) : (
                  <>
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                    </svg>
                    مسح نهائياً
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

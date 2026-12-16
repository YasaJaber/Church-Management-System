'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { toast } from 'react-hot-toast'
import { ButtonLoader, PageLoader, SectionLoader } from '@/components/ui/Loader'
import ChildAvatar from '@/components/ChildAvatar'
import { useChildPages } from '@/hooks/useChildPages'
import { usePhotoPicker } from '@/hooks/usePhotoPicker'
import ChildPagination from '@/components/ui/ChildPagination'
import { childrenAPI } from '@/services/api'
import {
  ArrowPathIcon,
  CakeIcon,
  CameraIcon,
  ChevronDownIcon,
  DocumentTextIcon,
  ListBulletIcon,
  MagnifyingGlassIcon,
  PencilIcon,
  PhoneIcon,
  PhotoIcon,
  PlusIcon,
  Squares2X2Icon,
  TrashIcon,
  UserGroupIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Card, { IconTile, IconText } from '@/components/ui/Card'
import Modal from '@/components/ui/Modal'

interface Child {
  _id: string
  name: string
  classId?: string
  className?: string
  phone?: string
  birthDate?: string | null
  notes?: string
  image?: string | null
  thumbnail?: string | null
  optimizedImage?: string | null
  class?: {
    _id: string
    name: string
    description?: string
    stage?: string
    grade?: string
  }
}

export default function ChildrenPage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()
  
  const [searchTerm, setSearchTerm] = useState('')
  const [classFilter, setClassFilter] = useState('all') // فلتر الفصول الجديد
  const [searchView, setSearchView] = useState<'list' | 'grouped'>('list')
  const [normalView, setNormalView] = useState<'list' | 'grouped'>('grouped') // نوع العرض
  const viewMode = searchTerm.trim() ? searchView : normalView
  const setViewMode = searchTerm.trim() ? setSearchView : setNormalView
  const [expanded, setExpanded] = useState('')
  const leader = user?.role === 'admin' || user?.role === 'serviceLeader'
  const grouped = leader && viewMode === 'grouped'
  const selectedClass = classFilter === 'all' ? '' : classFilter
  const openClass = selectedClass || expanded
  const { children, groups, refresh, loading, error, pagination } = useChildPages(
    searchTerm, grouped ? openClass : selectedClass, true, !grouped || !!openClass
  )
  const classes = groups.filter(group => !leader || !/تجريبي|اختبار|experimental|test/i.test(group.name))
  const groupedChildren = classes.filter(group => (!selectedClass || group._id === selectedClass) && (!searchTerm.trim() || group.count > 0))
  const total = groups.reduce((sum, group) => sum + (!selectedClass || selectedClass === group._id ? group.count : 0), 0)
  const [showAddModal, setShowAddModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [selectedChild, setSelectedChild] = useState<Child | null>(null)

  // Image upload state
  const { imageFile, imagePreview, isCompressing, handleFileSelect, resetPhoto } = usePhotoPicker()
  const [isUploading, setIsUploading] = useState(false)
  const [removeExistingImage, setRemoveExistingImage] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)

  // Form state - مبسط حسب المطلوب
  const [formData, setFormData] = useState({
    name: '',
    classId: '',
    phone: '',
    birthDate: '',
    notes: ''
  })

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login')
      return
    }
    
    if (isAuthenticated && user && !['admin', 'serviceLeader', 'classTeacher', 'servant'].includes(user.role)) {
      router.push('/dashboard')
    }
  }, [isAuthenticated, isLoading, user, router])

  // Remove selected image
  const handleRemoveImage = useCallback(() => {
    // If editing and there's an existing image from server, mark it for removal
    if (selectedChild && (selectedChild.image || selectedChild.thumbnail || selectedChild.optimizedImage)) {
      setRemoveExistingImage(true)
    }
    resetPhoto()
  }, [selectedChild, resetPhoto])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // التحقق من الاسم فقط (مطلوب لجميع المستخدمين)
    if (!formData.name || formData.name.trim() === '') {
      toast.error('يرجى إدخال اسم الطفل')
      return
    }

    // للإداري وأمين الخدمة: التحقق من وجود الفصل
    if ((user?.role === 'admin' || user?.role === 'serviceLeader') && !formData.classId) {
      toast.error('يرجى اختيار الفصل')
      return
    }

    // لمدرس الفصل: تعيين الفصل تلقائياً
    let finalClassId = formData.classId;
    if ((user?.role === 'classTeacher' || user?.role === 'servant') && user?.assignedClass) {
      finalClassId = user.assignedClass._id;
    }

    // التحقق من أن هناك فصل محدد في النهاية
    if (!finalClassId) {
      toast.error('لا يمكن تحديد الفصل المناسب')
      return
    }

    setIsUploading(true)

    try {
      // If editing and user wants to remove existing image (without uploading new one)
      if (selectedChild && removeExistingImage && !imageFile) {
        const deleteImageResponse = await childrenAPI.deleteImage(selectedChild._id)
        if (!deleteImageResponse.success) {
          toast.error(deleteImageResponse.error || 'فشل في حذف الصورة')
          setIsUploading(false)
          return
        }
      }

      // Use FormData if there's an image, otherwise use regular object
      let submitData: FormData | any

      if (imageFile) {
        submitData = new FormData()
        submitData.append('name', formData.name.trim())
        submitData.append('classId', finalClassId)
        submitData.append('phone', formData.phone || '')
        submitData.append('birthDate', formData.birthDate || '')
        submitData.append('notes', formData.notes || '')
        submitData.append('image', imageFile)
      } else {
        submitData = {
          name: formData.name.trim(),
          classId: finalClassId,
          phone: formData.phone || '',
          birthDate: formData.birthDate || '',
          notes: formData.notes || ''
        }
      }

      let response
      if (selectedChild) {
        // Update existing child
        response = await childrenAPI.updateChild(selectedChild._id, submitData)
      } else {
        // Create new child
        response = await childrenAPI.createChild(submitData)
      }

      if (response.success) {
        toast.success(selectedChild ? 'تم تحديث بيانات الطفل بنجاح' : 'تم إضافة الطفل بنجاح')
        resetForm()
        const saved = response.data
        await refresh(selectedChild && saved ? { ...saved, classId: saved.class?._id || finalClassId } : undefined)
      } else {
        // عرض رسالة خطأ مفصلة إذا كانت متوفرة
        const errorMessage = (response as any).details
          ? `${response.error}: ${(response as any).details}`
          : response.error || 'فشل في حفظ بيانات الطفل';
        toast.error(errorMessage)
      }
    } catch (error) {
      console.error('Error saving child:', error)
      toast.error('حدث خطأ في حفظ البيانات')
    } finally {
      setIsUploading(false)
    }
  }

  const handleDelete = async (childId: string) => {
    // العثور على بيانات الطفل للتأكيد
    const childToDelete = children.find(c => c._id === childId)
    if (!childToDelete) {
      toast.error('لم يتم العثور على الطفل')
      return
    }

    // رسالة تأكيد واضحة
    const confirmMessage = `هل أنت متأكد من حذف الطفل "${childToDelete.name}" نهائياً؟\n\nتحذير: هذا الإجراء لا يمكن التراجع عنه!`
    
    if (!confirm(confirmMessage)) {
      return
    }

    try {
      const response = await childrenAPI.deleteChild(childId)
      
      if (response.success) {
        toast.success(`تم حذف الطفل "${childToDelete.name}" بنجاح`)
        await refresh()
      } else {
        toast.error(response.error || 'فشل في حذف الطفل')
      }
    } catch (error) {
      console.error('Error deleting child:', error)
      toast.error('حدث خطأ في حذف الطفل')
    }
  }

  // تعيين الفصل تلقائياً للمدرس والخادم عند فتح نموذج الإضافة
  useEffect(() => {
    if (showAddModal && !selectedChild && user && (user.role === 'classTeacher' || user.role === 'servant') && user.assignedClass) {
      setFormData(prev => ({
        ...prev,
        classId: user.assignedClass!._id
      }))
    }
  }, [showAddModal, selectedChild, user])

  const resetForm = () => {
    setFormData({
      name: '',
      classId: '',
      phone: '',
      birthDate: '',
      notes: ''
    })
    setSelectedChild(null)
    setShowAddModal(false)
    setShowEditModal(false)
    // Reset image state
    resetPhoto()
    setRemoveExistingImage(false)
  }

  const openEditModal = (child: Child) => {
    setSelectedChild(child)
    setFormData({
      name: child.name,
      classId: child.classId && child.classId !== 'undefined' ? child.classId : '',
      phone: child.phone || '',
      birthDate: child.birthDate || '',
      notes: child.notes || ''
    })
    // Set existing image as preview
    resetPhoto(child.thumbnail || child.image || null)
    setRemoveExistingImage(false)
    setShowEditModal(true)
  }

  if (isLoading) {
    return <PageLoader message="جاري تحميل بيانات الأطفال..." />
  }

  if (!isAuthenticated) {
    return null
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <PageHeader
        title="إدارة الأطفال"
        icon={UserGroupIcon}
        className={user?.assignedClass?.name}
        actions={(user?.role === 'admin' || user?.role === 'serviceLeader' || user?.role === 'classTeacher' || user?.role === 'servant') && (
          <Button variant="gold" size="sm" icon={PlusIcon} onClick={() => setShowAddModal(true)}>
            <span className="hidden sm:inline">إضافة طفل جديد</span>
            <span className="sm:hidden">إضافة</span>
          </Button>
        )}
      />

      {/* Main Content */}
      <main className="page-main">
        {/* Search and Filters */}
        <Card className="mb-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div className="relative">
              <MagnifyingGlassIcon className="w-5 h-5 absolute right-3 top-3 text-gray-400" />
              <input
                type="text"
                placeholder="البحث بالاسم..."
                maxLength={100}
                value={searchTerm}
                onChange={(e) => {
                  const value = e.target.value
                  if (!value.trim()) setSearchView('list')
                  setSearchTerm(value)
                }}
                className="input-field pr-10"
              />
            </div>

            {/* فلتر الفصول - فقط للإداري وأمين الخدمة */}
            {(user?.role === 'admin' || user?.role === 'serviceLeader') && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  فلتر حسب الفصل
                </label>
                <select
                  value={classFilter}
                  onChange={(e) => { setClassFilter(e.target.value); setExpanded('') }}
                  className="input-field"
                  aria-label="فلتر حسب الفصل"
                >
                  <option value="all">جميع الفصول</option>
                  {classes.map(classItem => (
                    <option key={classItem._id} value={classItem._id}>
                      {classItem.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* نوع العرض - فقط للإداري وأمين الخدمة */}
            {(user?.role === 'admin' || user?.role === 'serviceLeader') && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  نوع العرض
                </label>
                <div className="flex rounded-xl border border-gray-300 overflow-hidden">
                  <button
                    onClick={() => setViewMode('grouped')}
                    className={`flex-1 px-3 py-2 text-sm font-medium transition-colors ${
                      viewMode === 'grouped'
                        ? 'bg-primary-600 text-white'
                        : 'bg-white text-gray-700 hover:bg-gray-50'
                    }`}
                    title="عرض حسب الفصول"
                  >
                    <Squares2X2Icon className="w-4 h-4 inline ml-1" />
                    مجموعات
                  </button>
                  <button
                    onClick={() => setViewMode('list')}
                    className={`flex-1 px-3 py-2 text-sm font-medium transition-colors ${
                      viewMode === 'list'
                        ? 'bg-primary-600 text-white'
                        : 'bg-white text-gray-700 hover:bg-gray-50'
                    }`}
                    title="عرض قائمة"
                  >
                    <ListBulletIcon className="w-4 h-4 inline ml-1" />
                    قائمة
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center text-sm text-gray-600">
              <UserGroupIcon className="w-5 h-5 ml-2" />
              {searchTerm.trim() ? 'نتائج البحث' : 'إجمالي الأطفال'}: {loading ? '…' : total}
            </div>
          </div>
        </Card>

        {/* Children Display */}
        {error ? <p role="alert" className="text-red-600 text-center">تعذر تحميل الأطفال. <Button variant="secondary" size="sm" className="mr-2" icon={ArrowPathIcon} onClick={() => refresh()}>إعادة المحاولة</Button></p>
          : loading && !grouped ? <SectionLoader message="جاري تحميل الأطفال..." /> : leader ? (
          // عرض للإداري وأمين الخدمة مع إمكانية التبديل بين الأنماط
          grouped ? (
            // العرض المجمع حسب الفصول
            <div className="space-y-6">
              {loading && !groups.length ? <SectionLoader message="جاري تحميل الأطفال..." /> : groupedChildren.length === 0 ? (
                <Card padding="lg" className="text-center">
                  <UserGroupIcon className="w-16 h-16 text-gray-400 mx-auto mb-4" />
                  <p className="text-gray-500 font-medium">لا توجد أطفال مسجلين</p>
                  <p className="text-gray-400 text-sm mt-2">ابدأ بإضافة أطفال جدد للنظام</p>
                </Card>
              ) : (
                groupedChildren.map((group) => (
                  <Card padding="none" className="overflow-hidden" key={group._id}>
                    {/* Class Header */}
                    <button type="button" aria-expanded={openClass === group._id}
                      onClick={() => {
                        setClassFilter('all')
                        setExpanded(openClass === group._id ? '' : group._id)
                      }}
                      className="w-full px-5 py-4 text-right transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-400 sm:px-6">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center">
                          <IconTile icon={UserGroupIcon} className="ml-3" />
                          <div>
                            <h3 className="text-lg font-bold text-gray-900">{group.name}</h3>
                            {group.description && (
                              <p className="text-gray-500 text-sm">{group.description}</p>
                            )}
                          </div>
                        </div>
                        <span className="inline-flex flex-shrink-0 items-center gap-2">
                          <span className="whitespace-nowrap rounded-full bg-primary-50 px-3 py-1 text-sm font-medium text-primary-700">{group.count} طفل</span>
                          <ChevronDownIcon className={`h-5 w-5 text-gray-400 transition-transform ${openClass === group._id ? 'rotate-180' : ''}`} aria-hidden="true" />
                        </span>
                      </div>
                    </button>

                    {openClass === group._id && <div className="border-t border-gray-200 p-4 sm:p-6">
                      {loading ? <SectionLoader message="جاري تحميل الأطفال..." /> : !children.length ? <p>لا يوجد أطفال في هذا الفصل</p> :
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {children.map((child) => (
                          <div key={child._id} className="border border-gray-200 rounded-xl p-4 hover:shadow-md transition-shadow">
                            <div className="flex items-start gap-3 mb-3">
                              {/* Thumbnail */}
                              <ChildAvatar name={child.name} image={child.image} />
                              {/* Info */}
                              <div className="flex-1 min-w-0">
                                <h4 className="font-medium text-gray-900 mb-1 truncate">{child.name}</h4>
                                {child.phone && (
                                  <p className="text-sm text-gray-600 mb-1"><IconText icon={PhoneIcon}>{child.phone}</IconText></p>
                                )}
                                {child.birthDate && (
                                  <p className="text-sm text-gray-600 mb-1"><IconText icon={CakeIcon}>{new Date(child.birthDate + 'T00:00:00').toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })}</IconText></p>
                                )}
                                {child.notes && (
                                  <p className="text-sm text-gray-500 truncate" title={child.notes}><IconText icon={DocumentTextIcon}>{child.notes}</IconText></p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 pt-3 border-t border-gray-100">
                              <Button variant="soft" size="sm" className="flex-1" onClick={() => openEditModal(child)} title="تعديل بيانات الطفل">
                                <PencilIcon className="w-4 h-4" />
                                تعديل
                              </Button>

                              <Button
                                variant="softDanger"
                                size="sm"
                                className="flex-1"
                                onClick={() => handleDelete(child._id)}
                                title="حذف الطفل نهائياً"
                              >
                                <TrashIcon className="w-4 h-4" />
                                حذف
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>}
                      {!loading && <ChildPagination {...pagination} />}
                    </div>}
                  </Card>
                ))
              )}
            </div>
          ) : (
            // العرض كقائمة
            <Card padding="none" className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">الاسم</th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">الفصل</th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">الهاتف</th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">الملاحظات</th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {children.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-8 whitespace-nowrap text-center text-gray-500">
                          <UserGroupIcon className="w-12 h-12 text-gray-400 mx-auto mb-2" />
                          <p className="font-medium">لا توجد أطفال مسجلين</p>
                          <p className="text-sm mt-1">ابدأ بإضافة أطفال جدد للنظام</p>
                        </td>
                      </tr>
                    ) : (
                      children.map((child) => (
                        <tr key={child._id} className="hover:bg-gray-50">
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              {/* Thumbnail */}
                              <ChildAvatar name={child.name} image={child.image} size="sm" />
                              <span className="text-sm font-medium text-gray-900">{child.name}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                            <span className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${
                              child.className === 'غير محدد'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-primary-100 text-primary-800'
                            }`}>
                              {child.className}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{child.phone || '-'}</td>
                          <td className="px-6 py-4 text-sm text-gray-500 max-w-xs truncate" title={child.notes || ''}>{child.notes || '-'}</td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                            <div className="flex items-center gap-2">
                              <Button variant="soft" size="sm" onClick={() => openEditModal(child)} title="تعديل بيانات الطفل">
                                <PencilIcon className="w-4 h-4" />
                                تعديل
                              </Button>

                              <Button variant="softDanger" size="sm" onClick={() => handleDelete(child._id)} title="حذف الطفل نهائياً">
                                <TrashIcon className="w-4 h-4" />
                                حذف
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          )
        ) : (
          // العرض المبسط لمدرس الفصل والخدام (فقط قائمة بدون فلتر)
          <Card padding="none" className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">الاسم</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">الهاتف</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">الملاحظات</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">الإجراءات</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {children.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-8 whitespace-nowrap text-center text-gray-500">
                        <UserGroupIcon className="w-12 h-12 text-gray-400 mx-auto mb-2" />
                        <p className="font-medium">لا توجد أطفال مسجلين</p>
                        <p className="text-sm mt-1">ابدأ بإضافة أطفال جدد لفصلك</p>
                      </td>
                    </tr>
                  ) : (
                    children.map((child) => (
                      <tr key={child._id} className="hover:bg-gray-50">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            {/* Thumbnail */}
                            <ChildAvatar name={child.name} image={child.image} size="sm" />
                            <span className="text-sm font-medium text-gray-900">{child.name}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{child.phone || '-'}</td>
                        <td className="px-6 py-4 text-sm text-gray-500 max-w-xs truncate" title={child.notes || ''}>{child.notes || '-'}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          <div className="flex items-center gap-2">
                            {(user?.role === 'classTeacher' || user?.role === 'servant') && (
                              <>
                                <Button variant="soft" size="sm" onClick={() => openEditModal(child)} title="تعديل بيانات الطفل">
                                  <PencilIcon className="w-4 h-4" />
                                  تعديل
                                </Button>

                                {user?.role === 'classTeacher' && (
                                  <Button variant="softDanger" size="sm" onClick={() => handleDelete(child._id)} title="حذف الطفل نهائياً">
                                    <TrashIcon className="w-4 h-4" />
                                    حذف
                                  </Button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        )}
        {!grouped && !loading && !error && <ChildPagination {...pagination} />}
      </main>

      {/* Add/Edit Modal */}
      {(showAddModal || showEditModal) && (
        <Modal open size="lg" title={selectedChild ? 'تعديل بيانات الطفل' : 'إضافة طفل جديد'} onClose={resetForm} busy={isUploading}>
              

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* للإداري وأمين الخدمة: نموذج بحقل الفصل */}
              {(user?.role === 'admin' || user?.role === 'serviceLeader') && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      اسم الطفل *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="input-field"
                      placeholder="أدخل اسم الطفل"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      الفصل *
                    </label>
                    <select
                      required
                      value={formData.classId}
                      onChange={(e) => setFormData({ ...formData, classId: e.target.value })}
                      className="input-field"
                      title="اختر الفصل"
                    >
                      <option value="">اختر الفصل</option>
                      {classes.map(classItem => (
                        <option key={classItem._id} value={classItem._id}>
                          {classItem.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      رقم الهاتف
                    </label>
                    <input
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => {
                        // تنظيف رقم الهاتف - إزالة كل شيء عدا الأرقام والعلامات المعتادة
                        const cleanedPhone = e.target.value.replace(/[^\d\+\-\(\)\s]/g, '');
                        // تحديد الحد الأقصى للطول
                        if (cleanedPhone.length <= 20) {
                          setFormData({ ...formData, phone: cleanedPhone });
                        }
                      }}
                      className="input-field"
                      placeholder="رقم الهاتف (مثال: 01234567890)"
                      maxLength={20}
                    />
                    {formData.phone && formData.phone.length > 0 && (
                      <div className="mt-1 text-xs text-gray-500">
                        الطول: {formData.phone.length} أحرف
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      تاريخ الميلاد
                    </label>
                    <input
                      type="date"
                      value={formData.birthDate}
                      onChange={(e) => setFormData({ ...formData, birthDate: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>
              )}

              {/* لمدرس الفصل والخدام: نموذج مبسط بدون حقل الفصل */}
              {(user?.role === 'classTeacher' || user?.role === 'servant') && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      اسم الطفل *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="input-field"
                      placeholder="أدخل اسم الطفل"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      رقم الهاتف
                    </label>
                    <input
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => {
                        // تنظيف رقم الهاتف - إزالة كل شيء عدا الأرقام والعلامات المعتادة
                        const cleanedPhone = e.target.value.replace(/[^\d\+\-\(\)\s]/g, '');
                        // تحديد الحد الأقصى للطول
                        if (cleanedPhone.length <= 20) {
                          setFormData({ ...formData, phone: cleanedPhone });
                        }
                      }}
                      className="input-field"
                      placeholder="رقم الهاتف (مثال: 01234567890)"
                      maxLength={20}
                    />
                    {formData.phone && formData.phone.length > 0 && (
                      <div className="mt-1 text-xs text-gray-500">
                        الطول: {formData.phone.length} أحرف
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      تاريخ الميلاد
                    </label>
                    <input
                      type="date"
                      value={formData.birthDate}
                      onChange={(e) => setFormData({ ...formData, birthDate: e.target.value })}
                      className="input-field"
                    />
                  </div>

                  {/* عرض الفصل المخصص كنص فقط */}
                  {user?.assignedClass && (
                    <div className="md:col-span-2">
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        الفصل المخصص
                      </label>
                      <div className="w-full px-3 py-2 bg-gray-50 border border-gray-300 rounded-xl text-gray-700">
                        {user.assignedClass.name}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Image Upload Section */}
              <div className="border-t border-gray-200 pt-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  صورة الطفل
                </label>

                {/* Image Preview */}
                {imagePreview ? (
                  <div className="relative inline-block mb-3">
                    <img
                      src={imagePreview}
                      alt="معاينة الصورة"
                      className="w-24 h-24 object-cover rounded-xl border-2 border-gray-200 shadow-sm"
                    />
                    <button
                      type="button"
                      onClick={handleRemoveImage}
                      className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1 hover:bg-red-600 transition-colors shadow-md"
                      title="إزالة الصورة"
                    >
                      <XMarkIcon className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-2 mb-3">
                    {/* Camera Capture Button */}
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="flex-1 flex items-center justify-center gap-2 px-3 py-2 border-2 border-dashed border-gray-300 rounded-xl hover:border-primary-400 hover:bg-primary-50 transition-colors text-sm"
                    >
                      <CameraIcon className="w-5 h-5 text-gray-500" />
                      <span className="text-gray-600">التقاط صورة</span>
                    </button>

                    {/* Gallery Upload Button */}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex-1 flex items-center justify-center gap-2 px-3 py-2 border-2 border-dashed border-gray-300 rounded-xl hover:border-primary-400 hover:bg-primary-50 transition-colors text-sm"
                    >
                      <PhotoIcon className="w-5 h-5 text-gray-500" />
                      <span className="text-gray-600">اختيار من المعرض</span>
                    </button>
                  </div>
                )}

                {/* Hidden file inputs */}
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileSelect}
                  className="hidden"
                />

                <p className="text-xs text-gray-500">
                  يتم ضغط الصورة تلقائياً قبل الرفع. الصيغ: JPEG, PNG, GIF, WebP
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  ملاحظات
                </label>
                <textarea
                  value={formData.notes}
                  onChange={(e) => {
                    // تحديد الحد الأقصى للطول
                    if (e.target.value.length <= 500) {
                      setFormData({ ...formData, notes: e.target.value });
                    }
                  }}
                  className="input-field"
                  rows={3}
                  placeholder="أي ملاحظات إضافية..."
                  maxLength={500}
                  disabled={isUploading}
                />
                {formData.notes && formData.notes.length > 0 && (
                  <div className="mt-1 text-xs text-gray-500">
                    الطول: {formData.notes.length}/500 أحرف
                  </div>
                )}
              </div>

              <div className="flex justify-end space-x-3 space-x-reverse pt-4">
                <Button variant="secondary" type="button" onClick={resetForm} disabled={isUploading}>
                  إلغاء
                </Button>
                <Button type="submit" disabled={isUploading || isCompressing}>
                  {isUploading ? (
                    <ButtonLoader>جاري الرفع...</ButtonLoader>
                  ) : isCompressing ? (
                    <ButtonLoader>جاري تجهيز الصورة...</ButtonLoader>
                  ) : (
                    selectedChild ? 'تحديث' : 'إضافة'
                  )}
                </Button>
              </div>
            </form>
            </Modal>
      )}
    </div>
  )
}

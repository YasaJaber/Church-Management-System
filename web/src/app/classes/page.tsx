'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect } from 'react'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { toast } from 'react-hot-toast'
import { useChildPages } from '@/hooks/useChildPages'
import ChildAvatar from '@/components/ChildAvatar'
import ChildPagination from '@/components/ui/ChildPagination'
import { classesAPI } from '@/services/api'
import { PageLoader, SectionLoader } from '@/components/ui/Loader'
import {
  AcademicCapIcon,
  EyeIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import Modal from '@/components/ui/Modal'

const stages: Record<string, string> = {
  Nursery: 'حضانة', Primary: 'ابتدائي', Preparatory: 'إعدادي', Secondary: 'ثانوي', Coaching: 'كوتشينج',
}
const emptyClass = { name: '', stage: '', grade: '', servant: '', isActive: true }

interface Class {
  stage: string
  _id: string
  name: string
  grade: string
  servant?: string
  isActive: boolean
  createdAt: string
}

export default function ClassesPage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()
  
  const canManage = user?.role === 'admin'
  const [classes, setClasses] = useState<Class[]>([])

  const [loading, setLoading] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingClass, setEditingClass] = useState<Class | null>(null)
  const [selectedClass, setSelectedClass] = useState<Class | null>(null)
  const { children, groups, loading: loadingChildren, error, pagination, refresh } = useChildPages('', selectedClass?._id, !!selectedClass)
  const [formData, setFormData] = useState(emptyClass)
  const [saving, setSaving] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')

  const normalizeClass = (cls: Class & { active?: boolean; isActive?: boolean }) => ({
    ...cls,
    isActive: cls.isActive ?? cls.active ?? true,
  })

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login')
      return
    }
    
    // Check if user has permission to access classes page
    if (isAuthenticated && user && user.role !== 'admin' && user.role !== 'serviceLeader') {
      toast.error('ليس لديك صلاحية للوصول لهذه الصفحة')
      router.push('/dashboard')
      return
    }
    
    if (isAuthenticated) {
      fetchClasses()
    }
  }, [isAuthenticated, isLoading, router, user])

  const fetchClasses = async () => {
    try {
      setLoading(true)
      const response = await classesAPI.getAll()
      if (response.success && response.data) {
        // Filter out experimental/test classes
        const filteredClasses = response.data
          .map((cls: Class & { active?: boolean; isActive?: boolean }) => normalizeClass(cls))
          .filter((cls: Class) => {
          const name = cls.name.toLowerCase()
          return !name.includes('تجريبي') && 
                 !name.includes('اختبار') && 
                 !name.includes('test') && 
                 !name.includes('experimental')
          })
        setClasses(filteredClasses)
      }
    } catch (error) {
      console.error('Error fetching classes:', error)
    } finally {
      setLoading(false)
    }
  }

  const closeForm = () => {
    setShowAddModal(false)
    setEditingClass(null)
    setFormData(emptyClass)
  }

  const saveClass = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving || !canManage) return
    setSaving(true)
    try {
      const result = editingClass
        ? await classesAPI.update(editingClass._id, formData)
        : await classesAPI.create(formData)
      if (!result.success) {
        toast.error(result.error || 'تعذر حفظ الفصل')
        return
      }
      if (editingClass && selectedClass?._id === editingClass._id) setSelectedClass(result.data)
      closeForm()
      toast.success('تم حفظ الفصل')
      await Promise.all([fetchClasses(), refresh()])
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteClass = async (id: string) => {
    if (!canManage || !confirm('هل تريد حذف هذا الفصل؟ يمكن حذف الفصول غير المرتبطة بسجلات فقط.')) return
    const result = await classesAPI.delete(id)
    if (!result.success) return toast.error(result.error || 'تعذر حذف الفصل')
    if (selectedClass?._id === id) setSelectedClass(null)
    toast.success('تم حذف الفصل')
    await Promise.all([fetchClasses(), refresh()])
  }

  const openEditModal = (item: Class) => {
    setEditingClass(item)
    setFormData({ name: item.name, stage: item.stage, grade: item.grade, servant: item.servant || '', isActive: item.isActive })
  }

  const viewClassDetails = (classItem: Class) => {
    setSelectedClass(classItem)

  }

  const filteredClasses = classes.filter(classItem =>
    classItem.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    classItem.grade.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (classItem.servant && classItem.servant.toLowerCase().includes(searchTerm.toLowerCase()))
  )

  if (loading) {
    return <PageLoader message="جاري تحميل بيانات الفصول..." />
  }

  return (
    <div className="min-h-screen bg-gray-50" dir="rtl">
      <PageHeader title="إدارة الفصول" subtitle="تنظيم الفصول وإدارة توزيع الأطفال" icon={AcademicCapIcon} />

      <main className="page-main">

      {/* Search and Add Button */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="flex-1">
          <input
            type="text"
            placeholder="البحث عن فصل..."
            className="input-field"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        {canManage && <Button icon={PlusIcon} onClick={() => setShowAddModal(true)}>إضافة فصل جديد</Button>}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        {/* Classes List */}
        <Card padding="none" className="overflow-hidden lg:col-span-3">
          <div className="px-6 py-4 bg-gray-50 border-b">
            <h2 className="text-lg font-semibold text-gray-900">قائمة الفصول</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                    اسم الفصل
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                    المرحلة
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                    الحالة
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                    الإجراءات
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredClasses.map((classItem) => (
                  <tr key={classItem._id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-right">
                      <div className="text-sm font-medium text-gray-900">
                        {classItem.name}
                      </div>
                      {classItem.servant && (
                        <div className="text-sm text-gray-500">
                          خادم: {classItem.servant}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right">
                      <div className="text-sm text-gray-900">
                        {stages[classItem.stage]} · {classItem.grade}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right">
                      <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                        classItem.isActive 
                          ? 'bg-green-100 text-green-800' 
                          : 'bg-red-100 text-red-800'
                      }`}>
                        {classItem.isActive ? 'نشط' : 'غير نشط'}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <Button variant="soft" size="sm" className="ml-2" icon={EyeIcon} onClick={() => viewClassDetails(classItem)}>عرض</Button>
                      {canManage && <>
                      <Button variant="soft" size="sm" className="ml-2" icon={PencilIcon} onClick={() => openEditModal(classItem)}>تعديل</Button>
                      <Button variant="softDanger" size="sm" icon={TrashIcon} onClick={() => handleDeleteClass(classItem._id)}>حذف</Button>
                      </>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filteredClasses.length === 0 && (
            <div className="text-center py-12">
              <p className="text-gray-500">لا توجد فصول مطابقة للبحث</p>
            </div>
          )}
        </Card>

        {/* Class Details */}
        <Card padding="none" className="overflow-hidden lg:col-span-2">
          <div className="px-6 py-4 bg-gray-50 border-b">
            <h2 className="text-lg font-semibold text-gray-900">
              {selectedClass ? `تفاصيل فصل: ${selectedClass.name}` : 'اختر فصلاً لعرض التفاصيل'}
            </h2>
          </div>
          
          {selectedClass ? (
            <div className="p-6">
              <div className="mb-4">
                <h3 className="text-md font-medium text-gray-900 mb-2">معلومات الفصل</h3>
                <div className="bg-gray-50 p-4 rounded-xl">
                  <p><strong>اسم الفصل:</strong> {selectedClass.name}</p>
                  <p><strong>المرحلة:</strong> {stages[selectedClass.stage]} · {selectedClass.grade}</p>
                  {selectedClass.servant && <p><strong>الخادم:</strong> {selectedClass.servant}</p>}
                  <p><strong>الحالة:</strong> {selectedClass.isActive ? 'نشط' : 'غير نشط'}</p>
                </div>
              </div>

              <div>
                <h3 className="text-md font-medium text-gray-900 mb-2">
                  الأطفال المسجلين ({groups.find(g => g._id === selectedClass._id)?.count ?? '…'})
                </h3>
                <div className="max-h-64 overflow-y-auto px-1">
                  {error ? <p>تعذر تحميل الأطفال</p> : loadingChildren ? <SectionLoader message="جاري تحميل الأطفال..." className="!py-6" /> : children.length > 0 ? (
                    <ul className="divide-y divide-gray-200">
                      {children.map((child) => (
                        <li key={child._id} className="flex items-center gap-3 py-2">
                          <ChildAvatar name={child.name} image={child.image} size="sm" />
                          <div className="text-sm text-gray-900">{child.name}</div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-gray-500 text-center py-4">لا توجد أطفال مسجلين في هذا الفصل</p>
                  )}
                </div>
                {!loadingChildren && !error && <ChildPagination {...pagination} compact />}
              </div>
            </div>
          ) : (
            <div className="text-center py-12">
              <p className="text-gray-500">اختر فصلاً من القائمة لعرض التفاصيل</p>
            </div>
          )}
        </Card>
      </div>

      {/* Class form */}
      {(showAddModal || editingClass) && (
        <Modal open title={editingClass ? 'تعديل بيانات الفصل' : 'إضافة فصل جديد'} onClose={closeForm} busy={saving}>
          <form onSubmit={saveClass} className="space-y-4">
                <div>
                  <input
                    type="text"
                    placeholder="اسم الفصل"
                    className="input-field"
                    value={formData.name}
                    onChange={(e) => setFormData({...formData, name: e.target.value})}
                    required
                  />
                </div>
                <div>
                  <select
                    className="input-field"
                    value={formData.stage} aria-label="المرحلة"
                    onChange={e => setFormData({ ...formData, stage: e.target.value })}
                    required
                  >
                    <option value="">اختر المرحلة</option>
                    {Object.entries(stages).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </div>
                <div>
                  <input value={formData.grade} required maxLength={60} placeholder="الصف"
                    className="input-field"
                    onChange={e => setFormData({ ...formData, grade: e.target.value })} />
                </div>
                <div>
                  <input
                    type="text"
                    placeholder="اسم الخادم (اختياري)"
                    className="input-field"
                    value={formData.servant}
                    onChange={(e) => setFormData({...formData, servant: e.target.value})}
                  />
                </div>
                <div className="flex items-center justify-center">
                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      checked={formData.isActive}
                      onChange={(e) => setFormData({...formData, isActive: e.target.checked})}
                      className="rounded border-gray-300 text-primary-600 shadow-sm focus:border-primary-300 focus:ring focus:ring-primary-200 focus:ring-opacity-50"
                    />
                    <span className="mr-2 text-sm text-gray-900">فصل نشط</span>
                  </label>
                </div>
                <div className="flex gap-4">
                  <Button className="flex-1" type="submit" disabled={saving}>
                    {editingClass ? 'حفظ التغييرات' : 'إضافة'}
                  </Button>
                  <Button variant="secondary" className="flex-1" type="button" onClick={closeForm} disabled={saving}>
                    إلغاء
                  </Button>
                </div>
              </form>
        </Modal>
      )}
      </main>
    </div>
  )
}

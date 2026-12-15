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
import PageBackButton from '@/components/ui/PageBackButton'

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
    return (
      <div className="flex justify-center items-center min-h-screen">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-gray-900"></div>
      </div>
    )
  }

  return (
    <div className="p-6" dir="rtl">
      <div className="mb-6">
        <PageBackButton className="mb-3" />
        <h1 className="text-3xl font-bold text-gray-900 text-right">إدارة الفصول</h1>
        <p className="text-gray-600 text-right mt-2">تنظيم الفصول وإدارة توزيع الأطفال</p>
      </div>

      {/* Search and Add Button */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="flex-1">
          <input
            type="text"
            placeholder="البحث عن فصل..."
            className="w-full p-3 border border-gray-300 rounded-lg text-right"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        {canManage && <button
          onClick={() => setShowAddModal(true)}
          className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors"
        >
          إضافة فصل جديد
        </button>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Classes List */}
        <div className="bg-white rounded-lg shadow overflow-hidden">
          <div className="px-6 py-4 bg-gray-50 border-b">
            <h2 className="text-lg font-semibold text-gray-900">قائمة الفصول</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                    اسم الفصل
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                    المرحلة
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                    الحالة
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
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
                      <button
                        onClick={() => viewClassDetails(classItem)}
                        className="text-blue-600 hover:text-blue-900 ml-4"
                      >
                        عرض
                      </button>
                      {canManage && <>
                      <button
                        onClick={() => openEditModal(classItem)}
                        className="text-indigo-600 hover:text-indigo-900 ml-4"
                      >
                        تعديل
                      </button>
                      <button
                        onClick={() => handleDeleteClass(classItem._id)}
                        className="text-red-600 hover:text-red-900"
                      >
                        حذف
                      </button>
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
        </div>

        {/* Class Details */}
        <div className="bg-white rounded-lg shadow overflow-hidden">
          <div className="px-6 py-4 bg-gray-50 border-b">
            <h2 className="text-lg font-semibold text-gray-900">
              {selectedClass ? `تفاصيل فصل: ${selectedClass.name}` : 'اختر فصلاً لعرض التفاصيل'}
            </h2>
          </div>
          
          {selectedClass ? (
            <div className="p-6">
              <div className="mb-4">
                <h3 className="text-md font-medium text-gray-900 mb-2">معلومات الفصل</h3>
                <div className="bg-gray-50 p-4 rounded-lg">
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
                  {error ? <p>تعذر تحميل الأطفال</p> : loadingChildren ? <p>جارٍ التحميل…</p> : children.length > 0 ? (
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
        </div>
      </div>

      {/* Class form */}
      {(showAddModal || editingClass) && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-20 mx-auto p-5 border w-96 shadow-lg rounded-md bg-white">
            <div className="mt-3 text-center">
              <h3 className="text-lg font-medium text-gray-900 mb-4">{editingClass ? 'تعديل بيانات الفصل' : 'إضافة فصل جديد'}</h3>
              <form onSubmit={saveClass} className="space-y-4">
                <div>
                  <input
                    type="text"
                    placeholder="اسم الفصل"
                    className="w-full p-3 border border-gray-300 rounded-lg text-right"
                    value={formData.name}
                    onChange={(e) => setFormData({...formData, name: e.target.value})}
                    required
                  />
                </div>
                <div>
                  <select
                    className="w-full p-3 border border-gray-300 rounded-lg text-right"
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
                    className="w-full p-3 border border-gray-300 rounded-lg text-right"
                    onChange={e => setFormData({ ...formData, grade: e.target.value })} />
                </div>
                <div>
                  <input
                    type="text"
                    placeholder="اسم الخادم (اختياري)"
                    className="w-full p-3 border border-gray-300 rounded-lg text-right"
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
                      className="rounded border-gray-300 text-blue-600 shadow-sm focus:border-blue-300 focus:ring focus:ring-blue-200 focus:ring-opacity-50"
                    />
                    <span className="mr-2 text-sm text-gray-900">فصل نشط</span>
                  </label>
                </div>
                <div className="flex gap-4">
                  <button
                    type="submit" disabled={saving}
                    className="flex-1 bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    {editingClass ? 'حفظ التغييرات' : 'إضافة'}
                  </button>
                  <button
                    type="button"
                    onClick={closeForm} disabled={saving}
                    className="flex-1 bg-gray-300 text-gray-700 py-2 px-4 rounded-lg hover:bg-gray-400 transition-colors"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}

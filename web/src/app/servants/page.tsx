'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect } from 'react'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { toast } from 'react-hot-toast'
import { classesAPI, servantsAPI } from '@/services/api'
import { PageLoader } from '@/components/ui/Loader'
import { PencilIcon, PlusIcon, TrashIcon, UsersIcon } from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import Modal from '@/components/ui/Modal'

interface Servant {
  _id: string
  name: string
  phone?: string
  assignedClass?: string
  role?: string
  createdAt: string
}

export default function ServantsPage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()
  
  const [classes, setClasses] = useState<{ _id: string; name: string }[]>([])
  const [servants, setServants] = useState<Servant[]>([])
  const [loading, setLoading] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingServant, setEditingServant] = useState<Servant | null>(null)
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    assignedClass: ''
  })
  const [searchTerm, setSearchTerm] = useState('')

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login')
      return
    }
    
    // Check if user has permission to access servants page
    if (isAuthenticated && user && user.role !== 'admin' && user.role !== 'serviceLeader') {
      toast.error('ليس لديك صلاحية للوصول لهذه الصفحة')
      router.push('/dashboard')
      return
    }
    
    if (isAuthenticated) {
      fetchServants()
      if (user?.role === 'admin') {
        classesAPI.getAll().then(result => {
          if (result.success) setClasses(result.data)
        })
      }
    }
  }, [isAuthenticated, isLoading, router, user])

  const fetchServants = async () => {
    try {
      setLoading(true)
      const response = await servantsAPI.getAll()
      if (response.success && response.data) {
        setServants(response.data)
      } else {
        toast.error('فشل في تحميل بيانات الخدام')
        setServants([])
      }
    } catch (error: any) {
      console.error('Error fetching servants:', error)
      toast.error('حدث خطأ في تحميل بيانات الخدام')
      setServants([])
    } finally {
      setLoading(false)
    }
  }

  const handleAddServant = async (e: React.FormEvent) => {
    e.preventDefault()
    
    // التحقق من البيانات المطلوبة
    if (!formData.name.trim()) {
      toast.error('الاسم مطلوب')
      return
    }

    try {
      const response = await servantsAPI.create(formData)
      if (response.success) {
        toast.success('تم إضافة الخادم بنجاح')
        setFormData({
          name: '',
          phone: '',
          assignedClass: ''
        })
        setShowAddModal(false)
        fetchServants()
      } else {
        toast.error(response.error || 'حدث خطأ في إضافة الخادم')
      }
    } catch (error: any) {
      console.error('Error adding servant:', error)
      const errorMessage = error.response?.data?.error || 'حدث خطأ في إضافة الخادم'
      toast.error(errorMessage)
    }
  }

  const handleEditServant = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingServant) return

    // التحقق من البيانات المطلوبة
    if (!formData.name.trim()) {
      toast.error('الاسم مطلوب')
      return
    }

    try {
      const response = await servantsAPI.update(editingServant._id, formData)
      if (response.success) {
        toast.success('تم تحديث بيانات الخادم بنجاح')
        setEditingServant(null)
        setFormData({
          name: '',
          phone: '',
          assignedClass: ''
        })
        fetchServants()
      } else {
        toast.error(response.error || 'حدث خطأ في تحديث بيانات الخادم')
      }
    } catch (error: any) {
      console.error('Error updating servant:', error)
      const errorMessage = error.response?.data?.error || 'حدث خطأ في تحديث بيانات الخادم'
      toast.error(errorMessage)
    }
  }

  const handleDeleteServant = async (id: string) => {
    if (!confirm('هل أنت متأكد من حذف هذا الخادم؟')) return

    try {
      const response = await servantsAPI.delete(id)
      if (response.success) {
        toast.success('تم حذف الخادم بنجاح')
        fetchServants()
      } else {
        toast.error(response.error || 'حدث خطأ في حذف الخادم')
      }
    } catch (error: any) {
      console.error('Error deleting servant:', error)
      const errorMessage = error.response?.data?.error || 'حدث خطأ في حذف الخادم'
      toast.error(errorMessage)
    }
  }

  const openEditModal = (servant: Servant) => {
    setEditingServant(servant)
    setFormData({
      name: servant.name,
      phone: servant.phone || '',
      assignedClass: servant.assignedClass || ''
    })
  }

  const filteredServants = servants.filter(servant =>
    servant.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (servant.phone && servant.phone.includes(searchTerm)) ||
    (servant.role && servant.role.toLowerCase().includes(searchTerm.toLowerCase()))
  )

  if (loading) {
    return <PageLoader message="جاري تحميل بيانات الخدام..." />
  }

  return (
    <div className="min-h-screen bg-gray-50" dir="rtl">
      <PageHeader title="إدارة الخدام" subtitle="إدارة بيانات الخدام وأدوارهم" icon={UsersIcon} />

      <main className="page-main">

      {/* Search and Add Button */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="flex-1">
          <input
            type="text"
            placeholder="البحث عن خادم..."
            className="input-field"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <Button
          icon={PlusIcon}
          onClick={() => { setFormData({ name: '', phone: '', assignedClass: '' }); setShowAddModal(true) }}
        >
          إضافة خادم جديد
        </Button>
      </div>

      {/* Servants Table */}
      <Card padding="none" className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                  الاسم
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                  الهاتف
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                  {user?.role === 'admin' ? 'الفصل المخصص' : 'الدور'}
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500">
                  الإجراءات
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredServants.map((servant) => (
                <tr key={servant._id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <div className="text-sm font-medium text-gray-900">
                      {servant.name}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <div className="text-sm text-gray-900">
                      {servant.phone || '-'}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    <div className="text-sm text-gray-900">
                      {user?.role === 'admin' ? classes.find(group => group._id === servant.assignedClass)?.name || 'بدون فصل' : 'خادم'}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right">
                    {user?.role === 'admin' && <div className="flex space-x-2 space-x-reverse">
                      <Button variant="soft" size="sm" icon={PencilIcon} onClick={() => openEditModal(servant)}>تعديل</Button>
                      <Button variant="softDanger" size="sm" icon={TrashIcon} onClick={() => handleDeleteServant(servant._id)}>حذف</Button>
                    </div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filteredServants.length === 0 && (
          <div className="text-center py-12">
            <p className="text-gray-500">لا توجد خدام مطابقة للبحث</p>
          </div>
        )}
      </Card>

      {/* Add Servant Modal */}
      {showAddModal && (
        <Modal open title="إضافة خادم جديد" onClose={() => setShowAddModal(false)}>
          <form onSubmit={handleAddServant} className="space-y-4">
                <div>
                  <input
                    type="text"
                    placeholder="اسم الخادم"
                    className="input-field"
                    value={formData.name}
                    onChange={(e) => setFormData({...formData, name: e.target.value})}
                    required
                  />
                </div>
                <div>
                  <input
                    type="tel"
                    placeholder="رقم الهاتف"
                    className="input-field"
                    value={formData.phone}
                    onChange={(e) => setFormData({...formData, phone: e.target.value})}
                  />
                </div>
                {user?.role === 'admin' && (
                  <select className="input-field" aria-label="الفصل المخصص"
                    value={formData.assignedClass} onChange={e => setFormData({ ...formData, assignedClass: e.target.value })}>
                    <option value="">بدون فصل مخصص</option>
                    {classes.map(group => <option key={group._id} value={group._id}>{group.name}</option>)}
                  </select>
                )}
                <div className="flex gap-4">
                  <Button className="flex-1" type="submit">
                    إضافة
                  </Button>
                  <Button variant="secondary" className="flex-1" type="button" onClick={() => setShowAddModal(false)}>
                    إلغاء
                  </Button>
                </div>
              </form>
        </Modal>
      )}

      {/* Edit Servant Modal */}
      {editingServant && (
        <Modal open title="تعديل بيانات الخادم" onClose={() => setEditingServant(null)}>
          <form onSubmit={handleEditServant} className="space-y-4">
                <div>
                  <input
                    type="text"
                    placeholder="اسم الخادم"
                    className="input-field"
                    value={formData.name}
                    onChange={(e) => setFormData({...formData, name: e.target.value})}
                    required
                  />
                </div>
                <div>
                  <input
                    type="tel"
                    placeholder="رقم الهاتف"
                    className="input-field"
                    value={formData.phone}
                    onChange={(e) => setFormData({...formData, phone: e.target.value})}
                  />
                </div>
                {user?.role === 'admin' && (
                  <select className="input-field" aria-label="الفصل المخصص"
                    value={formData.assignedClass} onChange={e => setFormData({ ...formData, assignedClass: e.target.value })}>
                    <option value="">بدون فصل مخصص</option>
                    {classes.map(group => <option key={group._id} value={group._id}>{group.name}</option>)}
                  </select>
                )}
                <div className="flex gap-4">
                  <Button className="flex-1" type="submit">
                    حفظ التغييرات
                  </Button>
                  <Button variant="secondary" className="flex-1" type="button" onClick={() => setEditingServant(null)}>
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

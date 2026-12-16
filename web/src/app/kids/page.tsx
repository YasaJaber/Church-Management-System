'use client'

export const dynamic = 'force-dynamic'

import { useState, useEffect } from 'react'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { toast } from 'react-hot-toast'
import { PageLoader } from '@/components/ui/Loader'
import AddKidForm from '@/components/AddKidForm'
import KidCard from '@/components/KidCard'
import { kidsAPI } from '@/services/api'
import { MagnifyingGlassIcon, PhotoIcon, PlusIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import Modal from '@/components/ui/Modal'

interface Kid {
  _id: string
  name: string
  phone?: string
  notes?: string
  image?: string | null
  thumbnail?: string | null
  optimizedImage?: string | null
}

export default function KidsPage() {
  const { user, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()

  const [kids, setKids] = useState<Kid[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [showAddModal, setShowAddModal] = useState(false)

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login')
      return
    }

    if (isAuthenticated) {
      loadKids()
    }
  }, [isAuthenticated, isLoading, router])

  const loadKids = async () => {
    setLoading(true)
    try {
      const response = await kidsAPI.getAll()

      if (response.success) {
        setKids(response.data || [])
      } else {
        toast.error(response.error || 'فشل في تحميل بيانات الأطفال')
      }
    } catch (error) {
      console.error('Error loading kids:', error)
      toast.error('حدث خطأ في تحميل البيانات')
    } finally {
      setLoading(false)
    }
  }

  const handleAddSuccess = (newKid: Kid) => {
    setKids((prev) => [newKid, ...prev])
    setShowAddModal(false)
  }

  const handleDelete = async (kidId: string) => {
    const kidToDelete = kids.find((k) => k._id === kidId)
    if (!kidToDelete) return

    const confirmMessage = `هل أنت متأكد من حذف "${kidToDelete.name}"؟`
    if (!confirm(confirmMessage)) return

    try {
      const response = await kidsAPI.delete(kidId)

      if (response.success) {
        setKids((prev) => prev.filter((k) => k._id !== kidId))
        toast.success('تم حذف الطفل بنجاح')
      } else {
        toast.error(response.error || 'فشل في حذف الطفل')
      }
    } catch (error) {
      console.error('Error deleting kid:', error)
      toast.error('حدث خطأ في حذف الطفل')
    }
  }

  // Filter kids based on search
  const filteredKids = kids.filter((kid) =>
    kid.name.toLowerCase().includes(searchTerm.toLowerCase())
  )

  if (isLoading || loading) {
    return <PageLoader message="جاري تحميل البيانات..." />
  }

  if (!isAuthenticated) {
    return null
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <PageHeader
        title="إدارة الأطفال (مع الصور)"
        icon={PhotoIcon}
        actions={
          <Button variant="gold" size="sm" icon={PlusIcon} onClick={() => setShowAddModal(true)}>
            <span className="hidden sm:inline">إضافة طفل</span>
            <span className="sm:hidden">إضافة</span>
          </Button>
        }
      />

      {/* Main Content */}
      <main className="page-main">
        {/* Search Bar */}
        <Card padding="sm" className="mb-6">
          <div className="flex flex-col sm:flex-row gap-4 items-center">
            <div className="relative flex-1 w-full">
              <MagnifyingGlassIcon className="w-5 h-5 absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="البحث بالاسم..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="input-field pr-10"
              />
            </div>
            <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
              <UserGroupIcon className="w-5 h-5" />
              <span>
                {filteredKids.length} طفل
                {searchTerm && ` (من ${kids.length})`}
              </span>
            </div>
          </div>
        </Card>

        {/* Kids Grid */}
        {filteredKids.length === 0 ? (
          <Card padding="lg" className="text-center">
            <UserGroupIcon className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">
              {searchTerm ? 'لا توجد نتائج' : 'لا يوجد أطفال مسجلين'}
            </h3>
            <p className="text-gray-500 dark:text-gray-400 mb-6">
              {searchTerm
                ? 'جرب البحث بكلمة أخرى'
                : 'ابدأ بإضافة طفل جديد باستخدام الزر أعلاه'}
            </p>
            {!searchTerm && (
              <Button onClick={() => setShowAddModal(true)}>
                <PlusIcon className="w-5 h-5" />
                إضافة طفل جديد
              </Button>
            )}
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredKids.map((kid) => (
              <KidCard
                key={kid._id}
                kid={kid}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}
      </main>

      {/* Add Kid Modal */}
      {showAddModal && (
        <Modal open size="md" title="إضافة طفل جديد" onClose={() => setShowAddModal(false)}>
          <AddKidForm
            onSuccess={handleAddSuccess}
            onCancel={() => setShowAddModal(false)}
          />
        </Modal>
      )}
    </div>
  )
}

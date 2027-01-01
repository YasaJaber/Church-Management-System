'use client'

import { churchName, description } from '@/config/site'

import { useState, useEffect } from 'react'
import { useAuth } from '@/context/AuthContextSimple'
import { useRouter } from 'next/navigation'
import { toast } from 'react-hot-toast'
import { ButtonLoader, PageLoader } from '@/components/ui/Loader'
import { EyeIcon, EyeSlashIcon } from '@heroicons/react/24/outline'
import Button from '@/components/ui/Button'
import ThemeToggle from '@/components/ui/ThemeToggle'

// A scanned child card asks for sign-in first, then opens that child's card.
const landingPage = () => {
  const child = new URLSearchParams(window.location.search).get('child') || ''
  return /^[a-f\d]{24}$/i.test(child) ? `/child-card?child=${child}` : '/dashboard'
}

export default function LoginScreen() {
  const { login, isAuthenticated, isLoading } = useAuth()
  const router = useRouter()

  const [formData, setFormData] = useState({
    username: '',
    password: '',
    rememberMe: false
  })
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Redirect if already authenticated
  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace(landingPage())
    }
  }, [isAuthenticated, isLoading, router])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!formData.username || !formData.password) {
      toast.error('يرجى إدخال اسم المستخدم وكلمة المرور')
      return
    }

    setIsSubmitting(true)

    try {
      const result = await login(formData)

      if (result.success) {
        toast.success('مرحباً بك في نظام إدارة الكنيسة!')
        router.replace(landingPage())
      }
    } catch (error: any) {
      console.error('Login error:', error)
      toast.error(error.message || 'فشل تسجيل الدخول')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }))
  }

  // Stays up after signing in too, until the dashboard is ready
  if (isAuthenticated) {
    return <PageLoader message="جاري التحقق من المصادقة..." />
  }

  return (
    <div className="min-h-screen flex">
      {/* Left side - Image/Branding */}
      <div className="hidden lg:flex lg:w-1/2 relative bg-gradient-to-br from-primary-800 to-primary-950 items-center justify-center p-12">
        <div className="text-center text-white">
          <div className="mb-8">
            <img
              src="/saint-george.png"
              alt="كنيسة مار جرجس - بأولاد علي"
              className="w-40 h-40 mx-auto rounded-2xl shadow-2xl ring-4 ring-gold-500/60"
            />
          </div>
          <h1 className="text-4xl font-bold mb-4">
            {churchName}
          </h1>
          <p className="text-xl mb-6 text-gold-400">
            نظام إدارة الكنيسة
          </p>
          <p className="text-primary-100 text-lg max-w-lg leading-relaxed">
            {description}
          </p>
        </div>
      </div>

      {/* Right side - Login Form */}
      <div className="relative flex w-full items-center justify-center p-4 sm:p-8 lg:w-1/2">
        <div className="absolute left-4 top-4"><ThemeToggle look="page" /></div>
        <div className="card w-full max-w-md p-6 sm:p-8">
          <div className="text-center mb-8">
            <img src="/saint-george.png" alt="" className="mx-auto mb-4 h-20 w-20 rounded-2xl ring-2 ring-gold-500/60 lg:hidden" />
            <p className="lg:hidden mb-2 font-bold text-primary-800 dark:text-gold-400">{churchName}</p>
            <h2 className="text-3xl font-bold text-gray-900 mb-2">
              تسجيل الدخول
            </h2>
            <p className="text-gray-600">
              مرحباً بك، يرجى تسجيل الدخول للمتابعة
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label htmlFor="username" className="block text-sm font-medium text-gray-700 mb-2">
                اسم المستخدم
              </label>
              <input
                id="username"
                name="username"
                type="text"
                required
                value={formData.username}
                onChange={handleInputChange}
                className="input-field"
                placeholder="أدخل اسم المستخدم"
                disabled={isLoading || isSubmitting}
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-2">
                كلمة المرور
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={formData.password}
                  onChange={handleInputChange}
                  className="input-field pl-11"
                  placeholder="أدخل كلمة المرور"
                  disabled={isLoading || isSubmitting}
                />
                <button
                  type="button"
                  className="absolute inset-y-0 left-0 flex items-center pl-3"
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  onClick={() => setShowPassword(!showPassword)}
                  disabled={isLoading || isSubmitting}
                >
                  {showPassword ? (
                    <EyeSlashIcon className="h-5 w-5 text-gray-400" />
                  ) : (
                    <EyeIcon className="h-5 w-5 text-gray-400" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center">
                <input
                  id="rememberMe"
                  name="rememberMe"
                  type="checkbox"
                  checked={formData.rememberMe}
                  onChange={handleInputChange}
                  className="h-4 w-4 text-primary-600 focus:ring-primary-500 border-gray-300 rounded"
                  disabled={isLoading || isSubmitting}
                />
                <label htmlFor="rememberMe" className="mr-2 block text-sm text-gray-700">
                  تذكرني
                </label>
              </div>
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={isLoading || isSubmitting}>
              {isSubmitting ? <ButtonLoader>جاري تسجيل الدخول...</ButtonLoader> : 'تسجيل الدخول'}
            </Button>
          </form>

          <div className="mt-8 text-center">
            <p className="text-sm text-gray-600">
              <span className="lg:hidden">{description}</span><span className="hidden lg:inline">الدخول مخصص للخدام المسجلين بالكنيسة</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

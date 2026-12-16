import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'react-hot-toast'
import { compressImage } from '@/utils/compressImage'

// The server's upload limit; it applies to the compressed photo.
const MAX_UPLOAD = 10 * 1024 * 1024

// The photo chosen in a child's form, compressed and ready to upload.
export function usePhotoPicker() {
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [isCompressing, setIsCompressing] = useState(false)
  const latest = useRef(0)

  useEffect(() => () => {
    if (imagePreview?.startsWith('blob:')) URL.revokeObjectURL(imagePreview)
  }, [imagePreview])

  // Also drops a photo that is still being compressed, so it cannot land on another child.
  const resetPhoto = useCallback((preview: string | null = null) => {
    latest.current++
    setIsCompressing(false)
    setImageFile(null)
    setImagePreview(preview)
  }, [])

  const handleFileSelect = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // Lets the same photo be chosen again after it is removed.
    e.target.value = ''
    if (!file) return

    if (!file.type.startsWith('image/')) {
      toast.error('يرجى اختيار ملف صورة صالح')
      return
    }

    const current = ++latest.current
    setIsCompressing(true)
    const photo = await compressImage(file)
    if (current !== latest.current) return
    setIsCompressing(false)

    if (photo.size > MAX_UPLOAD) {
      toast.error('حجم الصورة يجب أن يكون أقل من 10 ميجابايت')
      return
    }

    setImageFile(photo)
    setImagePreview(URL.createObjectURL(photo))
  }, [])

  return { imageFile, imagePreview, isCompressing, handleFileSelect, resetPhoto }
}

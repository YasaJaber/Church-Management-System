'use client'

import { useEffect, useCallback } from 'react'
import { Portal } from '@headlessui/react'
import { XMarkIcon } from '@heroicons/react/24/outline'

interface ImageModalProps {
  isOpen: boolean
  imageUrl: string | null
  alt?: string
  childName?: string
  onClose: () => void
}

export default function ImageModal({
  isOpen,
  imageUrl,
  alt,
  childName,
  onClose,
}: ImageModalProps) {
  const displayName = alt || childName || 'صورة'
  // Handle escape key press
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Tells a dialog behind the photo that this press was for the photo.
        e.preventDefault()
        onClose()
      }
    },
    [onClose]
  )

  // Add/remove event listener
  useEffect(() => {
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
      // Prevent body scroll when modal is open
      document.body.style.overflow = 'hidden'
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = 'unset'
    }
  }, [isOpen, handleKeyDown])

  if (!isOpen || !imageUrl) {
    return null
  }

  // Rendered on the body so it covers any card, table or dialog that contains the photo.
  return (
    <Portal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={displayName}
        className="fixed inset-0 z-[100] flex items-center justify-center bg-black bg-opacity-80 p-4"
        onClick={(e) => {
          e.stopPropagation()
          onClose()
        }}
      >
        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-10 p-2 bg-white/20 hover:bg-white/30 rounded-full transition-colors"
          title="إغلاق"
          aria-label="إغلاق"
        >
          <XMarkIcon className="w-6 h-6 text-white" />
        </button>

        {/* Image container */}
        <div
          className="relative max-w-full max-h-full"
          onClick={(e) => e.stopPropagation()}
        >
          <img
            src={imageUrl}
            alt={displayName}
            className="max-w-full max-h-[90vh] object-contain rounded-xl shadow-2xl"
            loading="lazy"
          />
        </div>

        {/* Caption */}
        {displayName && (
          <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 bg-black bg-opacity-60 text-white px-4 py-2 rounded-xl">
            {displayName}
          </div>
        )}
      </div>
    </Portal>
  )
}

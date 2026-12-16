'use client'

import type { ReactNode } from 'react'
import { Dialog } from '@headlessui/react'
import { XMarkIcon } from '@heroicons/react/24/outline'

const widths = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }

interface Props {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  size?: keyof typeof widths
  // While something is being saved the dialog cannot be closed.
  busy?: boolean
  children: ReactNode
}

export default function Modal({ open, onClose, title, description, size = 'sm', busy = false, children }: Props) {
  return (
    <Dialog open={open} onClose={() => { if (!busy) onClose() }} dir="rtl" className="relative z-50">
      <div className="fixed inset-0 bg-primary-950/60 backdrop-blur-sm" aria-hidden="true" />
      {/* The panel fills the screen on purpose: pressing beside the box must not discard a half-filled form. */}
      <Dialog.Panel className="fixed inset-0 flex items-center justify-center p-4">
        <div className={`flex max-h-full w-full flex-col overflow-hidden rounded-2xl bg-white text-right shadow-2xl ${widths[size]}`}>
          <div className="flex items-start justify-between gap-4 border-b border-gray-200 px-5 py-4 sm:px-6">
            <div className="min-w-0">
              <Dialog.Title className="text-lg font-bold text-gray-900">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-0.5 text-sm text-gray-500">{description}</Dialog.Description>}
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              aria-label="إغلاق"
              className="-m-1.5 rounded-xl p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 disabled:opacity-50"
            >
              <XMarkIcon className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <div className="overflow-y-auto p-5 sm:p-6">{children}</div>
        </div>
      </Dialog.Panel>
    </Dialog>
  )
}

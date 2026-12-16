'use client'

import { useState } from 'react'
import ImageModal from './ImageModal'
import { EyeIcon, UserIcon } from '@heroicons/react/24/outline'

const sizes = {
  sm: { box: 'w-10 h-10', icon: 'w-5 h-5' },
  md: { box: 'w-12 h-12', icon: 'w-6 h-6' },
  lg: { box: 'w-14 h-14', icon: 'w-7 h-7' },
  xl: { box: 'w-16 h-16', icon: 'w-8 h-8' },
}

interface Props {
  name: string
  image?: string | null
  size?: keyof typeof sizes
  border?: string
  placeholder?: string
}

// The child's photo; pressing anywhere on it opens the full-size image.
export default function ChildAvatar({
  name,
  image,
  size = 'md',
  border = 'border-2 border-gray-200',
  placeholder = 'bg-gradient-to-br from-primary-100 to-primary-200 text-primary-500',
}: Props) {
  const [open, setOpen] = useState(false)
  const { box, icon } = sizes[size]

  if (!image) {
    return (
      <div className={`${box} ${border} ${placeholder} flex-shrink-0 rounded-full flex items-center justify-center`}>
        <UserIcon className={icon} />
      </div>
    )
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`${box} group/avatar relative flex-shrink-0 rounded-full cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500`}
        title="تكبير الصورة"
        aria-label={`تكبير صورة ${name}`}
      >
        <img
          src={image.replace('/upload/', '/upload/c_fill,w_160,h_160,f_auto,q_auto/')}
          alt=""
          className={`${box} ${border} rounded-full object-cover`}
          loading="lazy"
        />
        <span className="absolute -bottom-1 -right-1 bg-primary-600 rounded-full p-1 shadow-md transition-colors group-hover/avatar:bg-primary-700">
          <EyeIcon className="w-3 h-3 text-white" />
        </span>
      </button>
      <ImageModal
        isOpen={open}
        imageUrl={image.replace('/upload/', '/upload/c_limit,w_1600,h_1600,f_auto,q_auto/')}
        childName={name}
        onClose={() => setOpen(false)}
      />
    </>
  )
}

import type { ReactNode } from 'react'
import Image from 'next/image'
import emblem from './loader-emblem.png'
import styles from './Loader.module.css'

const DEFAULT_MESSAGE = 'جاري التحميل...'

function Medallion({ className }: { className: string }) {
  return (
    <div className={`${styles.medallion} ${className}`} aria-hidden="true">
      <span className={styles.halo} />
      <span className={styles.track} />
      <span className={styles.orbit} />
      <span className={styles.counterOrbit} />
      <span className={styles.disc}>
        <Image src={emblem} alt="" priority className={styles.emblem} />
      </span>
    </div>
  )
}

/** Fills the screen while a page (or the signed-in user) is loading. */
export function PageLoader({ message = DEFAULT_MESSAGE }: { message?: string }) {
  return (
    <div
      role="status"
      dir="rtl"
      className="min-h-screen w-full flex flex-col items-center justify-center px-6 text-center bg-gray-50"
    >
      <Medallion className={styles.large} />
      <p className="mt-9 text-lg font-bold text-gray-800">كنيسة الشهيد مار جرجس - بأولاد علي</p>
      <p className="mt-2 text-sm font-medium text-gray-500">{message}</p>
    </div>
  )
}

/** Stands in for a list, card or dialog body while its data is loading. */
export function SectionLoader({ message = DEFAULT_MESSAGE, className = '' }: { message?: string; className?: string }) {
  return (
    <div
      role="status"
      dir="rtl"
      className={`w-full flex flex-col items-center justify-center py-12 text-center ${className}`}
    >
      <Medallion className={styles.medium} />
      <p className="mt-6 text-sm font-medium text-gray-500">{message}</p>
    </div>
  )
}

/** The same ring at text size, in the colour of the text around it. */
export function Spinner({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`${styles.spinner} ${className}`} />
}

/** A busy button's label: the small ring next to its text. */
export function ButtonLoader({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center justify-center gap-2">
      <Spinner />
      {children}
    </span>
  )
}

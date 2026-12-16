import type { ReactNode } from 'react'
import PageBackButton from './PageBackButton'
import ThemeToggle from './ThemeToggle'
import type { Icon } from './Button'

interface Props {
  title: ReactNode
  subtitle?: ReactNode
  icon?: Icon
  /** The class the page is limited to, shown next to the title. */
  className?: string
  /** A short figure such as the number of children. */
  meta?: ReactNode
  actions?: ReactNode
  /** Where the back button leads; false hides it. */
  back?: { href?: string; label?: string } | false
  logo?: boolean
}

export default function PageHeader({ title, subtitle, icon: IconComponent, className, meta, actions, back = {}, logo }: Props) {
  return (
    <header dir="rtl" className="no-print border-b-[3px] border-gold-500 bg-gradient-to-l from-primary-900 to-primary-800 text-white">
      <div className="mx-auto flex min-h-[4.5rem] max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
        {back && <PageBackButton {...back} />}
        {logo && <img src="/saint-george.png" alt="" className="h-11 w-11 flex-shrink-0 rounded-xl ring-2 ring-gold-500/70" />}
        {IconComponent && (
          <span className="hidden h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-white/10 text-gold-400 sm:flex" aria-hidden="true">
            <IconComponent className="h-6 w-6" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-bold leading-snug sm:text-xl">
            {title}
            {className && (
              <span className="mr-2 inline-block rounded-full bg-gold-500/20 px-2.5 py-0.5 align-middle text-xs font-medium text-gold-300">{className}</span>
            )}
          </h1>
          {subtitle && <p className="mt-0.5 hidden text-sm text-primary-200 sm:block">{subtitle}</p>}
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          {meta && <span className="hidden whitespace-nowrap rounded-full bg-white/10 px-3 py-1.5 text-sm text-primary-100 md:inline">{meta}</span>}
          {actions}
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}

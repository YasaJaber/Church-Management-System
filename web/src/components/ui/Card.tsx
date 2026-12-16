import type { HTMLAttributes, ReactNode } from 'react'
import type { Icon } from './Button'

const paddings = { none: '', sm: 'p-4', md: 'p-5 sm:p-6', lg: 'p-8 sm:p-10' }

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: keyof typeof paddings
}

export default function Card({ padding = 'md', className = '', ...rest }: CardProps) {
  return <div {...rest} className={`card ${paddings[padding]} ${className}`} />
}

const tones = {
  primary: 'bg-primary-50 text-primary-600',
  gold: 'bg-gold-100 text-gold-700',
  success: 'bg-green-50 text-green-600',
  danger: 'bg-red-50 text-red-600',
  warning: 'bg-amber-50 text-amber-600',
  neutral: 'bg-gray-100 text-gray-500',
}

export type Tone = keyof typeof tones

const tileSizes = {
  sm: ['h-9 w-9 rounded-xl', 'h-5 w-5'],
  md: ['h-12 w-12 rounded-2xl', 'h-6 w-6'],
  lg: ['h-16 w-16 rounded-2xl', 'h-8 w-8'],
}

/** An icon on a tinted square. */
export function IconTile({ icon: IconComponent, tone = 'primary', size = 'md', className = '' }: {
  icon: Icon
  tone?: Tone
  size?: keyof typeof tileSizes
  className?: string
}) {
  const [box, glyph] = tileSizes[size]
  return (
    <span className={`inline-flex flex-shrink-0 items-center justify-center ${box} ${tones[tone]} ${className}`} aria-hidden="true">
      <IconComponent className={glyph} />
    </span>
  )
}

/** One figure with its label, e.g. the totals at the top of a page. */
export function StatCard({ icon, tone, label, value, hint }: {
  icon: Icon
  tone?: Tone
  label: ReactNode
  value: ReactNode
  hint?: ReactNode
}) {
  return (
    <Card padding="none" className="flex items-center gap-3 p-4 sm:gap-4 sm:p-5">
      <IconTile icon={icon} tone={tone} />
      <div className="min-w-0">
        <p className="text-xs font-medium text-gray-500 sm:text-sm">{label}</p>
        <p className="mt-0.5 text-xl font-bold tabular-nums text-gray-900 sm:text-2xl">{value}</p>
        {hint && <p className="mt-0.5 text-xs text-gray-500">{hint}</p>}
      </div>
    </Card>
  )
}

/** A heading inside a page or card, with its icon. */
export function SectionTitle({ icon: IconComponent, children, className = '' }: {
  icon?: Icon
  children: ReactNode
  className?: string
}) {
  return (
    <h2 className={`flex items-center gap-2 text-lg font-bold text-gray-900 ${className}`}>
      {IconComponent && <IconComponent className="h-5 w-5 flex-shrink-0 text-gold-600" aria-hidden="true" />}
      {children}
    </h2>
  )
}

/** A small icon in front of a short text, e.g. a phone number or a note. */
export function IconText({ icon: IconComponent, children, className = '', iconClassName = '' }: {
  icon: Icon
  children: ReactNode
  className?: string
  iconClassName?: string
}) {
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 ${className}`}>
      <IconComponent className={`h-4 w-4 flex-shrink-0 ${iconClassName}`} aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </span>
  )
}

export function EmptyState({ icon, tone = 'neutral', title, children }: {
  icon: Icon
  tone?: Tone
  title: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center px-4 py-12 text-center">
      <IconTile icon={icon} tone={tone} size="lg" className="mb-4" />
      <p className="font-bold text-gray-900">{title}</p>
      {children && <div className="mt-1 text-sm text-gray-500">{children}</div>}
    </div>
  )
}

const medals = ['bg-gold-500 text-primary-950', 'bg-gray-400 text-primary-950', 'bg-amber-700 text-white']

/** Position in a ranking; the first three get gold, silver and bronze. */
export function RankBadge({ rank }: { rank: number }) {
  return (
    <span className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold tabular-nums ${medals[rank - 1] || 'bg-gray-100 text-gray-600'}`}>
      {rank}
    </span>
  )
}

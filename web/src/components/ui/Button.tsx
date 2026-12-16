import type { ButtonHTMLAttributes, ComponentType, SVGProps } from 'react'

export type Icon = ComponentType<SVGProps<SVGSVGElement>>

const variants = {
  primary: 'bg-primary-600 text-white shadow-sm hover:bg-primary-700',
  gold: 'bg-gold-500 text-primary-950 shadow-sm hover:bg-gold-400',
  success: 'bg-green-600 text-white shadow-sm hover:bg-green-700',
  danger: 'bg-red-600 text-white shadow-sm hover:bg-red-700',
  secondary: 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50',
  soft: 'bg-primary-50 text-primary-700 hover:bg-primary-100',
  softSuccess: 'bg-green-50 text-green-700 hover:bg-green-100',
  softDanger: 'bg-red-50 text-red-700 hover:bg-red-100',
  softWarning: 'bg-amber-50 text-amber-800 hover:bg-amber-100',
  ghost: 'text-gray-600 hover:bg-gray-100',
  // For the navy page header.
  onDark: 'bg-white/10 text-white ring-1 ring-inset ring-white/20 hover:bg-white/20',
}

const sizes = {
  sm: 'min-h-[2.25rem] px-3 py-1.5 text-sm',
  md: 'min-h-[2.75rem] px-4 py-2 text-sm',
  lg: 'min-h-[3rem] px-6 py-2.5 text-base',
  icon: 'h-10 w-10 flex-shrink-0',
}

export interface ButtonStyle {
  variant?: keyof typeof variants
  size?: keyof typeof sizes
  className?: string
}

/** The button look for elements that are not a <button>, such as links. */
export function buttonClass({ variant = 'primary', size = 'md', className = '' }: ButtonStyle = {}) {
  return `inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:ring-offset-gray-900 ${variants[variant]} ${sizes[size]} ${className}`
}

interface Props extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonStyle {
  icon?: Icon
}

// Like a plain <button>, this submits its form unless type="button" is given.
export default function Button({ variant, size, className, icon: IconComponent, children, ...rest }: Props) {
  return (
    <button {...rest} className={buttonClass({ variant, size, className })}>
      {IconComponent && <IconComponent className="h-5 w-5 flex-shrink-0" aria-hidden="true" />}
      {children}
    </button>
  )
}

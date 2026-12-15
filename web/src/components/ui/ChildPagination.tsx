import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline'

interface Props {
  number: number
  pages: number
  total: number
  from: number
  to: number
  go: (page: number) => void
  // For narrow containers: a page list instead of numbered buttons, as on mobile.
  compact?: boolean
}

// Always seven slots once pages are collapsed, so the buttons do not move between clicks.
function slots(number: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  if (number <= 4) return [1, 2, 3, 4, 5, null, pages]
  if (number >= pages - 3) return [1, null, pages - 4, pages - 3, pages - 2, pages - 1, pages]
  return [1, null, number - 1, number, number + 1, null, pages]
}

export default function ChildPagination({ number, pages, total, from, to, go, compact = false }: Props) {
  if (pages <= 1) return null
  const change = (page: number) => {
    const container = document.querySelector('button[aria-expanded="true"]') || document.querySelector('main')
    go(page)
    container?.scrollIntoView({ block: 'start' })
  }
  const base = 'h-10 min-w-[2.5rem] inline-flex items-center justify-center rounded-lg border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500'
  const idle = 'bg-white border-gray-300 text-gray-700 hover:border-blue-500'
  const step = `${base} ${idle} gap-1 px-3 disabled:opacity-40 disabled:pointer-events-none`
  return (
    // The mobile margin keeps the floating theme button off the controls at the end of the page.
    <nav aria-label="صفحات الأطفال" dir="rtl" className="flex flex-col items-center gap-3 mt-5 mb-16 sm:mb-0">
      <div className="flex items-center gap-1.5">
        <button type="button" className={step} onClick={() => change(number - 1)} disabled={number === 1}>
          <ChevronRightIcon className="w-4 h-4" aria-hidden="true" />
          السابق
        </button>
        <div className={`hidden ${compact ? '' : 'sm:flex'} items-center gap-1.5`}>
          {slots(number, pages).map((page, i) => page === null ? (
            <span key={`gap-${i}`} className="w-10 text-center text-gray-500" aria-hidden="true">…</span>
          ) : (
            <button
              key={page}
              type="button"
              className={`${base} px-2 ${page === number ? 'bg-blue-600 border-blue-600 text-white' : idle}`}
              onClick={() => page !== number && change(page)}
              aria-label={`صفحة ${page}`}
              aria-current={page === number ? 'page' : undefined}
            >
              {page}
            </button>
          ))}
        </div>
        <select
          className={`${compact ? '' : 'sm:hidden'} h-10 rounded-lg border border-gray-300 bg-white text-gray-700 text-sm`}
          aria-label="اختر الصفحة"
          value={number}
          onChange={event => change(Number(event.target.value))}
        >
          {Array.from({ length: pages }, (_, i) => <option key={i} value={i + 1}>صفحة {i + 1}</option>)}
        </select>
        <button type="button" className={step} onClick={() => change(number + 1)} disabled={number === pages}>
          التالي
          <ChevronLeftIcon className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
      <p className="text-sm text-gray-600" aria-live="polite">
        صفحة {number} من {pages} · عرض {from} إلى {to} من {total} طفل
      </p>
    </nav>
  )
}

interface Props {
  number: number
  hasNext: boolean
  previous: () => void
  next: () => void
}

export default function ChildPagination({ number, hasNext, previous, next }: Props) {
  if (number === 1 && !hasNext) return null
  const change = (go: () => void) => {
    const container = document.querySelector('button[aria-expanded="true"]') || document.querySelector('main')
    go()
    container?.scrollIntoView({ block: 'start' })
  }
  const button = 'bg-white border border-gray-300 rounded-lg px-4 py-2 text-blue-700 disabled:text-gray-400 disabled:cursor-not-allowed'
  return (
    <nav aria-label="صفحات الأطفال" dir="rtl" className="flex justify-center items-center gap-4 mt-5">
      <button className={button} onClick={() => change(previous)} disabled={number === 1}>السابق</button>
      <span className="text-sm text-gray-700" aria-live="polite">صفحة {number}</span>
      <button className={button} onClick={() => change(next)} disabled={!hasNext}>التالي</button>
    </nav>
  )
}

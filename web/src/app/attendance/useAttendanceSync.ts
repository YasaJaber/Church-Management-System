import { useEffect, useRef, useState } from 'react'
import { attendanceAPI } from '@/services/api'

export type Status = 'present' | 'absent'
export interface Change {
  childId: string
  status: Status
  notes?: string
}

export interface SavedAttendance extends Change {
  attendanceId: string
}

interface Scope {
  classId: string
  date: string
}

interface Pending extends Change, Scope {
  revision: string
  due: number
  error?: string
}

type Confirm = (scope: Scope, records: SavedAttendance[]) => void

// Persist each child separately so editing one row cannot replace another tab's work.
function createQueue(userId: string, confirm: Confirm, publish: (rows: Pending[]) => void,
  setSending: (ids: string[]) => void, storageError: () => void) {
  const prefix = 'attendance:pending:v1:' + userId + ':'
  const keyFor = (row: Scope & { childId: string }) =>
    prefix + row.classId + ':' + row.date + ':' + row.childId
  const rows = new Map<string, Pending>()
  const memoryOnly = new Set<string>()
  const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(prefix)
  if (channel) channel.onmessage = event => {
    const { classId, date, records } = event.data
    confirm({ classId, date }, records)
  }
  let stopped = false
  let busy = false
  let timer: ReturnType<typeof setTimeout>
  let retryAt = 0
  let retryDelay = 2000

  function read(key: string) {
    try {
      const row = JSON.parse(localStorage.getItem(key) || 'null')
      if (row && keyFor(row) === key && row.classId && row.date && row.childId &&
          (row.status === 'present' || row.status === 'absent') && typeof row.revision === 'string') {
        return row as Pending
      }
    } catch { storageError() }
  }

  function persist(key: string, row: Pending) {
    rows.set(key, row)
    try {
      localStorage.setItem(key, JSON.stringify(row))
      memoryOnly.delete(key)
    } catch {
      memoryOnly.add(key)
      storageError()
    }
  }

  function refresh() {
    publish(Array.from(rows.values()))
    clearTimeout(timer)
    if (busy || stopped || !navigator.onLine) return
    const due = Array.from(rows.values()).reduce((min, row) =>
      row.error ? min : Math.min(min, row.due), Infinity)
    if (Number.isFinite(due)) timer = setTimeout(send, Math.max(0, Math.max(due, retryAt) - Date.now()))
  }

  async function sendNext() {
    if (stopped || !navigator.onLine) return
    const now = Date.now()
    const ready = Array.from(rows.values()).filter(row => !row.error && row.due <= now)
    const first = ready[0]
    if (!first) return
    const batch = ready.filter(row => {
      if (row.classId !== first.classId || row.date !== first.date) return false
      const key = keyFor(row)
      if (memoryOnly.has(key)) return true
      const stored = read(key)
      if (stored?.revision === row.revision) return true
      if (stored) rows.set(key, stored)
      else rows.delete(key)
      return false
    })
    if (!batch.length) return
    setSending(batch.map(row => row.revision))
    const result = await attendanceAPI.batchSave(
      batch.map(({ childId, status, notes }) => ({ childId, status, notes })),
      first.date, first.classId, userId
    )
    if (stopped) return
    if (!result.success && (!result.status || result.status >= 500 || [408, 429].includes(result.status))) {
      retryAt = Date.now() + (result.status === 429 ? 60000 : retryDelay)
      retryDelay = Math.min(60000, retryDelay * 2)
      return
    }

    retryDelay = 2000
    retryAt = 0
    const saved: SavedAttendance[] = result.data?.successful || []
    const records = new Map(saved.map(row => [row.childId, row]))
    const confirmed: SavedAttendance[] = []
    for (const row of batch) {
      const key = keyFor(row)
      // A later click or keystroke always wins, even if the previous request just completed.
      if (rows.get(key)?.revision !== row.revision) continue
      if (!memoryOnly.has(key) && read(key)?.revision !== row.revision) continue
      const record = records.get(row.childId)
      if (record?.status === row.status && record.attendanceId) {
        confirmed.push({ ...record, notes: record.notes ?? row.notes })
        rows.delete(key)
        memoryOnly.delete(key)
        try { localStorage.removeItem(key) } catch { storageError() }
      } else {
        const problem = result.data?.errors?.find((item: Change) => item.childId === row.childId)
        rows.set(key, { ...row, error: problem?.error || result.error || 'تعذر تأكيد الحفظ' })
      }
    }
    if (confirmed.length) {
      confirm(first, confirmed)
      channel?.postMessage({ classId: first.classId, date: first.date, records: confirmed })
    }
  }

  async function send() {
    if (busy || stopped) return
    busy = true
    try {
      if (navigator.locks) await navigator.locks.request(prefix, sendNext)
      else await sendNext()
    } catch {
      retryAt = Date.now() + retryDelay
      retryDelay = Math.min(60000, retryDelay * 2)
    } finally {
      busy = false
      if (!stopped) {
        setSending([])
        refresh()
      }
    }
  }

  function handleStorage(event: StorageEvent) {
    const key = event.key
    if (!key?.startsWith(prefix) || memoryOnly.has(key)) return
    const current = read(key)
    if (current) rows.set(key, current)
    else rows.delete(key)
    refresh()
  }

  function retry() {
    retryAt = 0
    for (const [key, row] of Array.from(rows)) {
      if (row.error) rows.set(key, { ...row, error: undefined, due: 0 })
    }
    refresh()
  }

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(prefix)) continue
      const row = read(key)
      if (row) rows.set(key, { ...row, due: 0 })
    }
  } catch { storageError() }
  window.addEventListener('online', retry)
  window.addEventListener('storage', handleStorage)
  refresh()

  return {
    enqueue(scope: Scope, changes: Change[], delay: number) {
      for (const change of changes) {
        const key = keyFor({ ...scope, childId: change.childId })
        const previous = rows.get(key)
        persist(key, {
          ...scope, ...change, notes: change.notes ?? previous?.notes,
          revision: Date.now() + '-' + Math.random(), due: Date.now() + delay,
        })
      }
      refresh()
    },
    retry,
    discard(row: Pending) {
      const key = keyFor(row)
      const previous = rows.get(key)
      if (!previous?.error || previous.revision !== row.revision) return
      try {
        if (read(key)?.revision === row.revision) localStorage.removeItem(key)
      } catch { storageError() }
      rows.delete(key)
      memoryOnly.delete(key)
      refresh()
    },
    stop() {
      stopped = true
      channel?.close()
      clearTimeout(timer)
      window.removeEventListener('online', retry)
      window.removeEventListener('storage', handleStorage)
    },
  }
}

export function useAttendanceSync(userId: string | undefined, scope: Scope, confirm: Confirm) {
  const queue = useRef<ReturnType<typeof createQueue>>()
  const onConfirm = useRef(confirm)
  onConfirm.current = confirm
  const [pending, setPending] = useState<Pending[]>([])
  const [sending, setSending] = useState<string[]>([])
  const [online, setOnline] = useState(true)
  const [storageFailed, setStorageFailed] = useState(false)

  useEffect(() => {
    if (!userId) return
    function updateOnline() { setOnline(navigator.onLine) }
    updateOnline()
    window.addEventListener('online', updateOnline)
    window.addEventListener('offline', updateOnline)
    queue.current = createQueue(userId, (target, saved) => onConfirm.current(target, saved),
      setPending, setSending, () => setStorageFailed(true))
    return () => {
      queue.current?.stop()
      queue.current = undefined
      window.removeEventListener('online', updateOnline)
      window.removeEventListener('offline', updateOnline)
    }
  }, [userId])

  const current = new Map(pending.filter(row => row.classId === scope.classId && row.date === scope.date)
    .map(row => [row.childId, row]))
  return {
    current, pending, online, storageFailed, sending: new Set(sending),
    enqueue: (changes: Change[], delay = 0) => queue.current?.enqueue(scope, changes, delay),
    retry: () => queue.current?.retry(),
    discard: (row: Pending) => queue.current?.discard(row),
  }
}

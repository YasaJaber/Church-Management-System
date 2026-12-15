import { useEffect, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { api } from '@/services/api'
import { useAuth } from '@/context/AuthContextSimple'

export interface ChildCard {
  _id: string
  name: string
  classId: string
  phone?: string
  birthDate?: string | null
  notes?: string
  image?: string | null
}

interface ChildPage {
  data: ChildCard[]
  page: number
  total: number
}

interface Group {
  _id: string
  name: string
  description?: string
  count: number
}

const PAGE_SIZE = 30
const options = { shouldRetryOnError: false, dedupingInterval: 1000 }

export function useChildPages(search: string, classId = '', enabled = true, showPage = true) {
  const { user, isAuthenticated } = useAuth()
  const { mutate } = useSWRConfig()
  const [q, setQuery] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250)
    return () => clearTimeout(timer)
  }, [search])

  const scope = JSON.stringify([user?._id, user?.role, user?.assignedClass?._id])
  const active = enabled && isAuthenticated && !!user
  const filter = JSON.stringify([scope, q, classId])
  const [position, setPosition] = useState({ filter, number: 1 })
  const requested = position.filter === filter ? position.number : 1
  const directory = useSWR<Group[]>(active ? ['child-groups', scope, q] : null,
    async () => (await api.get('/children/directory', { params: { q } })).data.data, options)
  const page = useSWR<ChildPage>(active && showPage ? ['child-page', scope, q, classId, requested] : null,
    async () => (await api.get('/children/page', { params: { classId, page: requested, limit: PAGE_SIZE, q } })).data, options)

  const groups = directory.data || []
  const names = new Map(groups.map(group => [group._id, group.name]))
  const children = (page.data?.data || []).map(child => ({
    ...child,
    className: names.get(child.classId) || 'غير محدد',
    thumbnail: child.image?.replace('/upload/', '/upload/c_fill,w_80,h_80,f_auto,q_auto/'),
    optimizedImage: child.image?.replace('/upload/', '/upload/f_auto,q_auto/'),
  }))
  // The server returns the last page when the requested one no longer exists, e.g. after a deletion.
  const number = page.data?.page ?? requested
  const total = page.data?.total ?? 0
  const from = (number - 1) * PAGE_SIZE + 1

  async function refresh(updated?: ChildCard) {
    const old = children.find(child => child._id === updated?._id)
    if (updated && old && old.name === updated.name && old.classId === updated.classId) {
      await mutate<ChildPage>(
        key => Array.isArray(key) && key[0] === 'child-page' && key[1] === scope,
        current => current && ({
          ...current, data: current.data.map(c => c._id === updated._id ? updated : c),
        }),
        { revalidate: false }
      )
      return
    }
    await mutate(key => Array.isArray(key) && key[1] === scope &&
      ['child-page', 'child-groups'].includes(key[0]), undefined, { revalidate: true })
  }

  return {
    children, groups, q, refresh,
    loading: directory.isLoading || page.isLoading || search.trim() !== q,
    error: directory.error || page.error,
    pagination: {
      number, total, from, to: from + children.length - 1, pages: Math.ceil(total / PAGE_SIZE),
      go: (target: number) => setPosition({ filter, number: target }),
    },
  }
}

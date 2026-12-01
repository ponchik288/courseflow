import { useQuery } from '@tanstack/react-query'
import { api, type User } from './api'

/** Поточний користувач; null означає, що сесії немає. */
export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => (await api<{ user: User | null }>('/auth/me')).user,
  })
}

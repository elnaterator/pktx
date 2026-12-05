import { useQuery } from '@tanstack/react-query'
import { getMe } from '../../services/api'

export const meKey = ['me'] as const

export function useMe() {
  return useQuery({
    queryKey: meKey,
    queryFn: getMe,
  })
}

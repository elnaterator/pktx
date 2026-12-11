import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getMe, resetSetup, type Me } from '../../services/api'

export const meKey = ['me'] as const

interface UseMeOptions {
  /** Poll interval in ms, or a function of the current data (false stops polling). */
  refetchInterval?: number | false | ((data: Me | undefined) => number | false)
}

export function useMe({ refetchInterval }: UseMeOptions = {}) {
  return useQuery({
    queryKey: meKey,
    queryFn: getMe,
    refetchInterval:
      typeof refetchInterval === 'function'
        ? (query) => refetchInterval(query.state.data)
        : refetchInterval,
  })
}

/** Restart the setup steps on the server (clears the connect stamp, restarts the clock). */
export function useResetSetup() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: resetSetup,
    onSuccess: (me) => qc.setQueryData(meKey, me),
  })
}

import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { reportError } from './monitoring'

export const queryClient = new QueryClient({
  // Server/network failures go to Sentry; 4xx answers are filtered in reportError.
  queryCache: new QueryCache({ onError: reportError }),
  mutationCache: new MutationCache({ onError: reportError }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: true,
      retry: 1,
    },
    mutations: {
      retry: 0,
    },
  },
})

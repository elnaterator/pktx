import { useQuery } from '@tanstack/react-query'
import { fetchDataExport } from '../../services/api'
import { summarizeExport } from '../../utils/dataExport'

/**
 * The caller's full export plus its counts. Fetched each time the caller mounts
 * and then left alone, so the counts shown always describe the file saved.
 */
export function useDataExport() {
  return useQuery({
    queryKey: ['data-export'],
    queryFn: async () => {
      const file = await fetchDataExport()
      return { file, summary: summarizeExport(await file.blob.text()) }
    },
    staleTime: Infinity,
    gcTime: 0,
  })
}

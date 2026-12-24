import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { importData, previewImport } from '../../services/api'
import type { ImportMode } from '../../types'

/** A picked file. `key` is new for every pick, so an old preview never shows. */
export interface ImportFile {
  key: number
  json: string
}

export function useImportPreview(file: ImportFile | null) {
  return useQuery({
    queryKey: ['import-preview', file?.key],
    queryFn: () => previewImport(file?.json ?? ''),
    enabled: file !== null,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  })
}

interface ImportRequest {
  json: string
  mode: ImportMode
  /** The caller leaves this page on success, so what it shows need not reload. */
  leaving: boolean
}

/** Imports the file, then marks everything stale: any list may have changed. */
export function useImportData() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ json, mode }: ImportRequest) => importData(json, mode),
    onSuccess: (_result, { leaving }) => {
      void qc.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== 'import-preview',
        refetchType: leaving ? 'none' : 'active',
      })
    },
  })
}

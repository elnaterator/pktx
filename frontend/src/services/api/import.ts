/**
 * Restore a file made by the full data export. The file is sent as it is; the
 * server checks it and does the matching.
 */

import type { ImportMode, ImportPreview, ImportResult } from '../../types'
import { API_BASE, fetchWithErrorHandling, handleResponse } from './client'

async function postFile<T>(path: string, json: string): Promise<T> {
  const response = await fetchWithErrorHandling(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: json,
  })
  return handleResponse<T>(response)
}

/** What importing the file would do. Saves nothing. */
export function previewImport(json: string): Promise<ImportPreview> {
  return postFile('/import/preview', json)
}

/** Import the file. All or nothing: a rejected file changes nothing. */
export function importData(json: string, mode: ImportMode): Promise<ImportResult> {
  return postFile(`/import?${new URLSearchParams({ mode })}`, json)
}

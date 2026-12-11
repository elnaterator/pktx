/**
 * The signed-in caller. `mcp_connected_at` flips after the first MCP tool call.
 */

import { API_BASE, fetchWithErrorHandling, handleResponse } from './client'

/** One assistant app that has made a successful MCP tool call. */
export interface McpConnection {
  name: string
  connected_at: string
  last_used_at: string
}

export interface Me {
  id: string
  mcp_connected_at: string | null
  /** Last setup restart. Only resumes and items created since then count; null = all count. */
  setup_started_at: string | null
  /** Oldest first. Empty until the first successful tool call. */
  connections: McpConnection[]
}

export async function getMe(): Promise<Me> {
  const response = await fetchWithErrorHandling(`${API_BASE}/me`)
  return handleResponse<Me>(response)
}

/** Restart the setup checklist. Clears the connect stamp; deletes no data. */
export async function resetSetup(): Promise<Me> {
  const response = await fetchWithErrorHandling(`${API_BASE}/me/setup/reset`, { method: 'POST' })
  return handleResponse<Me>(response)
}

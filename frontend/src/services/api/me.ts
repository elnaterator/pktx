/**
 * The signed-in caller. `mcp_connected_at` flips after the first MCP tool call.
 */

import { API_BASE, fetchWithErrorHandling, handleResponse } from './client'

export interface Me {
  id: string
  mcp_connected_at: string | null
}

export async function getMe(): Promise<Me> {
  const response = await fetchWithErrorHandling(`${API_BASE}/me`)
  return handleResponse<Me>(response)
}

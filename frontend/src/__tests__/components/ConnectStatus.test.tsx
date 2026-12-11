import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import ConnectStatus from '../../pages/connect/ConnectStatus'
import * as api from '../../services/api'
import { renderWithQuery } from '../test-utils'

vi.mock('../../services/api')

function renderStatus() {
  return renderWithQuery(
    <MemoryRouter>
      <ConnectStatus />
    </MemoryRouter>,
  )
}

describe('ConnectStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('explains that the first answer marks the connection', async () => {
    vi.mocked(api.getMe).mockResolvedValue({ id: 'user_ada', mcp_connected_at: null, setup_started_at: null, connections: [] })
    renderStatus()
    expect(await screen.findByRole('status')).toHaveTextContent(/not connected yet/i)
    expect(screen.getByText(/shows up here after its first answer/i)).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /continue setup/i })).not.toBeInTheDocument()
  })

  it('links back to setup once connected', async () => {
    vi.mocked(api.getMe).mockResolvedValue({
      id: 'user_ada',
      mcp_connected_at: '2026-12-04T00:00:00',
      setup_started_at: null,
      connections: [],
    })
    renderStatus()
    expect(await screen.findByRole('status')).toHaveTextContent(/connected since/i)
    expect(screen.getByRole('link', { name: /continue setup/i })).toHaveAttribute('href', '/')
  })

  it('drops the setup link after setup is hidden', async () => {
    localStorage.setItem('pktx.firstRun.dismissed', 'true')
    vi.mocked(api.getMe).mockResolvedValue({
      id: 'user_ada',
      mcp_connected_at: '2026-12-04T00:00:00',
      setup_started_at: null,
      connections: [],
    })
    renderStatus()
    expect(await screen.findByRole('status')).toHaveTextContent(/connected since/i)
    expect(screen.queryByRole('link', { name: /continue setup/i })).not.toBeInTheDocument()
  })

  it('lists each connected assistant with its dates', async () => {
    vi.mocked(api.getMe).mockResolvedValue({
      id: 'user_ada',
      mcp_connected_at: '2026-12-04T10:00:00',
      setup_started_at: null,
      connections: [
        { name: 'Claude', connected_at: '2026-12-04T10:00:00', last_used_at: '2026-12-08T10:00:00' },
        { name: 'Cursor', connected_at: '2026-12-06T10:00:00', last_used_at: '2026-12-06T10:00:00' },
      ],
    })
    renderStatus()
    expect(screen.getByRole('complementary', { name: 'Your assistants' })).toBeInTheDocument()
    const items = await screen.findAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Claude')
    expect(items[0]).toHaveTextContent(/Connected Dec 4, 2026/)
    expect(items[0]).toHaveTextContent(/Last used Dec 8, 2026/)
    expect(items[1]).toHaveTextContent('Cursor')
  })
})

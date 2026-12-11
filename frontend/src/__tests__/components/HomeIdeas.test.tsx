import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import HomeView from '../../pages/home/index'
import * as api from '../../services/api'
import { renderWithQuery } from '../test-utils'

vi.mock('../../services/api')
vi.mock('@clerk/clerk-react', () => ({
  useUser: () => ({ user: null }),
  APIKeys: () => null,
}))

function renderHome() {
  return renderWithQuery(
    <MemoryRouter>
      <HomeView />
    </MemoryRouter>,
  )
}

const originalMatchMedia = window.matchMedia

describe('HomeView — idea carousel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    vi.mocked(api.getMe).mockResolvedValue({ id: 'user_test', mcp_connected_at: null, setup_started_at: null, connections: [] })
    vi.mocked(api.listResumes).mockResolvedValue([])
    vi.mocked(api.listApplications).mockResolvedValue([])
    vi.mocked(api.listNotes).mockResolvedValue([])
    vi.mocked(api.listAccomplishments).mockResolvedValue([])
    vi.mocked(api.listContacts).mockResolvedValue([])
    vi.mocked(api.listAllTags).mockResolvedValue([])
  })

  afterEach(() => {
    vi.useRealTimers()
    window.matchMedia = originalMatchMedia
  })

  it('exposes one slide at a time, with previous, next, and dot controls', () => {
    renderHome()
    const ideas = screen.getByRole('region', { name: 'Ideas' })
    expect(ideas).toHaveAttribute('aria-roledescription', 'carousel')
    expect(within(ideas).getAllByRole('group')).toHaveLength(1)
    expect(screen.getByRole('group', { name: '1 of 6' })).toBeInTheDocument()
    expect(screen.getByText('Chat with your own career data')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous idea' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next idea' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show idea 1: Chat with your own career data' })).toHaveAttribute(
      'aria-current',
      'true',
    )
  })

  it('moves between ideas with the arrow buttons and wraps around', async () => {
    const user = userEvent.setup()
    renderHome()
    await user.click(screen.getByRole('button', { name: 'Next idea' }))
    expect(screen.getByRole('group', { name: '2 of 6' })).toBeInTheDocument()
    expect(screen.getByText('Pull full context for one application')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '1 of 6' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Previous idea' }))
    expect(screen.getByRole('group', { name: '1 of 6' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Previous idea' }))
    expect(screen.getByRole('group', { name: '6 of 6' })).toBeInTheDocument()
    expect(screen.getByText('Tag once, find everywhere')).toBeInTheDocument()
  })

  it('jumps to the idea chosen from the dots', async () => {
    const user = userEvent.setup()
    renderHome()
    await user.click(screen.getByRole('button', { name: 'Show idea 4: Bank wins before you need them' }))
    expect(screen.getByRole('group', { name: '4 of 6' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show idea 4: Bank wins before you need them' })).toHaveAttribute(
      'aria-current',
      'true',
    )
  })

  it('moves with the arrow keys when the carousel is focused', async () => {
    const user = userEvent.setup()
    renderHome()
    screen.getByRole('region', { name: 'Ideas' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('group', { name: '2 of 6' })).toBeInTheDocument()
    await user.keyboard('{ArrowLeft}')
    expect(screen.getByRole('group', { name: '1 of 6' })).toBeInTheDocument()
  })

  it('catches up to a swipe once horizontal scrolling settles', () => {
    vi.useFakeTimers()
    const { unmount } = renderHome()
    const region = screen.getByRole('region', { name: 'Ideas' })
    Object.defineProperty(region, 'clientWidth', { configurable: true, value: 320 })
    Object.defineProperty(region, 'scrollLeft', { configurable: true, value: 320, writable: true })
    fireEvent.scroll(region)
    act(() => {
      vi.advanceTimersByTime(80)
    })
    expect(screen.getByRole('group', { name: '2 of 6' })).toBeInTheDocument()

    Object.defineProperty(region, 'scrollLeft', { configurable: true, value: 640, writable: true })
    fireEvent(region, new Event('scrollend'))
    expect(screen.getByRole('group', { name: '3 of 6' })).toBeInTheDocument()
    unmount()
  })

  it('advances on its own, and stops when reduced motion is requested', () => {
    vi.useFakeTimers()
    const { unmount } = renderHome()
    act(() => {
      vi.advanceTimersByTime(7000)
    })
    expect(screen.getByRole('group', { name: '2 of 6' })).toBeInTheDocument()
    unmount()

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }))
    renderHome()
    act(() => {
      vi.advanceTimersByTime(7000)
    })
    expect(screen.getByRole('group', { name: '1 of 6' })).toBeInTheDocument()
  })
})

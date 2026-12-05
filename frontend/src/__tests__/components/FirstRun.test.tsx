import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import HomeView from '../../pages/home/index'
import * as api from '../../services/api'
import { renderWithQuery } from '../test-utils'
import type { AccomplishmentSummary, ResumeVersionSummary } from '../../types'

vi.mock('../../services/api')
vi.mock('@clerk/clerk-react', () => ({
  useUser: () => ({ user: { firstName: 'Ada' } }),
}))

const resume = {
  id: 4,
  label: 'Base',
  is_default: true,
  app_count: 0,
  tags: [],
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
} as ResumeVersionSummary

const accomplishment = {
  id: 9,
  title: 'Shipped onboarding',
  accomplishment_date: null,
  tags: [],
  created_at: '2026-01-02T00:00:00Z',
  updated_at: '2026-01-02T00:00:00Z',
} as AccomplishmentSummary

function renderHome() {
  return renderWithQuery(
    <MemoryRouter>
      <HomeView />
    </MemoryRouter>,
  )
}

function mockLists() {
  vi.mocked(api.listResumes).mockResolvedValue([])
  vi.mocked(api.listApplications).mockResolvedValue([])
  vi.mocked(api.listNotes).mockResolvedValue([])
  vi.mocked(api.listAccomplishments).mockResolvedValue([])
  vi.mocked(api.listContacts).mockResolvedValue([])
  vi.mocked(api.listAllTags).mockResolvedValue([])
  vi.mocked(api.getMe).mockResolvedValue({ id: 'user_ada', mcp_connected_at: null })
  vi.mocked(api.createResume).mockResolvedValue({
    ...resume,
    data: {},
    links: {},
  })
}

describe('Home checklist', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    mockLists()
  })

  it('points at Connect AI and keeps later steps closed', async () => {
    renderHome()
    expect(await screen.findByRole('button', { name: 'Setup 0 of 3' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(screen.getByRole('link', { name: 'Open Connect' })).toHaveAttribute('href', '/connect')
    expect(screen.getByText(/connect ai is in the header/i)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Waiting for the first tool call')
    expect(screen.queryByRole('radio', { name: 'Claude' })).not.toBeInTheDocument()
    expect(
      screen.queryByText(/interview me about my current role and log 3 accomplishments/i),
    ).not.toBeInTheDocument()
  })

  it('opens the prompt step on its own row', async () => {
    const user = userEvent.setup()
    renderHome()
    await user.click(await screen.findByRole('button', { name: /try a few prompts/i }))
    expect(screen.getByText(/interview me about my current role and log 3 accomplishments/i)).toBeInTheDocument()
    expect(screen.getByText(/log what i shipped this week/i)).toBeInTheDocument()
    expect(screen.getByText(/here's a job posting, track it as an application/i)).toBeInTheDocument()
  })

  it('flips to connected and links the first resume and accomplishment', async () => {
    vi.mocked(api.getMe).mockResolvedValue({
      id: 'user_ada',
      mcp_connected_at: '2026-12-04T00:00:00',
    })
    vi.mocked(api.listResumes).mockResolvedValue([resume])
    vi.mocked(api.listAccomplishments).mockResolvedValue([accomplishment])
    renderHome()

    expect(await screen.findByText('Connected')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open resume' })).toHaveAttribute('href', '/resumes/4')
    expect(screen.getByRole('link', { name: 'Shipped onboarding' })).toHaveAttribute(
      'href',
      '/accomplishments/9',
    )
    await userEvent.setup().click(screen.getByRole('button', { name: /add a resume/i }))
    expect(screen.getByRole('button', { name: /download pdf/i })).toBeInTheDocument()
  })

  it('keeps the checklist collapsed, and reopening shows the same checks', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getMe).mockResolvedValue({
      id: 'user_ada',
      mcp_connected_at: '2026-12-04T00:00:00',
    })
    const { unmount } = renderHome()
    await user.click(await screen.findByRole('button', { name: 'Setup 1 of 3' }))
    expect(screen.queryByRole('link', { name: 'Open Connect' })).not.toBeInTheDocument()
    unmount()

    renderHome()
    const chip = await screen.findByRole('button', { name: 'Setup 1 of 3' })
    expect(chip).toHaveAttribute('aria-expanded', 'false')
    await user.click(chip)
    expect(screen.getByRole('status')).toHaveTextContent('Connected')
  })

  it('start empty dismisses and creates nothing', async () => {
    const user = userEvent.setup()
    renderHome()
    await user.click(await screen.findByRole('button', { name: 'No assistant? Start empty' }))
    expect(screen.queryByRole('link', { name: 'Open Connect' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show setup' })).toHaveAttribute('aria-expanded', 'false')
    expect(api.createResume).not.toHaveBeenCalled()
    expect(api.createAccomplishment).not.toHaveBeenCalled()
  })

  it('creates a resume from pasted JSON', async () => {
    const user = userEvent.setup()
    renderHome()
    await user.click(await screen.findByRole('button', { name: /add a resume/i }))
    await user.click(screen.getByRole('button', { name: 'Upload or paste a JSON Resume' }))
    fireEvent.change(screen.getByLabelText('Or paste JSON'), {
      target: { value: '{"basics":{"name":"Ada Lovelace"}}' },
    })
    await user.click(screen.getByRole('button', { name: 'Create resume' }))
    expect(api.createResume).toHaveBeenCalledWith('Ada Lovelace', {
      basics: { name: 'Ada Lovelace' },
    })
  })

  it('rejects JSON that is not an object', async () => {
    const user = userEvent.setup()
    renderHome()
    await user.click(await screen.findByRole('button', { name: /add a resume/i }))
    await user.click(screen.getByRole('button', { name: 'Upload or paste a JSON Resume' }))
    fireEvent.change(screen.getByLabelText('Or paste JSON'), {
      target: { value: '[1, 2]' },
    })
    await user.click(screen.getByRole('button', { name: 'Create resume' }))
    expect(await screen.findByText('A JSON Resume is a JSON object.')).toBeInTheDocument()
    expect(api.createResume).not.toHaveBeenCalled()
  })
})

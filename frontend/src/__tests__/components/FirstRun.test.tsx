import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import HomeView from '../../pages/home/index'
import * as api from '../../services/api'
import { renderWithQuery } from '../test-utils'
import type {
  AccomplishmentSummary,
  ApplicationSummary,
  ResumeVersionSummary,
} from '../../types'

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
  vi.mocked(api.getMe).mockResolvedValue({ id: 'user_ada', mcp_connected_at: null, setup_started_at: null, connections: [] })
  vi.mocked(api.createResume).mockResolvedValue({
    ...resume,
    data: {},
    links: {},
  })
}

const connectedMe = {
  id: 'user_ada',
  mcp_connected_at: '2026-12-04T00:00:00',
  setup_started_at: null,
  connections: [],
}

const application = {
  id: 12,
  company: 'Acme',
  position: 'Staff Engineer',
  status: 'applied',
  url: null,
  tags: [],
  created_at: '2026-01-03T00:00:00Z',
  updated_at: '2026-01-03T00:00:00Z',
} as ApplicationSummary

describe('Home checklist', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    mockLists()
  })

  it('shows status and points at Connect AI without repeating its steps', async () => {
    renderHome()
    expect(await screen.findByRole('heading', { name: 'Get set up' })).toBeInTheDocument()
    expect(screen.getByText('0 of 5 done')).toBeInTheDocument()
    // The same button as the header, with a one-line instruction.
    expect(screen.getByRole('link', { name: 'Connect AI' })).toHaveAttribute('href', '/connect')
    expect(screen.getByText(/in the header to add pktx to your assistant\./i)).toBeInTheDocument()
    expect(screen.queryByText(/of choice/i)).not.toBeInTheDocument()
    // A real tool call proves the connection and checks the step.
    expect(screen.getByRole('button', { name: 'Copy prompt: Check it works' })).toBeInTheDocument()
    expect(screen.getByText('List my resumes in pktx')).toBeInTheDocument()
    expect(screen.queryByText(/not connected/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Claude' })).not.toBeInTheDocument()
    expect(screen.queryByText(/mcp url/i)).not.toBeInTheDocument()
  })

  it('puts the assistant prompt first, then JSON import, connected or not', async () => {
    const user = userEvent.setup()
    renderHome()
    await user.click(await screen.findByRole('button', { name: /^add your resume/i }))
    const titles = screen.getAllByText(/^(With your assistant|Import a JSON Resume)$/)
    expect(titles.map((t) => t.textContent)).toEqual(['With your assistant', 'Import a JSON Resume'])
    expect(screen.getByRole('button', { name: 'Copy prompt: Add my resume' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Import JSON Resume' })).not.toBeInTheDocument()
    expect(screen.queryByText(/connect an assistant first/i)).not.toBeInTheDocument()
  })

  it('links to jsonresume.org for people new to JSON Resume', async () => {
    vi.mocked(api.getMe).mockResolvedValue(connectedMe)
    renderHome()
    const link = await screen.findByRole('link', { name: 'JSON Resume' })
    expect(link).toHaveAttribute('href', 'https://jsonresume.org')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('JSON import points to Resumes with short steps and a sample file', async () => {
    const user = userEvent.setup()
    renderHome()
    await user.click(await screen.findByRole('button', { name: /^add your resume/i }))
    expect(screen.getByRole('link', { name: 'Resumes' })).toHaveAttribute('href', '/resumes')
    expect(screen.getByText(/click import json resume, then upload or paste your file/i)).toBeInTheDocument()
    expect(screen.getByText('Come back to Home.')).toBeInTheDocument()
    const sample = screen.getByRole('link', { name: 'sample resume' })
    expect(sample).toHaveAttribute('href', '/sample-resume.json')
    expect(sample).toHaveAttribute('download')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps a step open with its result when it finishes, then moves on', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getMe).mockResolvedValue(connectedMe)
    const { queryClient } = renderHome()
    await screen.findByText(/Save it to pktx as my main resume/)

    vi.mocked(api.listResumes).mockResolvedValue([resume])
    await act(() => queryClient.invalidateQueries())
    expect(await screen.findByRole('status')).toHaveTextContent('Resume added: Base')
    // PDF and editing live on the resume page; home only points there.
    expect(screen.getByRole('link', { name: 'its resume page' })).toHaveAttribute('href', '/resumes/4')
    expect(screen.queryByRole('button', { name: /download pdf/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Next step' }))
    expect(screen.getByText(/save this win to pktx as an accomplishment/i)).toBeInTheDocument()
  })

  it('log a win: a direct prompt with a describe line, or add one yourself', async () => {
    vi.mocked(api.getMe).mockResolvedValue(connectedMe)
    vi.mocked(api.listResumes).mockResolvedValue([resume])
    renderHome()
    expect(await screen.findByRole('button', { name: 'Copy prompt: Log a win' })).toBeInTheDocument()
    expect(screen.getByText(/save this win to pktx/i)).toHaveTextContent(
      '[describe something you got done recently]',
    )
    expect(screen.queryByRole('button', { name: 'Copy prompt: Interview me' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'add one yourself' })).toHaveAttribute(
      'href',
      '/accomplishments',
    )
    expect(screen.getByText('2 of 5 done')).toBeInTheDocument()
  })

  it('track a job: prompt with a paste line, add it yourself, or skip ahead unchecked', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getMe).mockResolvedValue(connectedMe)
    vi.mocked(api.listResumes).mockResolvedValue([resume])
    vi.mocked(api.listAccomplishments).mockResolvedValue([accomplishment])
    renderHome()
    expect(await screen.findByText(/track this job in pktx/i)).toHaveTextContent(
      '[paste the job link or posting]',
    )
    expect(screen.getByRole('link', { name: 'add one yourself' })).toHaveAttribute(
      'href',
      '/applications',
    )
    // Not looking: jump ahead; the step stays unchecked.
    expect(screen.getByText(/not looking\?/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Skip to step 5' }))
    expect(screen.getByText(/draft my LinkedIn About section/i)).toBeInTheDocument()
    expect(screen.getByText('3 of 5 done')).toBeInTheDocument()
  })

  it('with a job, step 5 checks when the assistant links wins to it', async () => {
    vi.mocked(api.getMe).mockResolvedValue(connectedMe)
    vi.mocked(api.listResumes).mockResolvedValue([resume])
    vi.mocked(api.listAccomplishments).mockResolvedValue([accomplishment])
    vi.mocked(api.listApplications).mockResolvedValue([application])
    const { queryClient } = renderHome()
    expect(await screen.findByText(/prep me for the job I just tracked/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy prompt: Draft a cover letter' })).toBeInTheDocument()
    expect(screen.getByText(/save it as a pktx note linked to the application/i)).toBeInTheDocument()
    expect(screen.getByText(/connect your email to your assistant/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy prompt: Pull in the people' })).toBeInTheDocument()
    expect(screen.queryByText('After step 4')).not.toBeInTheDocument()
    expect(screen.getByText('4 of 5 done')).toBeInTheDocument()

    vi.mocked(api.listApplications).mockResolvedValue([{ ...application, link_count: 2 }])
    await act(() => queryClient.invalidateQueries())
    expect(await screen.findByRole('heading', { name: 'You’re set up' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Your assistant linked 2 items to Staff Engineer at Acme')
  })

  it('without a job, "I tried it" checks step 5 and step 4 stays open', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getMe).mockResolvedValue(connectedMe)
    vi.mocked(api.listResumes).mockResolvedValue([resume])
    vi.mocked(api.listAccomplishments).mockResolvedValue([accomplishment])
    renderHome()
    await user.click(await screen.findByRole('button', { name: 'Skip to step 5' }))
    await user.click(screen.getByRole('button', { name: 'I tried it' }))
    expect(screen.getByText('4 of 5 done')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Get set up' })).toBeInTheDocument()
  })

  it('step 5 shows every prompt before step 4, ready ones first, job ones tagged', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getMe).mockResolvedValue(connectedMe)
    renderHome()
    await user.click(await screen.findByRole('button', { name: /^put it to work/i }))
    const titles = screen
      .getAllByRole('button', { name: /^Copy prompt: / })
      .map((b) => b.getAttribute('aria-label'))
    expect(titles).toEqual([
      'Copy prompt: Write my About section',
      'Copy prompt: Match me to a job',
      'Copy prompt: Prep me for this job',
      'Copy prompt: Draft a cover letter',
      'Copy prompt: Pull in the people',
    ])
    expect(screen.getAllByText('After step 4')).toHaveLength(3)
    expect(screen.getByText(/connect your email to your assistant/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'I tried it' })).toBeInTheDocument()
  })

  it('when done, offers more prompts and a second assistant, and Done minimizes', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getMe).mockResolvedValue(connectedMe)
    vi.mocked(api.listResumes).mockResolvedValue([resume])
    vi.mocked(api.listAccomplishments).mockResolvedValue([accomplishment])
    vi.mocked(api.listApplications).mockResolvedValue([{ ...application, link_count: 1 }])
    localStorage.setItem('pktx.firstRun.started', 'true')
    renderHome()
    expect(await screen.findByRole('heading', { name: 'You’re set up' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy prompt: Log this week' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy prompt: Interview me' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'connect another one' })).toHaveAttribute('href', '/connect')
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.getByRole('button', { name: 'Show setup guide, 5 of 5 done' })).toBeInTheDocument()
  })

  it('the circle checks or unchecks a step by hand, and survives a reload', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getMe).mockResolvedValue(connectedMe)
    const { unmount } = renderHome()
    // Uncheck a step the data says is done.
    const connect = await screen.findByRole('button', { name: 'Mark “Connect an assistant” not done' })
    expect(connect).toHaveAttribute('aria-pressed', 'true')
    await user.click(connect)
    expect(screen.getByText('0 of 5 done')).toBeInTheDocument()
    // Check a step the data says is not.
    await user.click(screen.getByRole('button', { name: 'Mark “Track a job” done' }))
    expect(screen.getByText('1 of 5 done')).toBeInTheDocument()
    unmount()

    renderHome()
    expect(await screen.findByText('1 of 5 done')).toBeInTheDocument()
    // Back to what the data says: the override is dropped.
    await user.click(screen.getByRole('button', { name: 'Mark “Connect an assistant” done' }))
    expect(JSON.parse(localStorage.getItem('pktx.firstRun.manual') ?? '')).toEqual({ job: true })
  })

  it('starts minimized for a user who already had everything', async () => {
    vi.mocked(api.getMe).mockResolvedValue(connectedMe)
    vi.mocked(api.listResumes).mockResolvedValue([resume])
    vi.mocked(api.listAccomplishments).mockResolvedValue([accomplishment])
    vi.mocked(api.listApplications).mockResolvedValue([{ ...application, link_count: 1 }])
    renderHome()
    expect(
      await screen.findByRole('button', { name: 'Show setup guide, 5 of 5 done' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /set up/i })).not.toBeInTheDocument()
  })

  it('hide minimizes to a corner icon that names itself and brings it back', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getMe).mockResolvedValue(connectedMe)
    const { unmount } = renderHome()
    await user.click(await screen.findByRole('button', { name: 'Hide' }))
    expect(screen.queryByRole('heading', { name: 'Get set up' })).not.toBeInTheDocument()
    const dock = screen.getByRole('button', { name: 'Show setup guide, 1 of 5 done' })
    expect(dock).toHaveTextContent('Setup guide · 1 of 5 done')
    expect(api.resetSetup).not.toHaveBeenCalled()
    unmount()

    renderHome()
    await user.click(await screen.findByRole('button', { name: 'Show setup guide, 1 of 5 done' }))
    expect(screen.getByRole('heading', { name: 'Get set up' })).toBeInTheDocument()
  })

  it('restart steps asks first, then unchecks everything, including manual checks', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getMe).mockResolvedValue(connectedMe)
    vi.mocked(api.listResumes).mockResolvedValue([resume])
    vi.mocked(api.listAccomplishments).mockResolvedValue([accomplishment])
    vi.mocked(api.resetSetup).mockResolvedValue({
      ...connectedMe,
      mcp_connected_at: null,
      setup_started_at: '2026-12-09T10:00:00',
    })
    localStorage.setItem('pktx.firstRun.started', 'true')
    localStorage.setItem('pktx.firstRun.manual', '{"job":true,"work":true}')
    renderHome()
    await user.click(await screen.findByRole('button', { name: 'Restart steps' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.resetSetup).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Restart steps' }))
    await user.click(screen.getByRole('button', { name: 'Restart' }))
    expect(api.resetSetup).toHaveBeenCalledOnce()
    expect(await screen.findByText('0 of 5 done')).toBeInTheDocument()
    expect(localStorage.getItem('pktx.firstRun.manual')).toBe('{}')
    expect(screen.getByRole('link', { name: 'Connect AI' })).toBeInTheDocument()
  })

  it('a failed restart keeps the checks and says why', async () => {
    const user = userEvent.setup()
    vi.mocked(api.getMe).mockResolvedValue(connectedMe)
    vi.mocked(api.resetSetup).mockRejectedValue(new Error('Network down'))
    renderHome()
    await user.click(await screen.findByRole('button', { name: 'Restart steps' }))
    await user.click(screen.getByRole('button', { name: 'Restart' }))
    expect(await screen.findByText('Network down')).toBeInTheDocument()
    expect(screen.getByText('1 of 5 done')).toBeInTheDocument()
  })

  it('after a restart, only resumes and items made since count', async () => {
    vi.mocked(api.getMe).mockResolvedValue({
      ...connectedMe,
      mcp_connected_at: null,
      setup_started_at: '2026-12-09T10:00:00.123456',
    })
    vi.mocked(api.listResumes).mockResolvedValue([
      { ...resume, created_at: '2026-12-01T00:00:00' },
    ])
    vi.mocked(api.listAccomplishments).mockResolvedValue([
      { ...accomplishment, created_at: '2026-12-09T10:05:00.5' },
    ])
    localStorage.setItem('pktx.firstRun.started', 'true')
    renderHome()
    expect(await screen.findByText('1 of 5 done')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Base' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Shipped onboarding' })).toBeInTheDocument()
  })

  it('prompts are in the user voice and name no tools', async () => {
    vi.mocked(api.getMe).mockResolvedValue(connectedMe)
    renderHome()
    await screen.findByText(/Save it to pktx as my main resume/)
    expect(screen.queryByText(/create_|link_resources/)).not.toBeInTheDocument()
  })
})

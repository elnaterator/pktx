import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ImportResumeDialog, SAMPLE_RESUME_URL } from '../../components/ImportResumeDialog'
import * as api from '../../services/api'
import { renderWithQuery } from '../test-utils'
import type { ResumeVersionSummary } from '../../types'

vi.mock('../../services/api')

const created = {
  id: 4,
  label: 'Ada Lovelace',
  is_default: true,
  app_count: 0,
  tags: [],
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
} as ResumeVersionSummary

describe('ImportResumeDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.createResume).mockResolvedValue({ ...created, data: {}, links: {} })
  })

  it('creates a resume from pasted JSON, labelled with the name', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const onImported = vi.fn()
    renderWithQuery(<ImportResumeDialog onClose={onClose} onImported={onImported} />)
    fireEvent.change(screen.getByLabelText('Or paste JSON'), {
      target: { value: '{"basics":{"name":"Ada Lovelace"}}' },
    })
    await user.click(screen.getByRole('button', { name: 'Import' }))
    expect(api.createResume).toHaveBeenCalledWith('Ada Lovelace', {
      basics: { name: 'Ada Lovelace' },
    })
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onImported).toHaveBeenCalledWith(expect.objectContaining({ id: 4 }))
  })

  it('rejects JSON that is not an object', async () => {
    const user = userEvent.setup()
    renderWithQuery(<ImportResumeDialog onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Or paste JSON'), { target: { value: '[1, 2]' } })
    await user.click(screen.getByRole('button', { name: 'Import' }))
    expect(await screen.findByText('A JSON Resume is a JSON object.')).toBeInTheDocument()
    expect(api.createResume).not.toHaveBeenCalled()
  })

  it('offers a sample file to download', () => {
    renderWithQuery(<ImportResumeDialog onClose={vi.fn()} />)
    const link = screen.getByRole('link', { name: 'Download a sample' })
    expect(link).toHaveAttribute('href', SAMPLE_RESUME_URL)
    expect(link).toHaveAttribute('download')
  })
})

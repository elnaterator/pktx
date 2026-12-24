import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import UserMenu from '../components/UserMenu'
import { ToastProvider } from '../components/toast'
import { EXPORT_RESOURCES, type ExportResource } from '../types'

vi.mock('@clerk/clerk-react', () => {
  const UserButton = Object.assign(
    ({
      afterSignOutUrl,
      children,
    }: {
      afterSignOutUrl: string
      children?: ReactNode
    }) => (
      <div data-testid="user-button" data-after-sign-out-url={afterSignOutUrl}>
        {children}
      </div>
    ),
    {
      MenuItems: ({ children }: { children?: ReactNode }) => <>{children}</>,
      Action: ({ label, onClick }: { label: string; onClick: () => void }) => (
        <button onClick={onClick}>{label}</button>
      ),
    }
  )
  return { useAuth: vi.fn(), UserButton }
})

vi.mock('../services/api', () => ({
  fetchDataExport: vi.fn(),
  saveBlob: vi.fn(),
  previewImport: vi.fn(),
  importData: vi.fn(),
}))

const { useAuth } = await import('@clerk/clerk-react')
const { fetchDataExport, saveBlob } = await import('../services/api')

const signedIn = () =>
  vi.mocked(useAuth).mockReturnValue({
    isSignedIn: true,
    isLoaded: true,
  } as ReturnType<typeof useAuth>)

const renderMenu = () =>
  render(
    <ToastProvider>
      <UserMenu />
    </ToastProvider>
  )

describe('UserMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders UserButton when signed in', () => {
    signedIn()

    renderMenu()

    expect(screen.getByTestId('user-button')).toBeInTheDocument()
  })

  it('renders UserButton with afterSignOutUrl set to /', () => {
    signedIn()

    renderMenu()

    expect(screen.getByTestId('user-button')).toHaveAttribute('data-after-sign-out-url', '/')
  })

  it('renders nothing when signed out', () => {
    vi.mocked(useAuth).mockReturnValue({
      isSignedIn: false,
      isLoaded: true,
    } as ReturnType<typeof useAuth>)

    const { container } = renderMenu()

    expect(screen.queryByTestId('user-button')).not.toBeInTheDocument()
    expect(container.querySelector('button')).toBeNull()
  })
})

const exportFile = (counts: Partial<Record<ExportResource, number>>) =>
  JSON.stringify({
    schema_version: 20,
    exported_at: '2026-07-31T12:00:00Z',
    ...Object.fromEntries(EXPORT_RESOURCES.map((r) => [r, Array(counts[r] ?? 0).fill({})])),
  })

/** jsdom's Blob has no text(). */
const blobOf = (text: string) =>
  Object.assign(new Blob([text], { type: 'application/json' }), { text: async () => text })

describe('UserMenu data export', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    signedIn()
  })

  const open = async () => {
    renderMenu()
    await userEvent.click(screen.getByRole('button', { name: 'Export my data' }))
    return screen.findByRole('dialog', { name: 'Export my data' })
  }

  it('shows what is in the export, then saves that same file', async () => {
    const blob = blobOf(exportFile({ resumes: 2, notes: 5 }))
    vi.mocked(fetchDataExport).mockResolvedValue({ blob, filename: 'pktx-export.json' })

    await open()

    expect(await screen.findByRole('row', { name: 'Notes 5' })).toBeInTheDocument()
    expect(screen.getByRole('row', { name: 'Resumes 2' })).toBeInTheDocument()
    expect(saveBlob).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Download export' }))

    expect(saveBlob).toHaveBeenCalledWith(blob, 'pktx-export.json')
    expect(fetchDataExport).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Export downloaded')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('stays open and can retry when the export fails', async () => {
    vi.mocked(fetchDataExport).mockRejectedValueOnce(new Error('Export failed (HTTP 500)'))

    await open()

    expect(await screen.findByText('Export failed (HTTP 500)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download export' })).toBeDisabled()

    vi.mocked(fetchDataExport).mockResolvedValue({
      blob: blobOf(exportFile({ notes: 1 })),
      filename: 'x.json',
    })
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('row', { name: 'Notes 1' })).toBeInTheDocument()
  })

  it('has nothing to download for an empty account', async () => {
    vi.mocked(fetchDataExport).mockResolvedValue({
      blob: blobOf(exportFile({})),
      filename: 'x.json',
    })

    await open()

    expect(await screen.findByText('There is nothing to export yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download export' })).toBeDisabled()
  })
})

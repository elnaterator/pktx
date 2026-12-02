import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const SHA = 'b'.repeat(40)

async function renderWith(version: string, sha = SHA) {
  for (const [name, content] of [['pktx-version', version], ['pktx-git-sha', sha]]) {
    const el = document.createElement('meta')
    el.name = name
    el.content = content
    document.head.appendChild(el)
  }
  // The badge reads the meta tags once at module load.
  vi.resetModules()
  const { default: AppFooter } = await import('../../components/AppFooter')
  return render(<AppFooter />)
}

afterEach(() => {
  document.head.querySelectorAll('meta[name^="pktx-"]').forEach((el) => el.remove())
})

describe('AppFooter', () => {
  it('links a release version to its GitHub release, sha in the tooltip', async () => {
    await renderWith('v2026.11.24')
    const link = screen.getByRole('link', { name: 'v2026.11.24' })
    expect(link).toHaveAttribute('href', 'https://github.com/elnaterator/pktx/releases/tag/v2026.11.24')
    expect(link.closest('[title]')).toHaveAttribute('title', `pktx v2026.11.24 (${SHA})`)
  })

  it('shows dev builds as plain text', async () => {
    await renderWith('dev-81fe87b')
    expect(screen.getByText('dev-81fe87b')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})

describe('AppFooter feedback', () => {
  it('hides the feedback link while monitoring is off', async () => {
    vi.resetModules()
    vi.doMock('../../services/monitoring', () => ({
      isMonitoringEnabled: () => false,
      openFeedback: vi.fn(),
    }))
    const { default: Footer } = await import('../../components/AppFooter')
    render(<Footer showFeedback />)
    expect(screen.queryByRole('button', { name: 'Feedback' })).not.toBeInTheDocument()
    vi.doUnmock('../../services/monitoring')
  })

  it('opens the feedback form when monitoring is on', async () => {
    vi.resetModules()
    const openFeedback = vi.fn()
    vi.doMock('../../services/monitoring', () => ({
      isMonitoringEnabled: () => true,
      openFeedback,
    }))
    const { default: Footer } = await import('../../components/AppFooter')
    render(<Footer showFeedback />)
    screen.getByRole('button', { name: 'Feedback' }).click()
    expect(openFeedback).toHaveBeenCalledOnce()
    vi.doUnmock('../../services/monitoring')
  })

  it('never offers feedback on the signed-out footer', async () => {
    vi.resetModules()
    vi.doMock('../../services/monitoring', () => ({
      isMonitoringEnabled: () => true,
      openFeedback: vi.fn(),
    }))
    const { default: Footer } = await import('../../components/AppFooter')
    render(<Footer />)
    expect(screen.queryByRole('button', { name: 'Feedback' })).not.toBeInTheDocument()
    vi.doUnmock('../../services/monitoring')
  })
})

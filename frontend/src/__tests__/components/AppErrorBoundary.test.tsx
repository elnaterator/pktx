import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import AppErrorBoundary from '../../components/AppErrorBoundary'

function Crash(): never {
  throw new Error('render failed')
}

describe('AppErrorBoundary', () => {
  it('shows a reload screen instead of a blank page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <AppErrorBoundary>
        <Crash />
      </AppErrorBoundary>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong')
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
  })

  it('renders children when nothing throws', () => {
    render(
      <AppErrorBoundary>
        <p>fine</p>
      </AppErrorBoundary>,
    )
    expect(screen.getByText('fine')).toBeInTheDocument()
  })
})

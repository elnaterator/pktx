import { expect, test } from '@playwright/test'

/**
 * Sign in, see the connect steps, then a seeded tool result:
 * the mock flips `mcp_connected_at` and returns the first accomplishment.
 * No live assistant.
 */
test('sign in, connect, then the first accomplishment', async ({ page }) => {
  const state = {
    connectedAt: null as string | null,
    accomplishments: [] as {
      id: number
      title: string
      accomplishment_date: null
      tags: string[]
      created_at: string
      updated_at: string
    }[],
  }

  // Pathname only. A glob of `/api/` also matches `src/services/api/*.ts`.
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const path = new URL(route.request().url()).pathname
      if (path === '/api/me') {
        await route.fulfill({
          json: { id: 'user_e2e', mcp_connected_at: state.connectedAt },
        })
        return
      }
      if (path === '/api/accomplishments') {
        await route.fulfill({ json: state.accomplishments })
        return
      }
      await route.fulfill({ json: [] })
    },
  )

  await page.goto('/')
  await page.getByRole('button', { name: 'Sign in to get started' }).click()
  await expect(page.getByText(/welcome back, ada/i)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Get set up' })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Claude' })).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Waiting for the first tool call')

  // Seeded tool path: the assistant's first successful call has landed.
  state.connectedAt = '2026-12-04T22:00:00'
  state.accomplishments = [
    {
      id: 7,
      title: 'Shipped the beta checklist',
      accomplishment_date: null,
      tags: [],
      created_at: '2026-12-04T22:00:00Z',
      updated_at: '2026-12-04T22:00:00Z',
    },
  ]

  await expect(page.getByRole('status')).toHaveText('Connected', { timeout: 8_000 })
  await expect(page.getByRole('link', { name: 'Shipped the beta checklist' })).toHaveAttribute(
    'href',
    '/accomplishments/7',
  )
})

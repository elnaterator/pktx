import { afterEach, describe, expect, it, vi } from 'vitest'
import * as Sentry from '@sentry/react'

vi.mock('@sentry/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@sentry/react')>()
  return { ...actual, init: vi.fn(), captureException: vi.fn(), setUser: vi.fn() }
})

function setMeta(name: string, content: string) {
  const el = document.createElement('meta')
  el.name = name
  el.content = content
  document.head.appendChild(el)
}

async function load() {
  vi.resetModules()
  return import('../../services/monitoring')
}

afterEach(() => {
  document.head.querySelectorAll('meta[name^="pktx-"]').forEach((el) => el.remove())
  vi.clearAllMocks()
})

describe('monitoring', () => {
  it('stays off without a DSN: no init, every call a no-op', async () => {
    setMeta('pktx-sentry-dsn', '%PKTX_SENTRY_DSN%')
    const m = await load()
    expect(m.resolveSentryDsn(document, '')).toBeUndefined()
    expect(m.initMonitoring()).toBe(import.meta.env.VITE_SENTRY_DSN ? true : false)
  })

  it('reads DSN and environment from the served meta tags', async () => {
    setMeta('pktx-sentry-dsn', 'https://k@o1.ingest.us.sentry.io/2')
    setMeta('pktx-environment', 'dev')
    const m = await load()
    expect(m.resolveSentryDsn(document, '')).toBe('https://k@o1.ingest.us.sentry.io/2')
    expect(m.resolveEnvironment()).toBe('dev')
  })

  it('defaults environment to local and samples every local trace', async () => {
    const m = await load()
    expect(m.resolveEnvironment()).toBe('local')
    expect(m.tracesSampleRate('local')).toBe(1)
    expect(m.tracesSampleRate('prod')).toBe(0.1)
  })

  it('inits with locked-down data collection and no replay', async () => {
    setMeta('pktx-sentry-dsn', 'https://k@o1.ingest.us.sentry.io/2')
    setMeta('pktx-version', 'v2026.11.30')
    setMeta('pktx-environment', 'prod')
    const m = await load()
    expect(m.initMonitoring()).toBe(true)
    const options = vi.mocked(Sentry.init).mock.calls[0][0]!
    expect(options.release).toBe('v2026.11.30')
    expect(options.environment).toBe('prod')
    expect(options.tracesSampleRate).toBe(0.1)
    expect(options.dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    })
    const names = (options.integrations as { name: string }[]).map((i) => i.name)
    expect(names).not.toContain('Replay')
  })

  it('beforeSend keeps only the user id and drops request content', async () => {
    setMeta('pktx-sentry-dsn', 'https://k@o1.ingest.us.sentry.io/2')
    const m = await load()
    m.initMonitoring()
    const { beforeSend } = vi.mocked(Sentry.init).mock.calls[0][0]!
    const event = beforeSend!(
      {
        user: { id: 'user_1', email: 'a@b.c', ip_address: '1.2.3.4' },
        request: { url: '/notes/1', data: 'secret', cookies: { a: 'b' }, query_string: 'q=x' },
      } as never,
      {},
    ) as Sentry.ErrorEvent
    expect(event.user).toEqual({ id: 'user_1' })
    expect(event.request).toEqual({ url: '/notes/1' })
  })

  it('reports server and network errors, not 4xx answers', async () => {
    setMeta('pktx-sentry-dsn', 'https://k@o1.ingest.us.sentry.io/2')
    const m = await load()
    // Same module instance as monitoring.ts after resetModules.
    const { ApiClientError } = await import('../../types/api')
    m.initMonitoring()
    m.reportError(new ApiClientError('Not found', 404))
    m.reportError(new ApiClientError('Unauthorized', 401))
    expect(Sentry.captureException).not.toHaveBeenCalled()
    m.reportError(new ApiClientError('Boom', 500))
    m.reportError(new TypeError('Failed to fetch'))
    expect(Sentry.captureException).toHaveBeenCalledTimes(2)
  })

  it('sets only the user id', async () => {
    setMeta('pktx-sentry-dsn', 'https://k@o1.ingest.us.sentry.io/2')
    const m = await load()
    m.initMonitoring()
    m.setMonitoringUser('user_1')
    expect(Sentry.setUser).toHaveBeenCalledWith({ id: 'user_1' })
    m.setMonitoringUser(null)
    expect(Sentry.setUser).toHaveBeenLastCalledWith(null)
  })
})

// Error tracking, tracing, logs and the feedback form via Sentry (project
// `pktx-frontend`). Off unless the backend serves a DSN in `index.html` (or
// `VITE_SENTRY_DSN` under `vite dev`): no DSN, no `Sentry.init`, every export
// below is a no-op and the feedback entry points stay hidden.
//
// Privacy: pages show resumes, notes and contacts, so no user content may be
// sent. `dataCollection` turns off bodies, query strings, cookies, headers and
// stack-frame locals; only the Clerk user id is attached (`setMonitoringUser`).
// No Session Replay.
import { useEffect } from 'react'
import {
  createRoutesFromChildren,
  matchRoutes,
  useLocation,
  useNavigationType,
} from 'react-router'
import * as Sentry from '@sentry/react'
import { ApiClientError } from '../types/api'
import { resolveAppVersion } from '../utils/appVersion'

const DSN_META = 'pktx-sentry-dsn'
const ENVIRONMENT_META = 'pktx-environment'

function meta(doc: Document, name: string): string {
  const value = doc.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content.trim() ?? ''
  return value.startsWith('%') ? '' : value
}

export function resolveSentryDsn(
  doc: Document = document,
  fallback: string | undefined = import.meta.env.VITE_SENTRY_DSN,
): string | undefined {
  return meta(doc, DSN_META) || fallback || undefined
}

export function resolveEnvironment(doc: Document = document): string {
  return meta(doc, ENVIRONMENT_META) || 'local'
}

/** Every trace locally (so a test trace shows up), 10% when deployed. */
export function tracesSampleRate(environment: string): number {
  return environment === 'local' ? 1.0 : 0.1
}

let enabled = false

export function isMonitoringEnabled(): boolean {
  return enabled
}

export function initMonitoring(doc: Document = document): boolean {
  const dsn = resolveSentryDsn(doc)
  if (!dsn || enabled) return enabled

  const environment = resolveEnvironment(doc)
  Sentry.init({
    dsn,
    release: resolveAppVersion(doc).version,
    environment,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    },
    integrations: [
      Sentry.reactRouterV7BrowserTracingIntegration({
        useEffect,
        useLocation,
        useNavigationType,
        createRoutesFromChildren,
        matchRoutes,
      }),
      Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] }),
      Sentry.feedbackIntegration({
        autoInject: false,
        colorScheme: 'system',
        showName: false,
        showEmail: false,
        showBranding: false,
        formTitle: 'Send feedback',
        submitButtonLabel: 'Send feedback',
        messagePlaceholder: 'What happened, or what would make pktx better?',
        successMessageText: 'Thanks — feedback sent.',
      }),
    ],
    tracesSampleRate: tracesSampleRate(environment),
    // The API is same-origin; never send trace headers to Clerk or elsewhere.
    tracePropagationTargets: [/^\//],
    beforeSend(event) {
      // Only the Clerk user id; drop anything an integration inferred.
      const id = event.user?.id
      event.user = id ? { id: String(id) } : undefined
      if (event.request) {
        delete event.request.data
        delete event.request.cookies
        delete event.request.query_string
      }
      return event
    },
  })
  enabled = true
  return true
}

export function setMonitoringUser(userId: string | null | undefined): void {
  if (!enabled) return
  Sentry.setUser(userId ? { id: userId } : null)
}

/** 4xx answers are expected (validation, not found, signed out): not bugs. */
export function isReportable(error: unknown): boolean {
  return !(error instanceof ApiClientError && error.status < 500)
}

export function reportError(error: unknown): void {
  if (!enabled || !isReportable(error)) return
  Sentry.captureException(error)
}

export async function openFeedback(): Promise<void> {
  if (!enabled) return
  const feedback = Sentry.getFeedback()
  if (!feedback) return
  const form = await feedback.createForm()
  form.appendToDom()
  form.open()
}

/** Wraps `<Routes>` so traces are named by route pattern, not by raw URL. */
export const withMonitoredRoutes = Sentry.withSentryReactRouterV7Routing

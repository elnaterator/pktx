import type { ReactNode } from 'react'
import * as Sentry from '@sentry/react'
import { resolveAppVersion } from '../utils/appVersion'
import { Button } from './Button'
import styles from './AppErrorBoundary.module.css'

function CrashFallback() {
  const { version } = resolveAppVersion()
  return (
    <div className={styles.fallback} role="alert">
      <h1 className={styles.title}>Something went wrong</h1>
      <p className={styles.body}>
        pktx hit an unexpected error. Your data is safe; reloading usually fixes it.
      </p>
      <Button variant="primary" onClick={() => window.location.reload()}>
        Reload
      </Button>
      <p className={styles.version}>pktx {version}</p>
    </div>
  )
}

/**
 * Root boundary: a render crash shows a reload screen instead of a blank page.
 * Reports to Sentry when monitoring is on; without a DSN the capture is a no-op.
 */
export default function AppErrorBoundary({ children }: { children: ReactNode }) {
  return <Sentry.ErrorBoundary fallback={<CrashFallback />}>{children}</Sentry.ErrorBoundary>
}

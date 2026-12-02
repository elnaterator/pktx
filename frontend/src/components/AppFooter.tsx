import { isMonitoringEnabled, openFeedback } from '../services/monitoring'
import { resolveAppVersion } from '../utils/appVersion'
import { cx } from '../utils/cx'
import { ExternalLink } from './ExternalLink'
import styles from './AppFooter.module.css'

const APP_VERSION = resolveAppVersion()

interface AppFooterProps {
  className?: string
  /** Offer the feedback form (signed-in shell only; hidden when Sentry is off). */
  showFeedback?: boolean
}

/**
 * Page footer, faint and small: in the page flow, so it is seen only at the bottom
 * of the page. The running release links to its GitHub release (sha in the tooltip);
 * signed-in pages also get a "Feedback" link that opens the feedback form.
 */
export default function AppFooter({ className, showFeedback = false }: AppFooterProps) {
  const { version, sha, releaseUrl } = APP_VERSION
  const title = sha ? `pktx ${version} (${sha})` : `pktx ${version}`

  return (
    <footer className={cx(styles.footer, className)}>
      <span className={styles.version} title={title}>
        {releaseUrl ? (
          <ExternalLink href={releaseUrl} className={styles.link}>
            {version}
          </ExternalLink>
        ) : (
          version
        )}
      </span>
      {showFeedback && isMonitoringEnabled() && (
        <button type="button" className={styles.feedback} onClick={() => void openFeedback()}>
          Feedback
        </button>
      )}
    </footer>
  )
}

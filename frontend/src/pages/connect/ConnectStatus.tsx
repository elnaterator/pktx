import { useId } from 'react'
import { Link } from 'react-router'
import { CircleCheck, CircleDashed } from 'lucide-react'
import { ICON_SIZE } from '../../theme'
import { useMe } from '../../hooks/queries'
import { useSetupDismissed } from '../../hooks/setupGuide'
import type { Me } from '../../services/api'
import { formatDate } from '../../utils/formatDate'
import styles from './ConnectStatus.module.css'

const POLL_MS = 3000

/** Connections outlive a setup restart, which only clears the stamp. */
function connectedSince(me: Me): string | null {
  return me.connections[0]?.connected_at ?? me.mcp_connected_at
}

/**
 * Side column: which assistant apps have connected, and when. An app shows up
 * after its first successful tool call. Polls `/api/me` until the first one
 * lands (TanStack pauses polling in a background tab).
 */
export default function ConnectStatus() {
  const headingId = useId()
  const me = useMe({ refetchInterval: (data) => (data && connectedSince(data) ? false : POLL_MS) })
  const [setupDismissed] = useSetupDismissed()
  const connections = me.data?.connections ?? []
  const since = me.data ? connectedSince(me.data) : null

  return (
    <aside className={styles.panel} aria-labelledby={headingId}>
      <h3 id={headingId} className={styles.heading}>
        Your assistants
      </h3>
      {!me.isSuccess ? null : since ? (
        <>
          <p className={styles.summary} role="status">
            <CircleCheck size={ICON_SIZE.lg} aria-hidden="true" className={styles.iconOn} />
            Connected since {formatDate(since)}
          </p>
          {connections.length > 0 && (
            <ul className={styles.list}>
              {connections.map((c) => (
                <li key={c.name} className={styles.item}>
                  <span className={styles.name}>{c.name}</span>
                  <span className={styles.meta}>Connected {formatDate(c.connected_at)}</span>
                  <span className={styles.meta}>Last used {formatDate(c.last_used_at)}</span>
                </li>
              ))}
            </ul>
          )}
          {!setupDismissed && (
            <Link className={styles.link} to="/">
              Continue setup →
            </Link>
          )}
        </>
      ) : (
        <>
          <p className={styles.summary} role="status">
            <CircleDashed size={ICON_SIZE.lg} aria-hidden="true" className={styles.iconOff} />
            Not connected yet
          </p>
          <p className={styles.hint}>
            Add pktx to your assistant, then try the prompt in step 3. It shows up here after its
            first answer.
          </p>
        </>
      )}
    </aside>
  )
}

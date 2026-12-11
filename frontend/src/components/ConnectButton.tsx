import { NavLink } from 'react-router'
import { PlugZap } from 'lucide-react'
import { ICON_SIZE } from '../theme'
import { cx } from '../utils/cx'
import styles from './ConnectButton.module.css'

interface ConnectButtonProps {
  /** Keep the "Connect AI" label on phones too (it hides there in the header). */
  alwaysShowLabel?: boolean
}

/**
 * Entry point to /connect: the header button, and the same button in the home
 * setup checklist. The label hides on phones unless asked; the name stays.
 */
export default function ConnectButton({ alwaysShowLabel = false }: ConnectButtonProps) {
  return (
    <NavLink
      to="/connect"
      className={({ isActive }) => cx(styles.button, isActive && styles.active)}
      aria-label="Connect AI"
      title="Connect your AI assistant"
    >
      <PlugZap size={ICON_SIZE.lg} aria-hidden="true" />
      <span className={cx(!alwaysShowLabel && styles.label)}>Connect AI</span>
    </NavLink>
  )
}

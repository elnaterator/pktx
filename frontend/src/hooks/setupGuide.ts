import { useStoredState } from './useStoredState'

/** Per-browser keys for the home setup checklist (keys unchanged since it shipped). */
export const SETUP_DISMISSED_KEY = 'pktx.firstRun.dismissed'
/** Set once the checklist has shown with work left, so a finished setup can say so. */
export const SETUP_STARTED_KEY = 'pktx.firstRun.started'
/** Steps the user checked or unchecked by hand ({stepId: done}). Cleared by Restart steps. */
export const SETUP_MANUAL_KEY = 'pktx.firstRun.manual'

export const isBool = (value: unknown): value is boolean => value === true || value === false

/**
 * Whether the home setup checklist is minimized to its corner icon in this browser. Shared so the
 * Connect page can offer "Continue setup" only while the checklist is still in use.
 */
export function useSetupDismissed() {
  return useStoredState(SETUP_DISMISSED_KEY, false, isBool)
}

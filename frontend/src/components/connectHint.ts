import { useSyncExternalStore } from 'react'

/**
 * Home setup asks the header Connect control to pulse while that step is current.
 * A module store keeps the header and the home page from sharing a provider.
 */
let pulse = false
const listeners = new Set<() => void>()

function emit(): void {
  listeners.forEach((listener) => listener())
}

export function setConnectHint(next: boolean): void {
  if (pulse === next) return
  pulse = next
  emit()
}

export function useConnectHint(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => pulse,
  )
}

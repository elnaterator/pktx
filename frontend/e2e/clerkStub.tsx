/**
 * Stand-in for `@clerk/clerk-react` used only by the Playwright vite config.
 * The production bundle keeps the real Clerk package.
 */
import { useSyncExternalStore, type ReactNode } from 'react'

let signedIn = false
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function setSignedIn(next: boolean): void {
  signedIn = next
  listeners.forEach((listener) => listener())
}

function useSignedIn(): boolean {
  return useSyncExternalStore(subscribe, () => signedIn)
}

export function ClerkProvider({ children }: { children: ReactNode }) {
  return <>{children}</>
}

export function SignedIn({ children }: { children: ReactNode }) {
  return useSignedIn() ? <>{children}</> : null
}

export function SignedOut({ children }: { children: ReactNode }) {
  return useSignedIn() ? null : <>{children}</>
}

export function RedirectToSignIn() {
  return null
}

export function useAuth() {
  const isSignedIn = useSignedIn()
  return {
    isSignedIn,
    userId: isSignedIn ? 'user_e2e' : null,
    getToken: async () => (isSignedIn ? 'e2e-token' : null),
  }
}

export function useUser() {
  const isSignedIn = useSignedIn()
  return {
    isSignedIn,
    user: isSignedIn ? { id: 'user_e2e', firstName: 'Ada' } : null,
  }
}

export function SignInButton({ children }: { children?: ReactNode; mode?: string }) {
  return (
    <span onClick={() => setSignedIn(true)} style={{ display: 'contents' }}>
      {children}
    </span>
  )
}

function MenuItems({ children }: { children?: ReactNode }) {
  return <>{children}</>
}

function Action() {
  return null
}

export function UserButton() {
  return <button type="button">Account</button>
}

UserButton.MenuItems = MenuItems
UserButton.Action = Action

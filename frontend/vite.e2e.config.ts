import { fileURLToPath, URL } from 'node:url'
import { defineConfig, mergeConfig } from 'vite'
import base from './vite.config'

/** Dev server for the Playwright smoke. Clerk is the local stub, not the CDN. */
export default mergeConfig(
  base,
  defineConfig({
    resolve: {
      alias: {
        '@clerk/clerk-react': fileURLToPath(new URL('./e2e/clerkStub.tsx', import.meta.url)),
      },
    },
    optimizeDeps: {
      exclude: ['@clerk/clerk-react'],
    },
    server: {
      host: '127.0.0.1',
      port: 4173,
      strictPort: true,
    },
  }),
)

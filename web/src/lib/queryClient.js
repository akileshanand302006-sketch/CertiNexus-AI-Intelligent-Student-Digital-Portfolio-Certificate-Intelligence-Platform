/**
 * CertiNexus AI — Centralized TanStack Query Client & Multi-User Cache Isolation
 * Ensures account logout or switching completely cancels in-flight fetches,
 * purges cached records, and clears user-specific draft keys.
 */

import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      refetchOnWindowFocus: false,
    },
  },
})

export function clearAllUserCaches() {
  try {
    queryClient.cancelQueries()
    queryClient.clear()
  } catch {
    // ignore
  }

  // Purge any user-scoped cached drafts or legacy auth storage without touching global UI theme
  try {
    const keysToRemove = []
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i)
      if (
        k &&
        (k.startsWith('certinexus_token') ||
          k.startsWith('certinexus_refresh') ||
          k.startsWith('certinexus_resume_draft_'))
      ) {
        keysToRemove.push(k)
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k))
  } catch {
    // ignore
  }
}

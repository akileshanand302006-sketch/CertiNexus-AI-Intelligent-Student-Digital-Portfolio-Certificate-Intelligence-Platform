/**
 * CertiNexus AI — Application-Aware Agent Context & Action Registry
 * Provides declarative workspace context visibility & route actions across the AI Workspace
 * without duplicating Vercel AI SDK streaming or @assistant-ui/react thread primitives.
 */

import { createContext, useContext, useState, useCallback, useEffect } from 'react'

const AgentWorkspaceContext = createContext({
  readableState: {},
  registerReadable: () => {},
  actions: {},
  registerAction: () => {},
})

export function AgentWorkspaceProvider({ children }) {
  const [readableState, setReadableState] = useState({})
  const [actions, setActions] = useState({})

  const registerReadable = useCallback((key, value) => {
    setReadableState((prev) => ({ ...prev, [key]: value }))
  }, [])

  const registerAction = useCallback((name, handler) => {
    setActions((prev) => ({ ...prev, [name]: handler }))
    return () => {
      setActions((prev) => {
        const next = { ...prev }
        delete next[name]
        return next
      })
    }
  }, [])

  return (
    <AgentWorkspaceContext.Provider value={{ readableState, registerReadable, actions, registerAction }}>
      {children}
    </AgentWorkspaceContext.Provider>
  )
}

export function useWorkspaceContext() {
  return useContext(AgentWorkspaceContext)
}

export function useWorkspaceReadable(key, value) {
  const { registerReadable } = useContext(AgentWorkspaceContext)
  useEffect(() => {
    registerReadable(key, value)
  }, [key, value, registerReadable])
}

export function useWorkspaceAction(name, handler) {
  const { registerAction } = useContext(AgentWorkspaceContext)
  useEffect(() => registerAction(name, handler), [name, handler, registerAction])
}

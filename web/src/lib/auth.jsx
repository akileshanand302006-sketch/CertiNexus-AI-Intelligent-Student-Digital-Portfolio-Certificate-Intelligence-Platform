/**
 * CertiNexus AI — Multi-User Auth, HttpOnly Session Restore, Cache Purge & Realtime Context
 */

import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import toast from 'react-hot-toast'
import api from './api.js'
import { clearAllUserCaches, queryClient } from './queryClient.js'
import { subscribeUserRealtime } from './supabase.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    api.getMe()
      .then((me) => {
        if (active) setUser(me)
      })
      .catch(() => {
        api.clearTokens()
        if (active) setUser(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  // Real-time user-scoped Postgres notifications & document processing updates
  useEffect(() => {
    if (!user?.id) return undefined
    const unsubscribe = subscribeUserRealtime(user.id, {
      onNotification: (notif) => {
        if (notif?.title) toast(notif.title, { icon: '🔔' })
        queryClient.invalidateQueries({ queryKey: ['notifications', user.id] })
      },
      onCertificateChange: () => {
        queryClient.invalidateQueries({ queryKey: ['certificates', user.id] })
        queryClient.invalidateQueries({ queryKey: ['portfolio', user.id] })
        queryClient.invalidateQueries({ queryKey: ['analytics', user.id] })
        queryClient.invalidateQueries({ queryKey: ['portfolio-skill-graph', user.id] })
      },
    })
    return () => unsubscribe()
  }, [user?.id])

  const login = useCallback(async (email, password) => {
    clearAllUserCaches()
    await api.login({ email, password })
    const me = await api.getMe()
    setUser(me)
    return me
  }, [])

  const register = useCallback(async (data) => {
    clearAllUserCaches()
    await api.register(data)
    const me = await api.getMe()
    setUser(me)
    return me
  }, [])

  const resetPassword = useCallback(async (payload) => {
    clearAllUserCaches()
    await api.resetPassword(payload)
    const me = await api.getMe()
    setUser(me)
    return me
  }, [])

  const oauthExchange = useCallback(async (supabaseAccessToken) => {
    clearAllUserCaches()
    await api.oauthExchange(supabaseAccessToken)
    const me = await api.getMe()
    setUser(me)
    return me
  }, [])

  const logout = useCallback(async () => {
    await api.logout()
    clearAllUserCaches()
    setUser(null)
    window.location.href = '/login'
  }, [])

  const logoutAll = useCallback(async () => {
    await api.logoutAllSessions()
    clearAllUserCaches()
    setUser(null)
    window.location.href = '/login'
  }, [])

  const hasRole = useCallback(
    (...roles) => {
      if (!user?.role) return false
      const normalized = String(user.role).toLowerCase()
      return roles.map((r) => String(r).toLowerCase()).includes(normalized)
    },
    [user?.role]
  )

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        resetPassword,
        oauthExchange,
        logout,
        logoutAll,
        hasRole,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

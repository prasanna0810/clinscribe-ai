import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, setApiUserId } from '../api'
import type { AIStatus, User } from '../types'

interface Toast {
  id: number
  kind: 'info' | 'success' | 'warning' | 'error'
  text: string
}

interface AppContextValue {
  users: User[]
  usersLoaded: boolean
  currentUser: User | null
  setCurrentUser: (u: User) => void
  logout: () => void
  aiStatus: AIStatus | null
  refreshAiStatus: () => Promise<void>
  department: '' | 'radiology' | 'pathology'
  setDepartment: (d: '' | 'radiology' | 'pathology') => void
  notify: (text: string, kind?: Toast['kind']) => void
  emitVoiceEvent: (event: string) => void
  refreshUsers: () => Promise<void>
  openNewReport: () => void
  newReportOpen: boolean
  setNewReportOpen: (open: boolean) => void
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [users, setUsers] = useState<User[]>([])
  const [usersLoaded, setUsersLoaded] = useState(false)
  const [currentUser, setCurrentUserState] = useState<User | null>(null)
  const [aiStatus, setAiStatus] = useState<AIStatus | null>(null)
  const [department, setDepartment] = useState<'' | 'radiology' | 'pathology'>('')
  const [toasts, setToasts] = useState<Toast[]>([])
  const [newReportOpen, setNewReportOpen] = useState(false)

  const notify = useCallback((text: string, kind: Toast['kind'] = 'info') => {
    const id = Date.now() + Math.random()
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 4500)
  }, [])

  const setCurrentUser = useCallback((u: User) => {
    setApiUserId(u.id)
    setCurrentUserState(u)
    try {
      sessionStorage.setItem('clinscribe_user_id', String(u.id))
      sessionStorage.removeItem('clinscribe_logged_out')
    } catch {
      // ignore
    }
  }, [])

  const logout = useCallback(() => {
    setApiUserId(null)
    setCurrentUserState(null)
    try {
      sessionStorage.removeItem('clinscribe_user_id')
      sessionStorage.setItem('clinscribe_logged_out', '1')
    } catch {
      // ignore
    }
  }, [])

  const refreshUsers = useCallback(async () => {
    try {
      const list = await api.listUsers()
      setUsers(list)
      const isLoggedOut = sessionStorage.getItem('clinscribe_logged_out') === '1'
      if (isLoggedOut) {
        setApiUserId(null)
        setCurrentUserState(null)
        return
      }
      const savedId = Number(sessionStorage.getItem('clinscribe_user_id') || '0')
      const chosen =
        list.find((u) => u.id === savedId && u.active) ||
        list.find((u) => u.role === 'radiologist' && u.active) ||
        list[0] ||
        null
      if (chosen) {
        setApiUserId(chosen.id)
        setCurrentUserState(chosen)
      } else {
        setApiUserId(null)
        setCurrentUserState(null)
      }
    } catch {
      // backend might still be booting
    } finally {
      setUsersLoaded(true)
    }
  }, [])

  const refreshAiStatus = useCallback(async () => {
    try {
      const st = await api.aiStatus()
      setAiStatus(st)
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    refreshUsers()
    refreshAiStatus()
  }, [refreshUsers, refreshAiStatus])

  const emitVoiceEvent = useCallback((event: string) => {
    window.dispatchEvent(new CustomEvent('clinscribe:voice-event', { detail: { event } }))
  }, [])

  return (
    <AppContext.Provider
      value={{
        users,
        usersLoaded,
        currentUser,
        setCurrentUser,
        logout,
        aiStatus,
        refreshAiStatus,
        department,
        setDepartment,
        notify,
        emitVoiceEvent,
        refreshUsers,
        openNewReport: () => setNewReportOpen(true),
        newReportOpen,
        setNewReportOpen,
      }}
    >
      {children}
      {/* Toast container */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-3.5 py-2.5 rounded-md border text-xs font-medium shadow-md flex items-center justify-between gap-3 ${
              t.kind === 'error'
                ? 'bg-red-50 border-red-200 text-red-800'
                : t.kind === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : t.kind === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-white border-[#E3E8ED] text-[#182633]'
            }`}
          >
            <span>{t.text}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="opacity-60 hover:opacity-100"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  )
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used within AppProvider')
  return ctx
}

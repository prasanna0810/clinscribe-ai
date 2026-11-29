import React, { useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  BookOpen,
  CheckSquare,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  Plus,
  Settings,
  ShieldAlert,
  Stethoscope,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { GlobalVoiceAssistant } from './GlobalVoiceAssistant'
import { VoiceInput } from './VoiceInput'

const WORKFLOW_NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/patients', label: 'Patients', icon: Users },
  { to: '/studio', label: 'Reporting Studio', icon: Mic },
  { to: '/reports', label: 'Approval & Archive', icon: CheckSquare },
]

const SYSTEM_NAV = [
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/settings', label: 'Settings & AI', icon: Settings },
  { to: '/welcome', label: 'How It Works', icon: BookOpen },
]

const PAGE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/patients': 'Patients',
  '/studio': 'Reporting Studio',
  '/review': 'Report Review',
  '/reports': 'Approval & Archive',
  '/analytics': 'Analytics',
  '/settings': 'Settings & AI Configuration',
}

export function Layout({ children }: { children: React.ReactNode }) {
  const { users, currentUser, setCurrentUser, logout, aiStatus, department, setDepartment, openNewReport } = useApp()
  const [globalSearch, setGlobalSearch] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()

  const baseRoute = '/' + (location.pathname.split('/')[1] || '')
  const pageTitle = PAGE_TITLES[baseRoute] || 'ClinScribe AI'

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (!globalSearch.trim()) return
    navigate(`/patients?q=${encodeURIComponent(globalSearch.trim())}`)
  }

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 px-2.5 py-2 rounded text-xs font-medium transition-colors ${
      isActive
        ? 'bg-[#E9F4F4] text-[#116165] border border-[#B8DBDC]'
        : 'text-[#334155] hover:bg-[#F7F8FA] border border-transparent'
    }`

  const activeUsers = users.filter((u) => u.active)

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-14 px-4 flex items-center gap-2.5 border-b border-[#E3E8ED]">
        <div className="w-8 h-8 rounded bg-[#167B80] flex items-center justify-center text-white shrink-0">
          <Stethoscope className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-[#182633] leading-tight truncate">ClinScribe AI</div>
          <div className="text-[11px] text-[#64748B] truncate">Clinical Reporting</div>
        </div>
      </div>

      {/* Primary CTA: always 1 click away */}
      <div className="p-3 pb-1">
        <button
          type="button"
          onClick={() => {
            setSidebarOpen(false)
            openNewReport()
          }}
          className="btn-primary w-full py-2 text-xs shadow-sm"
        >
          <Plus className="w-3.5 h-3.5" /> New Clinical Report
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
        <div className="space-y-1">
          <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            Reporting Workflow
          </div>
          {WORKFLOW_NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} onClick={() => setSidebarOpen(false)} className={navLinkClass}>
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>

        <div className="space-y-1">
          <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            System
          </div>
          {SYSTEM_NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} onClick={() => setSidebarOpen(false)} className={navLinkClass}>
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>

      {/* Mode & Safety Footer */}
      <div className="p-3 border-t border-[#E3E8ED] space-y-2 bg-[#FAFBFD]">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-[#64748B] font-medium">AI Engine</span>
          <span
            className={`badge text-[10px] ${
              aiStatus?.local_ai_ready
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            <Activity className="w-2.5 h-2.5" />
            {aiStatus?.local_ai_ready ? 'Whisper + Qwen' : 'AI Connecting'}
          </span>
        </div>
        <div className="text-[10px] text-[#64748B] leading-snug flex items-start gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 text-[#426B8A] shrink-0 mt-0.5" />
          <span>Specialist review & explicit approval required before clinical use.</span>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen flex bg-[#F7F8FA]">
      <aside className="hidden lg:flex lg:flex-col w-60 shrink-0 bg-white border-r border-[#E3E8ED] fixed inset-y-0 left-0 z-30">
        {sidebarContent}
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-64 bg-white border-r border-[#E3E8ED] h-full shadow-xl relative">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute top-3.5 right-3 text-[#64748B] hover:text-[#182633]"
            >
              <X className="w-4 h-4" />
            </button>
            {sidebarContent}
          </div>
          <div className="flex-1 bg-slate-900/30" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      <div className="flex-1 flex flex-col lg:pl-60 min-w-0">
        <header className="h-14 bg-white border-b border-[#E3E8ED] sticky top-0 z-20 px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded border border-[#E3E8ED] text-[#334155]"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold text-[#182633] truncate">{pageTitle}</span>
          </div>

          <div className="flex items-center gap-2.5">
            <form onSubmit={handleGlobalSearch} className="hidden md:flex items-center w-60">
              <VoiceInput
                inline
                fieldHint="search"
                value={globalSearch}
                onChange={(val, src) => {
                  setGlobalSearch(val)
                  if (src === 'dictated' && val.trim()) {
                    navigate(`/patients?q=${encodeURIComponent(val.trim())}`)
                  }
                }}
                placeholder="Search or dictate MRN..."
                inputClassName="py-1"
              />
            </form>

            <select
              aria-label="Department filter"
              className="input py-1 text-xs w-auto hidden sm:block"
              value={department}
              onChange={(e) => setDepartment(e.target.value as any)}
            >
              <option value="">All Departments</option>
              <option value="radiology">Radiology</option>
              <option value="pathology">Pathology</option>
            </select>

            <GlobalVoiceAssistant />

            {currentUser && (
              <div className="flex items-center gap-1.5">
                {activeUsers.length > 1 ? (
                  <select
                    aria-label="Active clinician profile"
                    className="input py-1 text-xs w-auto max-w-[180px] font-medium"
                    value={currentUser.id}
                    onChange={(e) => {
                      const found = activeUsers.find((u) => u.id === Number(e.target.value))
                      if (found) setCurrentUser(found)
                    }}
                  >
                    {activeUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#E3E8ED] bg-[#FAFBFD] text-xs font-medium text-[#182633]">
                    <UserIcon className="w-3.5 h-3.5 text-[#167B80]" />
                    <span>{currentUser.name}</span>
                    <span className="text-[10px] text-[#64748B] capitalize">({currentUser.role})</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    logout()
                    navigate('/login')
                  }}
                  className="btn-secondary py-1 px-2 text-xs"
                  title="Log out or switch / register a new user"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Log Out</span>
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 md:p-5 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  )
}

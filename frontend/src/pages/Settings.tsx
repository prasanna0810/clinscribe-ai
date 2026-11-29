import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle2, Cpu, RefreshCw, Save, Shield, UserPlus, XCircle } from 'lucide-react'
import { api } from '../api'
import { StatusBadge } from '../components/StatusBadge'
import { VoiceInput } from '../components/VoiceInput'
import { useApp } from '../context/AppContext'

export function Settings() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { currentUser, users, refreshUsers, aiStatus, refreshAiStatus, notify } = useApp()
  const [tab, setTab] = useState<'ai' | 'general' | 'users'>(
    (searchParams.get('tab') as any) || 'ai'
  )

  const [cfg, setCfg] = useState<any>(null)
  const [auditLogs, setAuditLogs] = useState<any[]>([])
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    role: 'radiologist',
    department: 'radiology',
    qualification: '',
    registration_no: '',
  })

  useEffect(() => {
    const t = searchParams.get('tab')
    if (t === 'ai' || t === 'general' || t === 'users') setTab(t)
  }, [searchParams])

  useEffect(() => {
    api.getSettings().then(setCfg).catch(() => { })
    api.auditLog(25).then(setAuditLogs).catch(() => { })
  }, [])

  const saveSettings = async (patch: Record<string, unknown>) => {
    try {
      const updated = await api.updateSettings(patch)
      setCfg(updated)
      await refreshAiStatus()
      notify('Settings saved', 'success')
    } catch (e: any) {
      notify(e.message || 'Could not update settings', 'error')
    }
  }

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await api.createUser(newUser)
      setNewUser({ name: '', email: '', role: 'radiologist', department: 'radiology', qualification: '', registration_no: '' })
      await refreshUsers()
      notify('User added', 'success')
    } catch (err: any) {
      notify(err.message || 'Could not create user', 'error')
    }
  }

  const isAdmin = currentUser?.role === 'admin' || users.length <= 1

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-[#182633]">Settings & AI Model Configuration</h1>
          <p className="text-xs text-[#64748B]">
            Configure Demo vs Local AI inference (faster-whisper + Ollama), centre preferences, and user roles.
          </p>
        </div>
        <div className="inline-flex rounded border border-[#E3E8ED] bg-white p-0.5">
          {[
            { id: 'ai', label: 'AI Model Configuration' },
            { id: 'general', label: 'Centre & Preferences' },
            { id: 'users', label: 'Users & Audit' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id as any)
                setSearchParams({ tab: t.id })
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded ${tab === t.id ? 'bg-[#167B80] text-white' : 'text-[#64748B]'
                }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: AI MODEL CONFIGURATION */}
      {tab === 'ai' && aiStatus && cfg && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="card lg:col-span-7 p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E3E8ED] pb-2.5">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#167B80]" />
                <h2 className="text-sm font-semibold text-[#182633]">Runtime Mode & Local Open-Source Models</h2>
              </div>
              <button type="button" onClick={refreshAiStatus} className="btn-secondary text-xs">
                <RefreshCw className="w-3 h-3" /> Check Health
              </button>
            </div>

            {!isAdmin && (
              <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-xs text-amber-900">
                Only an Administrator profile can change AI mode or model settings.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={!isAdmin || !aiStatus.allow_mode_switch}
                onClick={() => saveSettings({ app_mode: 'demo' })}
                className={`p-3 rounded border text-left transition-colors ${aiStatus.app_mode === 'demo'
                    ? 'border-[#167B80] bg-[#E9F4F4]/60'
                    : 'border-[#E3E8ED] bg-white hover:bg-[#FAFBFD]'
                  }`}
              >
                <div className="text-xs font-semibold text-[#182633]">Demo Mode (Default)</div>
                <p className="text-[11px] text-[#64748B] mt-1">
                  Zero-dependency mode using synthetic data, sample transcripts, and deterministic rule structuring. Clearly labelled as simulated.
                </p>
              </button>
              <button
                type="button"
                disabled={!isAdmin || !aiStatus.allow_mode_switch}
                onClick={() => saveSettings({ app_mode: 'local_ai' })}
                className={`p-3 rounded border text-left transition-colors ${aiStatus.app_mode === 'local_ai'
                    ? 'border-[#167B80] bg-[#E9F4F4]/60'
                    : 'border-[#E3E8ED] bg-white hover:bg-[#FAFBFD]'
                  }`}
              >
                <div className="text-xs font-semibold text-[#182633]">Local AI Mode (Whisper + Ollama)</div>
                <p className="text-[11px] text-[#64748B] mt-1">
                  Runs real faster-whisper transcription and Ollama Qwen2.5 structuring locally. Errors are shown transparently without silent fallback.
                </p>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div>
                <label className="label">Whisper Model Size</label>
                <select
                  className="input text-xs"
                  disabled={!isAdmin}
                  value={cfg.ai.whisper_model}
                  onChange={(e) => setCfg({ ...cfg, ai: { ...cfg.ai, whisper_model: e.target.value } })}
                >
                  {aiStatus.whisper_models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Speech Language</label>
                <select
                  className="input text-xs"
                  disabled={!isAdmin}
                  value={cfg.ai.whisper_language}
                  onChange={(e) => setCfg({ ...cfg, ai: { ...cfg.ai, whisper_language: e.target.value } })}
                >
                  {aiStatus.languages.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Ollama Endpoint URL</label>
                <input
                  className="input text-xs"
                  disabled={!isAdmin}
                  value={cfg.ai.ollama_url}
                  onChange={(e) => setCfg({ ...cfg, ai: { ...cfg.ai, ollama_url: e.target.value } })}
                />
              </div>
              <div>
                <label className="label">Ollama Model</label>
                <input
                  className="input text-xs"
                  disabled={!isAdmin}
                  value={cfg.ai.ollama_model}
                  onChange={(e) => setCfg({ ...cfg, ai: { ...cfg.ai, ollama_model: e.target.value } })}
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button type="button" disabled={!isAdmin} onClick={() => saveSettings({ ai: cfg.ai })} className="btn-primary">
                <Save className="w-3.5 h-3.5" /> Save AI Settings
              </button>
            </div>
          </div>

          {/* Health Status Card */}
          <div className="card lg:col-span-5 p-4 space-y-3">
            <h2 className="text-sm font-semibold text-[#182633] border-b border-[#E3E8ED] pb-2">
              Component Health Status
            </h2>
            <div className="space-y-2.5 text-xs">
              <div className="p-2.5 rounded border border-[#E3E8ED] bg-[#FAFBFD] flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">Speech-to-Text (faster-whisper)</div>
                  <div className="text-[11px] text-[#64748B] mt-0.5">{aiStatus.whisper.message}</div>
                </div>
                {aiStatus.whisper.installed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
              </div>
              <div className="p-2.5 rounded border border-[#E3E8ED] bg-[#FAFBFD] flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">LLM Runtime (Ollama)</div>
                  <div className="text-[11px] text-[#64748B] mt-0.5">{aiStatus.ollama.message}</div>
                </div>
                {aiStatus.ollama.model_available ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
              </div>
              <div className="p-2.5 rounded border border-[#E3E8ED] bg-[#FAFBFD] flex items-center justify-between">
                <span className="font-semibold">Database Backend</span>
                <span className="font-mono text-[#426B8A]">{aiStatus.database}</span>
              </div>
              <div className="text-[11px] text-[#64748B]">
                Last health check: {new Date(aiStatus.checked_at).toLocaleTimeString()}
              </div>
            </div>

            <div className="p-3 rounded bg-[#F7F8FA] border border-[#E3E8ED] text-[11px] text-[#334155] space-y-1.5">
              <div className="font-semibold text-[#182633]">Enable Local AI (Optional)</div>
              <p>1. Install Ollama and pull the clinical structuring model:</p>
              <pre className="bg-white p-1.5 rounded border border-[#E3E8ED] overflow-x-auto">ollama pull qwen2.5:3b-instruct</pre>
              <p>2. Install optional Whisper dependency:</p>
              <pre className="bg-white p-1.5 rounded border border-[#E3E8ED] overflow-x-auto">pip install -r backend/requirements-ai.txt</pre>
              <p>3. Switch to Local AI Mode above.</p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: GENERAL SETTINGS */}
      {tab === 'general' && cfg && (
        <div className="card p-4 max-w-2xl space-y-3">
          <h2 className="text-sm font-semibold text-[#182633] border-b border-[#E3E8ED] pb-2">
            Diagnostic Centre & Report Formatting
          </h2>
          <VoiceInput
            inline
            label="Diagnostic Centre Name (shown on PDF header)"
            fieldHint="centre_name"
            disabled={!isAdmin}
            value={cfg.centre_name}
            onChange={(val) => setCfg({ ...cfg, centre_name: val })}
          />
          <VoiceInput
            inline
            label="PDF Footer Note"
            fieldHint="note"
            value={cfg.formatting?.footer_note || ''}
            onChange={(val) => setCfg({ ...cfg, formatting: { ...cfg.formatting, footer_note: val } })}
            placeholder="Dictate or type NABL / NABH accreditation note..."
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => saveSettings({ centre_name: cfg.centre_name, formatting: cfg.formatting })}
              className="btn-primary"
            >
              <Save className="w-3.5 h-3.5" /> Save Preferences
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: USER MANAGEMENT & AUDIT */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="card lg:col-span-7 overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E3E8ED] flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#167B80]" />
              <h2 className="text-sm font-semibold text-[#182633]">Users & Clinical Roles ({users.length})</h2>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8FA] text-[#64748B] border-b border-[#E3E8ED]">
                <tr>
                  <th className="px-3.5 py-2 font-medium">Name</th>
                  <th className="px-3.5 py-2 font-medium">Role</th>
                  <th className="px-3.5 py-2 font-medium">Department</th>
                  <th className="px-3.5 py-2 font-medium">Registration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E8ED]">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-3.5 py-2.5">
                      <div className="font-medium text-[#182633]">{u.name}</div>
                      <div className="text-[11px] text-[#64748B]">{u.email}</div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <StatusBadge status={u.role === 'admin' ? 'finalized' : 'radiology'} label={u.role} />
                    </td>
                    <td className="px-3.5 py-2.5 capitalize">{u.department}</td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#64748B]">{u.registration_no || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {isAdmin && (
              <form onSubmit={createUser} className="p-4 border-t border-[#E3E8ED] bg-[#FAFBFD] space-y-2.5">
                <div className="text-xs font-semibold text-[#182633] flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5 text-[#167B80]" /> Add User
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    className="input text-xs"
                    required
                    placeholder="Full Name"
                    value={newUser.name}
                    onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                  />
                  <input
                    className="input text-xs"
                    required
                    type="email"
                    placeholder="Email"
                    value={newUser.email}
                    onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  />
                  <select
                    className="input text-xs"
                    value={newUser.role}
                    onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                  >
                    <option value="radiologist">Radiologist</option>
                    <option value="pathologist">Pathologist</option>
                    <option value="attendant">Attendant</option>
                    <option value="admin">Admin</option>
                  </select>
                  <select
                    className="input text-xs"
                    value={newUser.department}
                    onChange={(e) => setNewUser({ ...newUser, department: e.target.value })}
                  >
                    <option value="radiology">Radiology</option>
                    <option value="pathology">Pathology</option>
                    <option value="administration">Administration</option>
                  </select>
                </div>
                <button type="submit" className="btn-primary text-xs">
                  Add User
                </button>
              </form>
            )}
          </div>

          <div className="card lg:col-span-5 overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E3E8ED] text-sm font-semibold text-[#182633]">
              Audit Trail (Latest 25 Events)
            </div>
            <div className="divide-y divide-[#E3E8ED] max-h-[500px] overflow-y-auto">
              {auditLogs.map((l) => (
                <div key={l.id} className="px-3.5 py-2 text-xs">
                  <div className="flex justify-between">
                    <span className="font-mono text-[11px] text-[#426B8A]">{l.action}</span>
                    <span className="text-[10px] text-[#64748B]">{new Date(l.created_at).toLocaleString()}</span>
                  </div>
                  <div className="text-[11px] text-[#334155]">
                    {l.user} {l.detail ? `— ${l.detail}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

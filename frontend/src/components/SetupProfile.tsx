import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Stethoscope, User as UserIcon, UserPlus } from 'lucide-react'
import { api } from '../api'
import { useApp } from '../context/AppContext'
import { VoiceInput } from './VoiceInput'

export function SetupProfile() {
  const navigate = useNavigate()
  const { users, refreshUsers, setCurrentUser, notify } = useApp()
  const activeUsers = users.filter((u) => u.active)
  const [mode, setMode] = useState<'existing' | 'new'>(activeUsers.length > 0 ? 'existing' : 'new')

  const [form, setForm] = useState({
    centre_name: '',
    name: '',
    role: 'radiologist' as 'radiologist' | 'pathologist' | 'admin' | 'attendant',
    department: 'radiology' as 'radiology' | 'pathology' | 'administration',
    qualification: '',
    registration_no: '',
  })
  const [busy, setBusy] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) return
    setBusy(true)
    try {
      const created = await api.bootstrapUser(form)
      setCurrentUser(created)
      await refreshUsers()
      notify(`Signed in as ${created.name}.`, 'success')
      navigate('/')
    } catch (err: any) {
      notify(err?.message || 'Could not create clinician profile', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-4">
      <div className="card w-full max-w-md p-6 space-y-5 shadow-sm">
        <div className="flex items-center gap-3 border-b border-[#E3E8ED] pb-4">
          <div className="w-10 h-10 rounded bg-[#167B80] flex items-center justify-center text-white shrink-0">
            <Stethoscope className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-[#182633]">
              {activeUsers.length > 0 ? 'Sign In to ClinScribe AI' : 'Set Up ClinScribe AI'}
            </h1>
            <p className="text-xs text-[#64748B]">
              {activeUsers.length > 0
                ? 'Select an existing clinician profile or register a new user.'
                : 'Create your clinician profile to begin.'}
            </p>
          </div>
        </div>

        {activeUsers.length > 0 && (
          <div className="grid grid-cols-2 gap-1 bg-[#F7F8FA] p-1 rounded border border-[#E3E8ED] text-xs">
            <button
              type="button"
              onClick={() => setMode('existing')}
              className={`py-1.5 rounded font-medium ${
                mode === 'existing' ? 'bg-white text-[#167B80] shadow-sm' : 'text-[#64748B]'
              }`}
            >
              Existing Profiles ({activeUsers.length})
            </button>
            <button
              type="button"
              onClick={() => setMode('new')}
              className={`py-1.5 rounded font-medium inline-flex items-center justify-center gap-1 ${
                mode === 'new' ? 'bg-white text-[#167B80] shadow-sm' : 'text-[#64748B]'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" /> New User
            </button>
          </div>
        )}

        {mode === 'existing' && activeUsers.length > 0 ? (
          <div className="space-y-2">
            {activeUsers.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  setCurrentUser(u)
                  notify(`Signed in as ${u.name}`, 'success')
                  navigate('/')
                }}
                className="w-full p-3 rounded border border-[#E3E8ED] bg-white hover:border-[#167B80] hover:bg-[#E9F4F4]/40 flex items-center justify-between text-left transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-[#E9F4F4] text-[#116165] flex items-center justify-center">
                    <UserIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-[#182633]">{u.name}</div>
                    <div className="text-[11px] text-[#64748B] capitalize">
                      {u.role} · {u.department}
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#167B80]" />
              </button>
            ))}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <VoiceInput
              inline
              required
              label="Your Full Name"
              fieldHint="name"
              placeholder="Type or dictate your name (e.g. Dr. Prasad Kumar)"
              value={form.name}
              onChange={(val) => setForm({ ...form, name: val })}
            />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Role *</label>
                <select
                  className="input text-xs"
                  value={form.role}
                  onChange={(e) => {
                    const role = e.target.value as any
                    const dept =
                      role === 'pathologist' ? 'pathology' : role === 'admin' ? 'administration' : 'radiology'
                    setForm({ ...form, role, department: dept })
                  }}
                >
                  <option value="radiologist">Radiologist</option>
                  <option value="pathologist">Pathologist</option>
                  <option value="admin">Administrator</option>
                  <option value="attendant">Attendant</option>
                </select>
              </div>
              <div>
                <label className="label">Department</label>
                <select
                  className="input text-xs"
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value as any })}
                >
                  <option value="radiology">Radiology</option>
                  <option value="pathology">Pathology</option>
                  <option value="administration">Administration</option>
                </select>
              </div>
            </div>

            {activeUsers.length === 0 && (
              <VoiceInput
                inline
                label="Diagnostic Centre / Hospital Name"
                fieldHint="centre_name"
                placeholder="Shown on exported PDF report headers"
                value={form.centre_name}
                onChange={(val) => setForm({ ...form, centre_name: val })}
              />
            )}

            <div className="grid grid-cols-2 gap-3">
              <VoiceInput
                inline
                label="Qualification (optional)"
                fieldHint="qualification"
                placeholder="e.g. MD Radiodiagnosis"
                value={form.qualification}
                onChange={(val) => setForm({ ...form, qualification: val })}
              />
              <VoiceInput
                inline
                label="Medical Reg. No. (optional)"
                fieldHint="registration_no"
                placeholder="e.g. MCI-12345"
                value={form.registration_no}
                onChange={(val) => setForm({ ...form, registration_no: val })}
              />
            </div>

            <button type="submit" disabled={busy || !form.name.trim()} className="btn-primary w-full py-2 text-xs">
              {busy ? 'Creating profile...' : 'Create Profile & Sign In'} <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

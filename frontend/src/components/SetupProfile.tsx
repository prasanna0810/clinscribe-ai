import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Stethoscope } from 'lucide-react'
import { api } from '../api'
import { useApp } from '../context/AppContext'
import { VoiceInput } from './VoiceInput'

export function SetupProfile() {
  const navigate = useNavigate()
  const { refreshUsers, setCurrentUser, notify } = useApp()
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
      notify(`Welcome, ${created.name}. Your workstation is ready.`, 'success')
      navigate('/')
    } catch (err: any) {
      notify(err?.message || 'Setup failed', 'error')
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
            <h1 className="text-base font-semibold text-[#182633]">Set Up ClinScribe AI</h1>
            <p className="text-xs text-[#64748B]">
              Create your clinician profile to begin. No sample data or placeholder doctors are preloaded.
            </p>
          </div>
        </div>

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

          <VoiceInput
            inline
            label="Diagnostic Centre / Hospital Name"
            fieldHint="centre_name"
            placeholder="Shown on exported PDF report headers"
            value={form.centre_name}
            onChange={(val) => setForm({ ...form, centre_name: val })}
          />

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
            {busy ? 'Setting up...' : 'Enter Workstation'} <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </div>
  )
}

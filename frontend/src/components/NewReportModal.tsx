import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, X } from 'lucide-react'
import { api } from '../api'
import { useApp } from '../context/AppContext'
import type { Patient, Template } from '../types'
import { VoiceInput } from './VoiceInput'
import { VoicePatientCapture } from './VoicePatientCapture'

interface NewReportModalProps {
  open: boolean
  onClose: () => void
}

export function NewReportModal({ open, onClose }: NewReportModalProps) {
  const navigate = useNavigate()
  const { notify } = useApp()

  const [patients, setPatients] = useState<Patient[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [patientMode, setPatientMode] = useState<'new' | 'existing'>('new')
  const [selectedPatientId, setSelectedPatientId] = useState<string>('')

  const [newPatient, setNewPatient] = useState({
    name: '',
    age: '',
    sex: 'Male',
    referring_clinician: '',
    clinical_history: '',
  })

  const [dept, setDept] = useState<'radiology' | 'pathology'>('radiology')
  const [templateKey, setTemplateKey] = useState('ct_chest')
  const [description, setDescription] = useState('CT Chest')
  const [priority, setPriority] = useState<'routine' | 'urgent' | 'stat'>('routine')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    api.listPatients().then((list) => {
      setPatients(list)
      if (list.length > 0 && !selectedPatientId) {
        setSelectedPatientId(String(list[0].id))
      }
      setPatientMode(list.length > 0 ? 'existing' : 'new')
    })
    api.listTemplates().then((tpls) => {
      setTemplates(tpls)
      const first = tpls.find((t) => t.department === 'radiology')
      if (first) {
        setTemplateKey(first.key)
        setDescription(first.name)
      }
    })
  }, [open])

  if (!open) return null

  const deptTemplates = templates.filter((t) => t.department === dept)

  const handleDeptChange = (nextDept: 'radiology' | 'pathology') => {
    setDept(nextDept)
    const first = templates.find((t) => t.department === nextDept)
    if (first) {
      setTemplateKey(first.key)
      setDescription(first.name)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      let patientId = Number(selectedPatientId)
      if (patientMode === 'new') {
        const created = await api.createPatient({
          ...newPatient,
          age: Number(newPatient.age),
          force: true,
        })
        patientId = created.id
      }
      const tpl = templates.find((t) => t.key === templateKey)
      const createdCase = await api.createCase({
        patient_id: patientId,
        department: dept,
        modality: tpl?.modality || (dept === 'radiology' ? 'CT' : 'Histopathology'),
        template_key: templateKey,
        description: description.trim() || tpl?.name || 'Clinical Report',
        clinical_indication: newPatient.clinical_history,
        referring_clinician: newPatient.referring_clinician,
        priority,
      })
      const report = await api.openReport(createdCase.id)
      onClose()
      navigate(`/studio/${report.id}`)
    } catch (err: any) {
      notify(err?.message || 'Could not start new report', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="card w-full max-w-lg p-5 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#E3E8ED] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#182633]">Start New Clinical Report</h2>
            <p className="text-[11px] text-[#64748B]">Step 1 of 4 — Select or register a patient and choose the study.</p>
          </div>
          <button type="button" onClick={onClose} className="text-[#64748B] hover:text-[#182633]">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Patient section */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#182633]">1. Patient</span>
            {patients.length > 0 && (
              <div className="inline-flex rounded border border-[#E3E8ED] bg-[#F7F8FA] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setPatientMode('existing')}
                  className={`px-2 py-0.5 rounded font-medium ${
                    patientMode === 'existing' ? 'bg-white text-[#167B80] shadow-sm' : 'text-[#64748B]'
                  }`}
                >
                  Existing ({patients.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPatientMode('new')}
                  className={`px-2 py-0.5 rounded font-medium ${
                    patientMode === 'new' ? 'bg-white text-[#167B80] shadow-sm' : 'text-[#64748B]'
                  }`}
                >
                  + New Patient
                </button>
              </div>
            )}
          </div>

          {patientMode === 'existing' && patients.length > 0 ? (
            <select
              className="input text-xs"
              value={selectedPatientId}
              onChange={(e) => setSelectedPatientId(e.target.value)}
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.mrn}) — {p.age}Y / {p.sex}
                </option>
              ))}
            </select>
          ) : (
            <div className="space-y-2.5">
              <VoicePatientCapture
                onExtracted={(fields) =>
                  setNewPatient((prev) => ({
                    ...prev,
                    name: fields.name || prev.name,
                    age: fields.age != null ? String(fields.age) : prev.age,
                    sex: fields.sex || prev.sex,
                    referring_clinician: fields.referring_clinician || prev.referring_clinician,
                    clinical_history: fields.clinical_history || prev.clinical_history,
                  }))
                }
              />
              <div className="grid grid-cols-2 gap-2.5 bg-[#FAFBFD] p-3 rounded border border-[#E3E8ED]">
                <div className="col-span-2">
                  <label className="label">Patient Full Name *</label>
                  <input
                    className="input text-xs"
                    required
                    placeholder="Enter patient name"
                    value={newPatient.name}
                    onChange={(e) => setNewPatient({ ...newPatient, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label">Age (Years) *</label>
                  <input
                    type="number"
                    min={0}
                    max={125}
                    required
                    className="input text-xs"
                    value={newPatient.age}
                    onChange={(e) => setNewPatient({ ...newPatient, age: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label">Sex *</label>
                  <select
                    className="input text-xs"
                    value={newPatient.sex}
                    onChange={(e) => setNewPatient({ ...newPatient, sex: e.target.value })}
                  >
                    <option>Male</option>
                    <option>Female</option>
                    <option>Other</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="label">Clinical History / Indication (optional)</label>
                  <input
                    className="input text-xs"
                    placeholder="Clinical history (auto-filled from voice or typed)"
                    value={newPatient.clinical_history}
                    onChange={(e) => setNewPatient({ ...newPatient, clinical_history: e.target.value })}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Study / Template section */}
        <div className="space-y-3 border-t border-[#E3E8ED] pt-3">
          <span className="text-xs font-semibold text-[#182633]">2. Department & Study</span>
          <div className="grid grid-cols-2 gap-2">
            {(['radiology', 'pathology'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDeptChange(d)}
                className={`py-2 px-3 rounded border text-xs font-medium capitalize transition-colors ${
                  dept === d
                    ? 'border-[#167B80] bg-[#E9F4F4] text-[#116165]'
                    : 'border-[#E3E8ED] bg-white text-[#64748B] hover:bg-[#FAFBFD]'
                }`}
              >
                {d}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="label">Report Template *</label>
              <select
                className="input text-xs"
                value={templateKey}
                onChange={(e) => {
                  setTemplateKey(e.target.value)
                  const t = deptTemplates.find((x) => x.key === e.target.value)
                  if (t) setDescription(t.name)
                }}
              >
                {deptTemplates.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.name} ({t.modality})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Priority</label>
              <select
                className="input text-xs"
                value={priority}
                onChange={(e) => setPriority(e.target.value as any)}
              >
                <option value="routine">Routine</option>
                <option value="urgent">Urgent</option>
                <option value="stat">STAT</option>
              </select>
            </div>
            <div className="col-span-2">
              <VoiceInput
                inline
                required
                label="Study / Specimen Description"
                fieldHint="description"
                value={description}
                onChange={(val) => setDescription(val)}
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[#E3E8ED]">
          <button type="button" onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn-primary">
            {busy ? 'Opening Studio...' : 'Open Reporting Studio'} <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </form>
    </div>
  )
}

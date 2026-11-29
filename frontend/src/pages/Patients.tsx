import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Edit3, FilePlus2, Mic, Plus, Search, UserPlus, X } from 'lucide-react'
import { api, ApiError } from '../api'
import { StatusBadge } from '../components/StatusBadge'
import { VoiceInput } from '../components/VoiceInput'
import { VoicePatientCapture } from '../components/VoicePatientCapture'
import { useApp } from '../context/AppContext'
import type { Patient, Template } from '../types'

const MODALITIES: Record<'radiology' | 'pathology', string[]> = {
  radiology: ['CT', 'MRI', 'US', 'XR'],
  pathology: ['Histopathology', 'Biopsy', 'Cytology'],
}

export function Patients() {
  const { department, notify } = useApp()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const [q, setQ] = useState(searchParams.get('q') || '')
  const [deptFilter, setDeptFilter] = useState(department || '')
  const [patients, setPatients] = useState<Patient[]>([])
  const [selected, setSelected] = useState<Patient | null>(null)
  const [templates, setTemplates] = useState<Template[]>([])
  const [loading, setLoading] = useState(true)

  // Modals
  const [showRegister, setShowRegister] = useState(searchParams.get('new') === '1')
  const [showNewCase, setShowNewCase] = useState(searchParams.get('newCase') === '1')
  const [editingProfile, setEditingProfile] = useState(false)

  // Register form
  const [regForm, setRegForm] = useState({
    name: '',
    age: '',
    sex: 'Male',
    dob: '',
    phone: '',
    address: '',
    referring_clinician: '',
    clinical_history: '',
  })
  const [duplicateWarning, setDuplicateWarning] = useState<string>('')

  // Edit profile form
  const [editForm, setEditForm] = useState<any>({})
  const [confirmIdentity, setConfirmIdentity] = useState(false)

  // New Case form
  const [caseForm, setCaseForm] = useState({
    department: 'radiology' as 'radiology' | 'pathology',
    modality: 'CT',
    template_key: 'ct_chest',
    description: 'CT Chest with Contrast',
    clinical_indication: '',
    referring_clinician: '',
    priority: 'routine' as 'routine' | 'urgent' | 'stat',
  })

  const loadPatients = useCallback(async () => {
    setLoading(true)
    try {
      const list = await api.listPatients({ q, department: deptFilter })
      setPatients(list)
      if (list.length > 0 && !selected) {
        const detail = await api.getPatient(list[0].id)
        setSelected(detail)
      }
    } catch (e: any) {
      notify(e.message || 'Failed to load patients', 'error')
    } finally {
      setLoading(false)
    }
  }, [q, deptFilter, notify])

  useEffect(() => {
    setDeptFilter(department || '')
  }, [department])

  useEffect(() => {
    const paramQ = searchParams.get('q')
    if (paramQ !== null && paramQ !== q) setQ(paramQ)
    if (searchParams.get('new') === '1') setShowRegister(true)
    if (searchParams.get('newCase') === '1') setShowNewCase(true)
  }, [searchParams])

  useEffect(() => {
    loadPatients()
  }, [loadPatients])

  useEffect(() => {
    api.listTemplates().then(setTemplates).catch(() => {})
  }, [])

  const selectPatient = async (id: number) => {
    try {
      const detail = await api.getPatient(id)
      setSelected(detail)
      setEditingProfile(false)
    } catch (e: any) {
      notify(e.message, 'error')
    }
  }

  const submitRegister = async (force = false) => {
    try {
      const created = await api.createPatient({
        ...regForm,
        age: Number(regForm.age),
        force,
      })
      notify(`Registered ${created.name} (${created.mrn})`, 'success')
      setShowRegister(false)
      setDuplicateWarning('')
      setRegForm({
        name: '',
        age: '',
        sex: 'Male',
        dob: '',
        phone: '',
        address: '',
        referring_clinician: '',
        clinical_history: '',
      })
      setSearchParams({})
      await loadPatients()
      setSelected(created)
    } catch (e: any) {
      if (e instanceof ApiError && e.status === 409) {
        setDuplicateWarning(e.message)
      } else {
        notify(e.message || 'Could not register patient', 'error')
      }
    }
  }

  const startEditProfile = () => {
    if (!selected) return
    setEditForm({
      name: selected.name,
      age: selected.age,
      sex: selected.sex,
      dob: selected.dob,
      phone: selected.phone,
      address: selected.address,
      referring_clinician: selected.referring_clinician,
      clinical_history: selected.clinical_history,
    })
    setConfirmIdentity(false)
    setEditingProfile(true)
  }

  const saveProfile = async () => {
    if (!selected) return
    try {
      const updated = await api.updatePatient(selected.id, {
        ...editForm,
        age: Number(editForm.age),
        confirm_identity_change: confirmIdentity,
      })
      setSelected(updated)
      setEditingProfile(false)
      notify('Patient record updated', 'success')
      loadPatients()
    } catch (e: any) {
      notify(e.message || 'Update failed', 'error')
    }
  }

  const openNewCaseModal = () => {
    if (!selected) return
    setCaseForm((f) => ({
      ...f,
      clinical_indication: selected.clinical_history || '',
      referring_clinician: selected.referring_clinician || '',
    }))
    setShowNewCase(true)
  }

  const handleCaseDeptChange = (dept: 'radiology' | 'pathology') => {
    const deptTpls = templates.filter((t) => t.department === dept)
    const first = deptTpls[0]
    setCaseForm((f) => ({
      ...f,
      department: dept,
      modality: first?.modality || MODALITIES[dept][0],
      template_key: first?.key || (dept === 'radiology' ? 'ct_chest' : 'histopathology'),
      description: first?.name || '',
    }))
  }

  const submitNewCase = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected) return
    try {
      const createdCase = await api.createCase({ ...caseForm, patient_id: selected.id })
      const rep = await api.openReport(createdCase.id)
      notify(`Case ${createdCase.accession} created — opening Reporting Studio`, 'success')
      setShowNewCase(false)
      navigate(`/studio/${rep.id}`)
    } catch (err: any) {
      notify(err.message || 'Could not create case', 'error')
    }
  }

  const openCaseInStudio = async (caseId: number, reportId?: number) => {
    if (reportId) {
      navigate(`/studio/${reportId}`)
      return
    }
    const rep = await api.openReport(caseId)
    navigate(`/studio/${rep.id}`)
  }

  const deptTemplates = templates.filter((t) => t.department === caseForm.department)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-[#182633]">Patient Registry & Case Profiles</h1>
          <p className="text-xs text-[#64748B]">
            Search synthetic patients, review demographics and examination history, or create a new reporting case.
          </p>
        </div>
        <button type="button" onClick={() => setShowRegister(true)} className="btn-primary">
          <UserPlus className="w-3.5 h-3.5" /> Register Patient
        </button>
      </div>

      {/* Filters */}
      <div className="card p-3 flex flex-wrap items-center gap-2.5">
        <div className="flex-1 min-w-[240px]">
          <VoiceInput
            inline
            fieldHint="search"
            value={q}
            onChange={(val) => setQ(val)}
            placeholder="Search or dictate patient name, MRN, or phone..."
          />
        </div>
        <select
          className="input text-xs w-auto"
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
        >
          <option value="">All Departments</option>
          <option value="radiology">Radiology</option>
          <option value="pathology">Pathology</option>
        </select>
        {(q || deptFilter) && (
          <button
            type="button"
            onClick={() => {
              setQ('')
              setDeptFilter('')
              setSearchParams({})
            }}
            className="btn-secondary text-xs"
          >
            Clear
          </button>
        )}
      </div>

      {/* Split view: Left Table + Right Patient Profile */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="card xl:col-span-7 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#E3E8ED] flex items-center justify-between text-xs">
            <span className="font-semibold text-[#182633]">Registered Patients ({patients.length})</span>
            {loading && <span className="text-[#64748B]">Refreshing...</span>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8FA] text-[#64748B] border-b border-[#E3E8ED]">
                <tr>
                  <th className="px-3.5 py-2 font-medium">MRN</th>
                  <th className="px-3.5 py-2 font-medium">Patient</th>
                  <th className="px-3.5 py-2 font-medium">Demographics</th>
                  <th className="px-3.5 py-2 font-medium">Departments</th>
                  <th className="px-3.5 py-2 font-medium text-right">Cases</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E8ED]">
                {patients.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => selectPatient(p.id)}
                    className={`cursor-pointer transition-colors ${
                      selected?.id === p.id ? 'bg-[#E9F4F4]/60' : 'hover:bg-[#FAFBFD]'
                    }`}
                  >
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#426B8A]">{p.mrn}</td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-medium text-[#182633]">{p.name}</div>
                      <div className="text-[11px] text-[#64748B]">{p.referring_clinician || '—'}</div>
                    </td>
                    <td className="px-3.5 py-2.5 text-[#334155]">
                      {p.age} Y · {p.sex}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {p.departments.length > 0 ? (
                          p.departments.map((d) => <StatusBadge key={d} status={d} />)
                        ) : (
                          <span className="text-[#94A3B8]">None</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-medium text-[#182633]">{p.case_count}</td>
                  </tr>
                ))}
                {patients.length === 0 && !loading && (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-[#64748B]">
                      No patients match the current search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Integrated Patient Profile & Case Details */}
        <div className="card xl:col-span-5 p-4 space-y-4">
          {!selected ? (
            <div className="text-xs text-[#64748B] py-12 text-center">Select a patient to view profile and cases.</div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2 border-b border-[#E3E8ED] pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-[#182633]">{selected.name}</h2>
                    <span className="font-mono text-xs text-[#426B8A] bg-[#F7F8FA] px-1.5 py-0.5 rounded border border-[#E3E8ED]">
                      {selected.mrn}
                    </span>
                  </div>
                  <div className="text-xs text-[#64748B] mt-0.5">
                    {selected.age} Years · {selected.sex} {selected.dob ? `· DOB ${selected.dob}` : ''}{' '}
                    {selected.phone ? `· ${selected.phone}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={startEditProfile} className="btn-secondary text-[11px]">
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                  <button type="button" onClick={openNewCaseModal} className="btn-primary text-[11px]">
                    <FilePlus2 className="w-3 h-3" /> New Case
                  </button>
                </div>
              </div>

              {editingProfile ? (
                <div className="space-y-2.5 bg-[#FAFBFD] p-3 rounded border border-[#E3E8ED]">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="label">Full Name</label>
                      <input
                        className="input text-xs"
                        value={editForm.name}
                        onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="label">Age</label>
                        <input
                          type="number"
                          className="input text-xs"
                          value={editForm.age}
                          onChange={(e) => setEditForm({ ...editForm, age: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="label">Sex</label>
                        <select
                          className="input text-xs"
                          value={editForm.sex}
                          onChange={(e) => setEditForm({ ...editForm, sex: e.target.value })}
                        >
                          <option>Male</option>
                          <option>Female</option>
                          <option>Other</option>
                        </select>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="label">Referring Clinician</label>
                      <input
                        className="input text-xs"
                        value={editForm.referring_clinician}
                        onChange={(e) => setEditForm({ ...editForm, referring_clinician: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="label">Phone</label>
                      <input
                        className="input text-xs"
                        value={editForm.phone}
                        onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                      />
                    </div>
                  </div>
                  <VoiceInput
                    label="Clinical History"
                    fieldHint="clinical_history"
                    value={editForm.clinical_history}
                    onChange={(val) => setEditForm({ ...editForm, clinical_history: val })}
                    rows={2}
                  />
                  <label className="flex items-center gap-2 text-[11px] text-[#334155]">
                    <input
                      type="checkbox"
                      checked={confirmIdentity}
                      onChange={(e) => setConfirmIdentity(e.target.checked)}
                    />
                    Confirm patient identity change (required if name/DOB/sex modified)
                  </label>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setEditingProfile(false)} className="btn-secondary">
                      Cancel
                    </button>
                    <button type="button" onClick={saveProfile} className="btn-primary">
                      Save Changes
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[#64748B]">Referring Clinician: </span>
                      <span className="font-medium text-[#182633]">{selected.referring_clinician || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[#64748B]">City / Address: </span>
                      <span className="font-medium text-[#182633]">{selected.address || '—'}</span>
                    </div>
                  </div>
                  <div className="bg-[#F7F8FA] p-2.5 rounded border border-[#E3E8ED]">
                    <div className="text-[11px] font-medium text-[#64748B] mb-0.5">Clinical History</div>
                    <p className="text-[#182633] leading-relaxed">{selected.clinical_history || 'Not recorded.'}</p>
                  </div>
                </div>
              )}

              {/* Examination & Report History */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-[#182633]">
                    Examinations & Reports ({selected.cases?.length || 0})
                  </h3>
                  <button type="button" onClick={openNewCaseModal} className="text-[11px] text-[#167B80] hover:underline">
                    + Add examination
                  </button>
                </div>
                <div className="space-y-2">
                  {(selected.cases || []).map((c) => (
                    <div
                      key={c.id}
                      className="p-2.5 rounded border border-[#E3E8ED] bg-white flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[11px] text-[#426B8A]">{c.accession}</span>
                          <StatusBadge status={c.department} />
                          <StatusBadge status={c.report?.status || c.status} label={c.report?.status_label} />
                        </div>
                        <div className="text-xs font-medium text-[#182633] mt-1 truncate">{c.description}</div>
                        <div className="text-[11px] text-[#64748B]">
                          {new Date(c.exam_date).toLocaleDateString()} · {c.modality}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openCaseInStudio(c.id, c.report?.id)}
                        className="btn-primary text-[11px] py-1 px-2 shrink-0"
                      >
                        <Mic className="w-3 h-3" /> {c.report ? 'Studio' : 'Dictate'}
                      </button>
                    </div>
                  ))}
                  {(!selected.cases || selected.cases.length === 0) && (
                    <div className="text-xs text-[#64748B] p-3 border border-dashed border-[#E3E8ED] rounded text-center">
                      No examinations yet. Click <strong>New Case</strong> to create a radiology or pathology study.
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Register Patient Modal */}
      {showRegister && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="card w-full max-w-lg p-5 space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E3E8ED] pb-2.5">
              <h2 className="text-sm font-semibold text-[#182633]">Register Synthetic Patient</h2>
              <button type="button" onClick={() => setShowRegister(false)} className="text-[#64748B]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <VoicePatientCapture
              onExtracted={(fields) =>
                setRegForm((prev) => ({
                  ...prev,
                  name: fields.name || prev.name,
                  age: fields.age != null ? String(fields.age) : prev.age,
                  sex: fields.sex || prev.sex,
                  dob: fields.dob || prev.dob,
                  phone: fields.phone || prev.phone,
                  referring_clinician: fields.referring_clinician || prev.referring_clinician,
                  address: fields.address || prev.address,
                  clinical_history: fields.clinical_history || prev.clinical_history,
                }))
              }
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="label">Full Name *</label>
                <input
                  className="input text-xs"
                  value={regForm.name}
                  onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                  placeholder="Patient full name"
                />
              </div>
              <div>
                <label className="label">Age (Years) *</label>
                <input
                  type="number"
                  min={0}
                  max={125}
                  className="input text-xs"
                  value={regForm.age}
                  onChange={(e) => setRegForm({ ...regForm, age: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Sex *</label>
                <select
                  className="input text-xs"
                  value={regForm.sex}
                  onChange={(e) => setRegForm({ ...regForm, sex: e.target.value })}
                >
                  <option>Male</option>
                  <option>Female</option>
                  <option>Other</option>
                </select>
              </div>
              <div>
                <label className="label">Date of Birth</label>
                <input
                  type="date"
                  className="input text-xs"
                  value={regForm.dob}
                  onChange={(e) => setRegForm({ ...regForm, dob: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Phone</label>
                <input
                  className="input text-xs"
                  value={regForm.phone}
                  onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                  placeholder="+91-..."
                />
              </div>
              <div>
                <label className="label">Referring Clinician</label>
                <input
                  className="input text-xs"
                  value={regForm.referring_clinician}
                  onChange={(e) => setRegForm({ ...regForm, referring_clinician: e.target.value })}
                  placeholder="Dr. ..."
                />
              </div>
              <div>
                <label className="label">City / Address</label>
                <input
                  className="input text-xs"
                  value={regForm.address}
                  onChange={(e) => setRegForm({ ...regForm, address: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="label">Clinical History</label>
              <textarea
                className="input text-xs leading-relaxed"
                rows={3}
                value={regForm.clinical_history}
                onChange={(e) => setRegForm({ ...regForm, clinical_history: e.target.value })}
                placeholder="Clinical history (auto-filled from voice recording or typed manually)..."
              />
            </div>

            {duplicateWarning && (
              <div className="p-2.5 rounded border border-amber-200 bg-amber-50 text-xs text-amber-900 space-y-2">
                <div>{duplicateWarning}</div>
                <button type="button" onClick={() => submitRegister(true)} className="btn-secondary text-[11px]">
                  Register Anyway
                </button>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E3E8ED]">
              <button type="button" onClick={() => setShowRegister(false)} className="btn-secondary">
                Cancel
              </button>
              <button
                type="button"
                disabled={!regForm.name.trim() || !regForm.age}
                onClick={() => submitRegister(false)}
                className="btn-primary"
              >
                <Plus className="w-3.5 h-3.5" /> Register Patient
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Case Modal */}
      {showNewCase && selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={submitNewCase} className="card w-full max-w-lg p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-[#E3E8ED] pb-2.5">
              <h2 className="text-sm font-semibold text-[#182633]">
                New Examination — {selected.name} ({selected.mrn})
              </h2>
              <button type="button" onClick={() => setShowNewCase(false)} className="text-[#64748B]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Department *</label>
                <select
                  className="input text-xs"
                  value={caseForm.department}
                  onChange={(e) => handleCaseDeptChange(e.target.value as 'radiology' | 'pathology')}
                >
                  <option value="radiology">Radiology</option>
                  <option value="pathology">Pathology</option>
                </select>
              </div>
              <div>
                <label className="label">Template *</label>
                <select
                  className="input text-xs"
                  value={caseForm.template_key}
                  onChange={(e) => {
                    const tpl = deptTemplates.find((t) => t.key === e.target.value)
                    setCaseForm((f) => ({
                      ...f,
                      template_key: e.target.value,
                      modality: tpl?.modality || f.modality,
                      description: tpl?.name || f.description,
                    }))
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
                <label className="label">Examination / Specimen Title *</label>
                <input
                  className="input text-xs"
                  required
                  value={caseForm.description}
                  onChange={(e) => setCaseForm({ ...caseForm, description: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Priority</label>
                <select
                  className="input text-xs"
                  value={caseForm.priority}
                  onChange={(e) => setCaseForm({ ...caseForm, priority: e.target.value as any })}
                >
                  <option value="routine">Routine</option>
                  <option value="urgent">Urgent</option>
                  <option value="stat">STAT</option>
                </select>
              </div>
            </div>
            <VoiceInput
              label="Clinical Indication"
              fieldHint="clinical_indication"
              value={caseForm.clinical_indication}
              onChange={(val) => setCaseForm({ ...caseForm, clinical_indication: val })}
              rows={2}
            />
            <div className="flex justify-end gap-2 pt-2 border-t border-[#E3E8ED]">
              <button type="button" onClick={() => setShowNewCase(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Create Case & Open Studio
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

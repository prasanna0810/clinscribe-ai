import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  FileSearch,
  History,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react'
import { api } from '../api'
import { StatusBadge } from '../components/StatusBadge'
import { VoiceInput } from '../components/VoiceInput'
import { useApp } from '../context/AppContext'
import type { ReportDetail, ReportListItem } from '../types'

const CHECKLIST_ITEMS = [
  { key: 'patient_identity', label: 'Verified patient name, MRN, age/sex and examination details' },
  { key: 'transcript_reviewed', label: 'Reviewed original dictation / transcript accuracy' },
  { key: 'sections_reviewed', label: 'Verified all structured report sections and measurements' },
  { key: 'warnings_addressed', label: 'Resolved or justified all validation warnings' },
]

export function ApprovalReports() {
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { currentUser, users, department, notify } = useApp()

  const [tab, setTab] = useState<'pending' | 'archive'>(
    searchParams.get('tab') === 'archive' ? 'archive' : 'pending'
  )
  const [q, setQ] = useState(searchParams.get('q') || '')
  const [statusFilter, setStatusFilter] = useState('')
  const [items, setItems] = useState<ReportListItem[]>([])
  const [selected, setSelected] = useState<ReportDetail | null>(null)
  const [checklist, setChecklist] = useState<Record<string, boolean>>({})
  const [confirmSign, setConfirmSign] = useState(false)
  const [comment, setComment] = useState('')
  const [reviseReason, setReviseReason] = useState('')
  const [showRevise, setShowRevise] = useState(false)
  const [busy, setBusy] = useState(false)

  const loadList = useCallback(async () => {
    try {
      const status =
        tab === 'pending' ? 'awaiting_review,changes_requested' : statusFilter || 'approved,finalized,draft,awaiting_review'
      const list = await api.listReports({ status, department, q })
      setItems(list)
      const wantedId = Number(searchParams.get('selected') || '0')
      const target = list.find((r) => r.id === wantedId) || list[0]
      if (target) {
        const detail = await api.getReport(target.id)
        setSelected(detail)
      } else {
        setSelected(null)
      }
    } catch (e: any) {
      notify(e.message || 'Could not load reports', 'error')
    }
  }, [tab, department, q, statusFilter, searchParams, notify])

  useEffect(() => {
    const t = searchParams.get('tab')
    if (t === 'pending' || t === 'archive') setTab(t)
    const sq = searchParams.get('q')
    if (sq !== null && sq !== q) setQ(sq)
  }, [searchParams])

  useEffect(() => {
    loadList()
  }, [loadList])

  const selectReport = async (id: number) => {
    try {
      const detail = await api.getReport(id)
      setSelected(detail)
      setChecklist({})
      setConfirmSign(false)
      setComment('')
      setShowRevise(false)
    } catch (e: any) {
      notify(e.message, 'error')
    }
  }

  const handleApprove = async () => {
    if (!selected) return
    setBusy(true)
    try {
      const updated = await api.approveReport(selected.id, {
        confirm: confirmSign,
        checklist,
        comment,
      })
      setSelected(updated)
      notify('Report approved by specialist', 'success')
      loadList()
    } catch (e: any) {
      notify(e.message || 'Approval blocked', 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleFinalize = async () => {
    if (!selected) return
    setBusy(true)
    try {
      const updated = await api.finalizeReport(selected.id)
      setSelected(updated)
      notify('Report finalized and locked. PDF is ready for download.', 'success')
      loadList()
    } catch (e: any) {
      notify(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleRequestChanges = async () => {
    if (!selected) return
    setBusy(true)
    try {
      const updated = await api.requestChanges(selected.id, comment || 'Please review findings and re-submit.')
      setSelected(updated)
      notify('Returned for changes', 'info')
      loadList()
    } catch (e: any) {
      notify(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleRevise = async () => {
    if (!selected || reviseReason.trim().length < 5) {
      notify('Enter a brief reason for creating a formal revision (at least 5 characters).', 'warning')
      return
    }
    try {
      const updated = await api.reviseReport(selected.id, reviseReason.trim())
      notify(`Created revision v${updated.version} — opening Reporting Studio`, 'success')
      navigate(`/studio/${updated.id}`)
    } catch (e: any) {
      notify(e.message, 'error')
    }
  }

  const requiredRole = selected?.case.department === 'pathology' ? 'pathologist' : 'radiologist'
  const canSign =
    currentUser?.role === requiredRole ||
    (users.length === 1 && ['radiologist', 'pathologist', 'admin'].includes(currentUser?.role || ''))
  const openBlocking = selected
    ? selected.issues.filter((i) => i.status === 'open' && (i.severity === 'critical' || i.severity === 'warning')).length
    : 0
  const allChecked = CHECKLIST_ITEMS.every((c) => checklist[c.key])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-[#182633]">Approval & Report Archive</h1>
          <p className="text-xs text-[#64748B]">
            Mandatory specialist sign-off workflow, version history, and downloadable clinical PDFs.
          </p>
        </div>
        <div className="inline-flex rounded border border-[#E3E8ED] bg-white p-0.5">
          <button
            type="button"
            onClick={() => {
              setTab('pending')
              setSearchParams({ tab: 'pending' })
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded ${tab === 'pending' ? 'bg-[#167B80] text-white' : 'text-[#64748B]'
              }`}
          >
            Pending Approvals
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('archive')
              setSearchParams({ tab: 'archive' })
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded ${tab === 'archive' ? 'bg-[#167B80] text-white' : 'text-[#64748B]'
              }`}
          >
            Report Archive
          </button>
        </div>
      </div>

      {/* Search & filters */}
      <div className="card p-3 flex flex-wrap items-center gap-2.5">
        <div className="flex-1 min-w-[240px]">
          <VoiceInput
            inline
            fieldHint="search"
            value={q}
            onChange={(val) => setQ(val)}
            placeholder="Search or dictate patient name, MRN, accession, or study..."
          />
        </div>
        {tab === 'archive' && (
          <select className="input text-xs w-auto" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="finalized">Finalized</option>
            <option value="approved">Approved</option>
            <option value="awaiting_review">Awaiting Review</option>
            <option value="draft">Draft</option>
          </select>
        )}
      </div>

      {/* Split view */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left: Report List */}
        <div className="card xl:col-span-5 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#E3E8ED] text-xs font-semibold text-[#182633]">
            {tab === 'pending' ? `Awaiting Specialist Sign-Off (${items.length})` : `Reports (${items.length})`}
          </div>
          <div className="divide-y divide-[#E3E8ED] max-h-[680px] overflow-y-auto">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => selectReport(item.id)}
                className={`w-full text-left p-3.5 transition-colors ${selected?.id === item.id ? 'bg-[#E9F4F4]/60 border-l-2 border-l-[#167B80]' : 'hover:bg-[#FAFBFD]'
                  }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#182633]">{item.case.patient?.name}</span>
                  <StatusBadge status={item.status} label={item.status_label} />
                </div>
                <div className="text-[11px] text-[#64748B] mt-0.5">
                  <span className="font-mono text-[#426B8A]">{item.case.accession}</span> · {item.case.description}
                </div>
                <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                  <StatusBadge status={item.case.department} />
                  <span className="text-[10px] text-[#64748B]">v{item.version}</span>
                  {item.critical_issues > 0 && (
                    <span className="badge bg-red-50 text-red-700 border-red-200 text-[10px]">
                      {item.critical_issues} critical
                    </span>
                  )}
                  {item.open_issues > 0 && item.critical_issues === 0 && (
                    <span className="badge bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                      {item.open_issues} warnings
                    </span>
                  )}
                </div>
              </button>
            ))}
            {items.length === 0 && (
              <div className="p-6 text-xs text-[#64748B] text-center">No reports in this view.</div>
            )}
          </div>
        </div>

        {/* Right: Report Preview, Approval Checklist & PDF */}
        <div className="card xl:col-span-7 p-4 space-y-4">
          {!selected ? (
            <div className="p-12 text-center text-xs text-[#64748B]">Select a report to inspect, approve, or export PDF.</div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E3E8ED] pb-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-semibold text-[#182633]">{selected.case.description}</h2>
                    <StatusBadge status={selected.status} label={selected.status_label} />
                    <span className="text-xs text-[#64748B]">v{selected.version}</span>
                  </div>
                  <div className="text-xs text-[#64748B] mt-0.5">
                    {selected.patient.name} ({selected.patient.mrn}) · {selected.patient.age}Y/{selected.patient.sex} ·{' '}
                    <span className="font-mono">{selected.case.accession}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/review/${selected.id}`)}
                    className="btn-secondary"
                  >
                    <FileSearch className="w-3.5 h-3.5" /> Review & Edit
                  </button>
                  <a href={api.pdfUrl(selected.id)} target="_blank" rel="noreferrer" className="btn-primary">
                    <Download className="w-3.5 h-3.5" />
                    {selected.status === 'approved' || selected.status === 'finalized' ? 'Download Final PDF' : 'Draft PDF'}
                  </a>
                </div>
              </div>

              {/* Clinical document preview */}
              <div className="bg-[#FAFBFD] border border-[#E3E8ED] rounded p-4 space-y-3 text-xs">
                {selected.sections
                  .filter((s) => s.content.trim())
                  .map((s) => (
                    <div key={s.key}>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-[#167B80]">{s.title}</div>
                      <p className="text-[#182633] mt-0.5 leading-relaxed whitespace-pre-wrap">{s.content}</p>
                    </div>
                  ))}
              </div>

              {/* Approval Action Panel */}
              {selected.status === 'awaiting_review' && (
                <div className="border border-[#E3E8ED] rounded p-4 space-y-3 bg-white">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#182633]">
                    <ShieldCheck className="w-4 h-4 text-[#167B80]" />
                    Specialist Approval & Sign-Off
                  </div>

                  {!canSign && (
                    <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Signed in as <strong>{currentUser?.name}</strong> ({currentUser?.role}). Only an authorised{' '}
                        <strong className="capitalize">{requiredRole}</strong> can approve this {selected.case.department}{' '}
                        report. Switch profile in the top-right header to test specialist approval.
                      </span>
                    </div>
                  )}

                  {openBlocking > 0 && (
                    <div className="p-2.5 rounded bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between gap-2">
                      <span>
                        <strong>{openBlocking} unresolved validation issue(s)</strong> must be corrected or acknowledged
                        before approval.
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate(`/review/${selected.id}`)}
                        className="btn-secondary text-[11px] shrink-0"
                      >
                        Resolve in Review
                      </button>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    {CHECKLIST_ITEMS.map((item) => (
                      <label key={item.key} className="flex items-center gap-2 text-xs text-[#334155]">
                        <input
                          type="checkbox"
                          checked={!!checklist[item.key]}
                          onChange={(e) => setChecklist((c) => ({ ...c, [item.key]: e.target.checked }))}
                        />
                        {item.label}
                      </label>
                    ))}
                  </div>

                  <VoiceInput
                    inline
                    fieldHint="comments"
                    value={comment}
                    onChange={(val) => setComment(val)}
                    placeholder="Dictate or type optional specialist sign-off comment..."
                  />

                  <label className="flex items-center gap-2 text-xs font-medium text-[#182633] bg-[#F7F8FA] p-2.5 rounded border border-[#E3E8ED]">
                    <input
                      type="checkbox"
                      checked={confirmSign}
                      onChange={(e) => setConfirmSign(e.target.checked)}
                    />
                    I, {currentUser?.name}, explicitly confirm clinical review and approve this report.
                  </label>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={!canSign || busy}
                      onClick={handleRequestChanges}
                      className="btn-secondary"
                    >
                      Request Changes
                    </button>
                    <button
                      type="button"
                      disabled={!canSign || !allChecked || !confirmSign || openBlocking > 0 || busy}
                      onClick={handleApprove}
                      className="btn-primary"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve Report
                    </button>
                  </div>
                </div>
              )}

              {selected.status === 'approved' && (
                <div className="p-3.5 rounded border border-emerald-200 bg-emerald-50 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="text-emerald-900">
                    Approved by <strong>{selected.approved_by?.name}</strong>. Finalize to issue the locked clinical PDF.
                  </div>
                  <button type="button" disabled={!canSign || busy} onClick={handleFinalize} className="btn-primary">
                    <FileCheck2 className="w-3.5 h-3.5" /> Finalize & Issue Report
                  </button>
                </div>
              )}

              {(selected.status === 'approved' || selected.status === 'finalized') && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#182633] flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-[#426B8A]" /> Revision History ({selected.versions.length})
                    </span>
                    {canSign && (
                      <button
                        type="button"
                        onClick={() => setShowRevise((v) => !v)}
                        className="btn-secondary text-[11px]"
                      >
                        <RotateCcw className="w-3 h-3" /> Open New Revision
                      </button>
                    )}
                  </div>
                  {showRevise && (
                    <div className="p-3 rounded border border-amber-200 bg-amber-50 flex items-center gap-2">
                      <input
                        className="input text-xs flex-1"
                        value={reviseReason}
                        onChange={(e) => setReviseReason(e.target.value)}
                        placeholder="Reason for formal addendum / revision..."
                      />
                      <button type="button" onClick={handleRevise} className="btn-primary text-xs">
                        Create v{selected.version + 1}
                      </button>
                    </div>
                  )}
                  <div className="divide-y divide-[#E3E8ED] border border-[#E3E8ED] rounded">
                    {selected.versions.map((v) => (
                      <div key={v.id} className="px-3 py-2 text-xs flex items-center justify-between">
                        <div>
                          <span className="font-semibold">v{v.version}</span> · {v.reason || v.status}
                          <span className="text-[#64748B]"> — {v.created_by?.name || 'System'}</span>
                        </div>
                        <span className="text-[11px] text-[#64748B]">{new Date(v.created_at).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

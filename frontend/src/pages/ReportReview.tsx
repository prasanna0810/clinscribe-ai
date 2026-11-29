import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Info,
  Save,
  Send,
} from 'lucide-react'
import { api } from '../api'
import { SourceBadge, StatusBadge } from '../components/StatusBadge'
import { VoiceInput } from '../components/VoiceInput'
import { useApp } from '../context/AppContext'
import type { ReportDetail, ReportListItem } from '../types'

export function ReportReview() {
  const { reportId } = useParams()
  const navigate = useNavigate()
  const { notify } = useApp()

  const [queue, setQueue] = useState<ReportListItem[]>([])
  const [report, setReport] = useState<ReportDetail | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [ackNotes, setAckNotes] = useState<Record<number, string>>({})
  const [saving, setSaving] = useState(false)

  const loadReport = async (id: number) => {
    try {
      const r = await api.getReport(id)
      setReport(r)
      const map: Record<string, string> = {}
      r.sections.forEach((s) => (map[s.key] = s.content))
      setDrafts(map)
    } catch (e: any) {
      notify(e.message || 'Could not load report', 'error')
    }
  }

  useEffect(() => {
    api.listReports().then((list) => {
      setQueue(list)
      if (!reportId && list.length > 0) {
        const first = list.find((x) => x.status === 'awaiting_review') || list[0]
        navigate(`/review/${first.id}`, { replace: true })
      }
    })
  }, [reportId, navigate])

  useEffect(() => {
    if (reportId) loadReport(Number(reportId))
  }, [reportId])

  const handleSave = async () => {
    if (!report) return
    setSaving(true)
    try {
      const updated = await api.updateSections(
        report.id,
        report.sections.map((s) => ({ key: s.key, content: drafts[s.key] ?? s.content, source: 'edited' }))
      )
      setReport(updated)
      notify('Corrections saved & validation updated', 'success')
    } catch (e: any) {
      notify(e.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleAck = async (issueId: number) => {
    if (!report) return
    try {
      const updated = await api.acknowledgeIssue(report.id, issueId, ackNotes[issueId] || 'Reviewed by clinician')
      setReport(updated)
      notify('Issue acknowledged', 'success')
    } catch (e: any) {
      notify(e.message, 'error')
    }
  }

  const handleReopen = async (issueId: number) => {
    if (!report) return
    try {
      const updated = await api.reopenIssue(report.id, issueId)
      setReport(updated)
    } catch (e: any) {
      notify(e.message, 'error')
    }
  }

  const handleSendToApproval = async () => {
    if (!report) return
    try {
      if (report.editable && report.status !== 'awaiting_review') {
        await handleSave()
        await api.submitReport(report.id)
      }
      navigate(`/reports?tab=pending&selected=${report.id}`)
    } catch (e: any) {
      notify(e.message, 'error')
    }
  }

  if (!report) {
    return (
      <div className="card p-8 text-center space-y-3">
        <div className="text-sm font-semibold text-[#182633]">No Reports to Review Yet</div>
        <p className="text-xs text-[#64748B]">
          Register a patient, create an examination case, and dictate or draft a report in Reporting Studio first.
        </p>
        <div className="flex justify-center gap-2">
          <button type="button" onClick={() => navigate('/patients?new=1')} className="btn-primary">
            Register Patient
          </button>
          <button type="button" onClick={() => navigate('/studio')} className="btn-secondary">
            Open Reporting Studio
          </button>
        </div>
      </div>
    )
  }

  const latestTr = report.transcripts[report.transcripts.length - 1]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" onClick={() => navigate(`/studio/${report.id}`)} className="btn-secondary">
            <ArrowLeft className="w-3.5 h-3.5" /> Studio
          </button>
          <h1 className="text-lg font-semibold text-[#182633]">Report Review & Validation</h1>
          <span className="font-mono text-xs text-[#426B8A]">{report.case.accession}</span>
          <StatusBadge status={report.status} label={report.status_label} />
        </div>
        <div className="flex items-center gap-2">
          <select
            className="input py-1 text-xs w-auto max-w-[240px]"
            value={report.id}
            onChange={(e) => navigate(`/review/${e.target.value}`)}
          >
            {queue.map((item) => (
              <option key={item.id} value={item.id}>
                {item.case.accession} — {item.case.patient?.name} ({item.status_label})
              </option>
            ))}
          </select>
          {report.editable && (
            <button type="button" onClick={handleSave} disabled={saving} className="btn-secondary">
              <Save className="w-3.5 h-3.5" /> Save Corrections
            </button>
          )}
          <button type="button" onClick={handleSendToApproval} className="btn-primary">
            <Send className="w-3.5 h-3.5" /> Proceed to Approval
          </button>
        </div>
      </div>

      {/* 3-pane comparison: Original Transcript | Structured Report | Validation */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Original Dictation */}
        <div className="card xl:col-span-4 p-4 space-y-3">
          <div className="border-b border-[#E3E8ED] pb-2">
            <h2 className="text-sm font-semibold text-[#182633]">Original Specialist Dictation</h2>
            <p className="text-[11px] text-[#64748B]">
              {report.patient.name} ({report.patient.mrn}) · {report.case.description}
            </p>
          </div>
          {latestTr ? (
            <>
              <div className="flex items-center gap-2 flex-wrap text-[11px]">
                <span className="badge bg-slate-100 text-slate-700 border-slate-200">{latestTr.engine}</span>
                {latestTr.simulated && (
                  <span className="badge bg-amber-50 text-amber-800 border-amber-200">Simulated Sample</span>
                )}
                {latestTr.duration_sec > 0 && <span className="text-[#64748B]">{latestTr.duration_sec}s</span>}
              </div>
              <div className="bg-[#F7F8FA] p-3 rounded border border-[#E3E8ED] text-sm leading-relaxed text-[#182633] whitespace-pre-wrap">
                {latestTr.edited_text || latestTr.original_text}
              </div>
              {latestTr.original_text !== latestTr.edited_text && (
                <details className="text-xs text-[#64748B]">
                  <summary className="cursor-pointer font-medium">View raw unedited transcript</summary>
                  <p className="mt-1.5 p-2 bg-slate-50 rounded border border-[#E3E8ED]">{latestTr.original_text}</p>
                </details>
              )}
            </>
          ) : (
            <div className="text-xs text-[#64748B] py-6">No voice transcript recorded (manual entry report).</div>
          )}
        </div>

        {/* Structured Sections */}
        <div className="card xl:col-span-5 p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#E3E8ED] pb-2">
            <div>
              <h2 className="text-sm font-semibold text-[#182633]">Structured Report Sections</h2>
              <p className="text-[11px] text-[#64748B]">
                Compare against dictation and edit any section directly or via voice.
              </p>
            </div>
            {report.structured_simulated && (
              <span className="badge bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                Simulated Demo Structuring
              </span>
            )}
          </div>
          <div className="space-y-3">
            {report.sections.map((s) => (
              <div key={s.key} className="p-2.5 rounded border border-[#E3E8ED] bg-[#FAFBFD]">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-semibold text-[#182633]">
                    {s.title} {s.required && <span className="text-red-600">*</span>}
                  </span>
                  <SourceBadge source={s.source} simulated={report.structured_simulated} />
                </div>
                <VoiceInput
                  fieldHint={s.key}
                  value={drafts[s.key] ?? ''}
                  disabled={!report.editable}
                  multiline={s.kind !== 'field'}
                  rows={2}
                  compact
                  onChange={(val) => setDrafts((d) => ({ ...d, [s.key]: val }))}
                />
              </div>
            ))}
          </div>
        </div>

        {/* Validation & Resolution */}
        <div className="card xl:col-span-3 p-4 space-y-3">
          <div className="border-b border-[#E3E8ED] pb-2">
            <h2 className="text-sm font-semibold text-[#182633]">Validation Findings ({report.issues.length})</h2>
            <p className="text-[11px] text-[#64748B]">
              Resolve issues by editing sections, or acknowledge with a justification note.
            </p>
          </div>
          {report.issues.length === 0 ? (
            <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> All deterministic checks passed.
            </div>
          ) : (
            <div className="space-y-2.5">
              {report.issues.map((i) => (
                <div
                  key={i.id}
                  className={`p-3 rounded border text-xs space-y-2 ${
                    i.status === 'acknowledged'
                      ? 'bg-slate-50 border-slate-200'
                      : i.severity === 'critical'
                        ? 'bg-red-50/70 border-red-200'
                        : i.severity === 'warning'
                          ? 'bg-amber-50/70 border-amber-200'
                          : 'bg-sky-50/60 border-sky-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 font-semibold capitalize">
                      {i.severity === 'critical' ? (
                        <AlertCircle className="w-3.5 h-3.5 text-red-600" />
                      ) : i.severity === 'warning' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                      ) : (
                        <Info className="w-3.5 h-3.5 text-sky-600" />
                      )}
                      {i.severity}
                    </span>
                    <StatusBadge status={i.status === 'acknowledged' ? 'approved' : i.severity} label={i.status} />
                  </div>
                  <p className="text-[#182633]">{i.message}</p>
                  {i.suggestion && <p className="text-[11px] text-[#64748B]">{i.suggestion}</p>}
                  {i.status === 'open' ? (
                    <div className="space-y-1.5 pt-1">
                      <VoiceInput
                        inline
                        fieldHint="note"
                        placeholder={
                          i.severity === 'critical' ? 'Dictate or type justification note (required)...' : 'Optional note...'
                        }
                        value={ackNotes[i.id] || ''}
                        onChange={(val) => setAckNotes((n) => ({ ...n, [i.id]: val }))}
                        inputClassName="text-[11px] py-1"
                      />
                      <button type="button" onClick={() => handleAck(i.id)} className="btn-secondary text-[11px] w-full">
                        Acknowledge Issue
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                      <span>Note: {i.note || '—'}</span>
                      <button type="button" onClick={() => handleReopen(i.id)} className="text-[#167B80] hover:underline">
                        Reopen
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

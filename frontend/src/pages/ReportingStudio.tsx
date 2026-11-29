import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSearch,
  Info,
  Loader2,
  Mic,
  Pause,
  Play,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Square,
  X,
} from 'lucide-react'
import { api } from '../api'
import { SourceBadge, StatusBadge } from '../components/StatusBadge'
import { VoiceInput } from '../components/VoiceInput'
import { useApp } from '../context/AppContext'
import type { CaseItem, ReportDetail, Template } from '../types'

export function ReportingStudio() {
  const { reportId } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { aiStatus, department, notify, openNewReport } = useApp()

  const [deptTab, setDeptTab] = useState<'all' | 'radiology' | 'pathology'>(
    (searchParams.get('dept') as any) || (department as any) || 'all'
  )
  const [cases, setCases] = useState<CaseItem[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [report, setReport] = useState<ReportDetail | null>(null)
  const [loading, setLoading] = useState(true)

  // Editable local state (synced with server, never lost on dictation)
  const [transcriptText, setTranscriptText] = useState('')
  const [sectionDrafts, setSectionDrafts] = useState<Record<string, { content: string; source: string }>>({})
  const [dirty, setDirty] = useState(false)

  // Dictation recorder state
  const [recState, setRecState] = useState<'idle' | 'recording' | 'paused' | 'processing'>('idle')
  const [recSeconds, setRecSeconds] = useState(0)
  const [appendDictation, setAppendDictation] = useState(true)
  const [structuringBusy, setStructuringBusy] = useState(false)
  const [savingBusy, setSavingBusy] = useState(false)

  const mediaRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<number | null>(null)
  const secRef = useRef(0)

  const hydrateReport = useCallback((r: ReportDetail) => {
    setReport(r)
    const latest = r.transcripts[r.transcripts.length - 1]
    setTranscriptText(latest?.edited_text || '')
    const map: Record<string, { content: string; source: string }> = {}
    r.sections.forEach((s) => {
      map[s.key] = { content: s.content, source: s.source }
    })
    setSectionDrafts(map)
    setDirty(false)
  }, [])

  const loadWorklist = useCallback(async () => {
    try {
      const list = await api.listCases({ department: deptTab === 'all' ? '' : deptTab })
      setCases(list)
      if (!reportId && list.length > 0 && !report) {
        const first = list.find((c) => c.report && c.report.status === 'draft') || list[0]
        const opened = first.report ? await api.getReport(first.report.id) : await api.openReport(first.id)
        hydrateReport(opened)
      }
    } catch (e: any) {
      notify(e.message || 'Could not load worklist', 'error')
    } finally {
      setLoading(false)
    }
  }, [deptTab, reportId, hydrateReport, notify])

  useEffect(() => {
    api.listTemplates().then(setTemplates).catch(() => {})
  }, [])

  useEffect(() => {
    const d = searchParams.get('dept')
    if (d === 'radiology' || d === 'pathology') setDeptTab(d)
  }, [searchParams])

  useEffect(() => {
    loadWorklist()
  }, [loadWorklist])

  useEffect(() => {
    if (!reportId) return
    setLoading(true)
    api
      .getReport(Number(reportId))
      .then((r) => hydrateReport(r))
      .catch((e) => notify(e.message || 'Report not found', 'error'))
      .finally(() => setLoading(false))
  }, [reportId, hydrateReport, notify])

  // Global voice events (Save report, Structure report, Export PDF, Validate, Submit)
  useEffect(() => {
    const handler = (e: Event) => {
      const ev = (e as CustomEvent).detail?.event
      if (!report) return
      if (ev === 'save-report') handleSave()
      else if (ev === 'structure-report') handleStructure('fill_empty')
      else if (ev === 'export-pdf') window.open(api.pdfUrl(report.id), '_blank')
      else if (ev === 'validate-report') handleValidate()
      else if (ev === 'submit-report') handleSubmitForReview()
      else if (ev === 'start-dictation') startRecording()
    }
    window.addEventListener('clinscribe:voice-event', handler)
    return () => window.removeEventListener('clinscribe:voice-event', handler)
  })

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current)
      mediaRef.current?.stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  const selectCase = async (c: CaseItem) => {
    try {
      const r = c.report ? await api.getReport(c.report.id) : await api.openReport(c.id)
      navigate(`/studio/${r.id}`)
    } catch (e: any) {
      notify(e.message || 'Could not open case', 'error')
    }
  }

  // ---- Audio recording controls ----
  const startTimer = () => {
    if (timerRef.current) window.clearInterval(timerRef.current)
    timerRef.current = window.setInterval(() => {
      secRef.current += 1
      setRecSeconds(secRef.current)
    }, 1000)
  }

  const startRecording = async () => {
    if (!report || !report.editable) return
    chunksRef.current = []
    secRef.current = 0
    setRecSeconds(0)
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      notify('Microphone API unavailable in this browser. Use Demo Dictation or type below.', 'warning')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rec = new MediaRecorder(stream)
      mediaRef.current = rec
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }
      rec.start()
      setRecState('recording')
      startTimer()
    } catch {
      notify('Microphone permission denied. Use Load Demo Dictation or type manually.', 'warning')
    }
  }

  const togglePause = () => {
    const rec = mediaRef.current
    if (!rec) return
    if (recState === 'recording') {
      rec.pause()
      if (timerRef.current) window.clearInterval(timerRef.current)
      setRecState('paused')
    } else if (recState === 'paused') {
      rec.resume()
      startTimer()
      setRecState('recording')
    }
  }

  const cancelRecording = () => {
    if (timerRef.current) window.clearInterval(timerRef.current)
    const rec = mediaRef.current
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null
      rec.stop()
      rec.stream.getTracks().forEach((t) => t.stop())
    }
    setRecState('idle')
    setRecSeconds(0)
  }

  const stopRecording = () => {
    const rec = mediaRef.current
    if (!rec || !report) return
    if (timerRef.current) window.clearInterval(timerRef.current)
    setRecState('processing')
    const duration = secRef.current
    rec.onstop = async () => {
      rec.stream.getTracks().forEach((t) => t.stop())
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' })
      const form = new FormData()
      form.append('audio', blob, 'dictation.webm')
      form.append('engine', 'auto')
      form.append('duration', String(duration))
      form.append('append', String(appendDictation))
      try {
        const updated = await api.addDictation(report.id, form)
        hydrateReport(updated)
        const latest = updated.transcripts[updated.transcripts.length - 1]
        notify(
          latest?.simulated
            ? 'Demo Mode: sample transcript loaded (simulated — not live audio analysis).'
            : `Transcribed via ${latest?.engine}`,
          latest?.simulated ? 'warning' : 'success'
        )
      } catch (e: any) {
        notify(e.message || 'Transcription failed', 'error')
      } finally {
        setRecState('idle')
        setRecSeconds(0)
      }
    }
    rec.stop()
  }

  const loadDemoDictation = async () => {
    if (!report || !report.editable) return
    setRecState('processing')
    const form = new FormData()
    form.append('engine', 'demo_sample')
    form.append('duration', '38')
    form.append('append', 'false')
    try {
      const updated = await api.addDictation(report.id, form)
      hydrateReport(updated)
      notify('Loaded synthetic sample dictation (Demo Mode — clearly labelled as simulated).', 'info')
    } catch (e: any) {
      notify(e.message, 'error')
    } finally {
      setRecState('idle')
    }
  }

  // ---- Save, Structure, Validate, Submit ----
  const handleSave = async () => {
    if (!report || !report.editable) return
    setSavingBusy(true)
    try {
      const latest = report.transcripts[report.transcripts.length - 1]
      if (latest && transcriptText !== latest.edited_text) {
        await api.updateTranscript(report.id, latest.id, transcriptText)
      }
      const payload = report.sections.map((s) => ({
        key: s.key,
        content: sectionDrafts[s.key]?.content ?? s.content,
        source: sectionDrafts[s.key]?.source || 'manual',
      }))
      const updated = await api.updateSections(report.id, payload)
      hydrateReport(updated)
      notify('Draft saved and validated', 'success')
    } catch (e: any) {
      notify(e.message || 'Save failed', 'error')
    } finally {
      setSavingBusy(false)
    }
  }

  const handleStructure = async (mode: 'fill_empty' | 'replace_all') => {
    if (!report || !report.editable) return
    if (!transcriptText.trim()) {
      notify('Dictate or type a transcript first before structuring.', 'warning')
      return
    }
    setStructuringBusy(true)
    try {
      const updated = await api.structureReport(report.id, { mode, transcript: transcriptText })
      hydrateReport(updated)
      notify(
        updated.structured_simulated
          ? 'Structured via Demo rule-based engine (simulated, not LLM). Review warnings on the right.'
          : `Structured via ${updated.structured_by}. Review carefully before approval.`,
        updated.structured_simulated ? 'info' : 'success'
      )
    } catch (e: any) {
      notify(e.message || 'Structuring failed', 'error')
    } finally {
      setStructuringBusy(false)
    }
  }

  const handleValidate = async () => {
    if (!report) return
    try {
      const updated = await api.validateReport(report.id)
      hydrateReport(updated)
      notify('Validation checks refreshed', 'info')
    } catch (e: any) {
      notify(e.message, 'error')
    }
  }

  const handleSubmitForReview = async () => {
    if (!report) return
    try {
      if (dirty) await handleSave()
      const updated = await api.submitReport(report.id)
      hydrateReport(updated)
      notify('Report submitted for specialist review', 'success')
    } catch (e: any) {
      notify(e.message || 'Could not submit report', 'error')
    }
  }

  const handleSwitchTemplate = async (key: string) => {
    if (!report || !report.editable) return
    try {
      const updated = await api.switchTemplate(report.id, key)
      hydrateReport(updated)
      notify(`Switched template to ${updated.template_name}`, 'info')
    } catch (e: any) {
      notify(e.message, 'error')
    }
  }

  const insertPhrase = (phrase: string) => {
    if (!report || !report.editable) return
    const targetSec =
      report.sections.find((s) => s.group === 'findings' && !sectionDrafts[s.key]?.content) ||
      report.sections.find((s) => s.group === 'findings')
    if (!targetSec) return
    const prev = sectionDrafts[targetSec.key]?.content || ''
    setSectionDrafts((d) => ({
      ...d,
      [targetSec.key]: {
        content: prev ? `${prev.trim()} ${phrase}` : phrase,
        source: 'template_phrase',
      },
    }))
    setDirty(true)
  }

  const latestTr = report?.transcripts[report.transcripts.length - 1]
  const deptTemplates = report ? templates.filter((t) => t.department === report.case.department) : []
  const openCritical = report ? report.issues.filter((i) => i.status === 'open' && i.severity === 'critical').length : 0
  const openWarnings = report ? report.issues.filter((i) => i.status === 'open' && i.severity === 'warning').length : 0

  return (
    <div className="space-y-3">
      {/* 4-Step Clinical Workflow Stepper */}
      {report && (
        <div className="card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            {[
              { n: 1, label: 'Dictate / Type', done: !!transcriptText.trim() },
              { n: 2, label: 'Structure & Edit', done: report.sections.some((s) => s.content.trim()) },
              { n: 3, label: 'Validate & Review', done: report.status === 'awaiting_review' || report.status === 'approved' || report.status === 'finalized' },
              { n: 4, label: 'Approve & Export PDF', done: report.status === 'approved' || report.status === 'finalized' },
            ].map((st, idx) => (
              <div key={st.n} className="flex items-center gap-1.5">
                <span
                  className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[10px] font-semibold ${
                    st.done ? 'bg-[#167B80] text-white' : 'bg-[#F1F5F9] text-[#64748B] border border-[#E3E8ED]'
                  }`}
                >
                  {st.n}
                </span>
                <span className={st.done ? 'font-medium text-[#182633]' : 'text-[#64748B]'}>{st.label}</span>
                {idx < 3 && <span className="text-[#CBD5E1] mx-1">→</span>}
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => navigate(`/reports?tab=pending&selected=${report.id}`)}
            className="text-[#167B80] hover:underline font-medium"
          >
            Go to Approval & PDF →
          </button>
        </div>
      )}

      {/* Studio Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-semibold text-[#182633]">Reporting Studio</h1>
          {report && (
            <>
              <span className="font-mono text-xs text-[#426B8A] bg-white px-2 py-0.5 rounded border border-[#E3E8ED]">
                {report.case.accession}
              </span>
              <StatusBadge status={report.case.department} />
              <StatusBadge status={report.status} label={report.status_label} />
            </>
          )}
        </div>
        {report && (
          <div className="flex flex-wrap items-center gap-2">
            {report.editable && (
              <button type="button" onClick={handleSave} disabled={savingBusy} className="btn-secondary">
                {savingBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Save Draft{dirty ? ' *' : ''}
              </button>
            )}
            <button type="button" onClick={() => navigate(`/review/${report.id}`)} className="btn-secondary">
              <FileSearch className="w-3.5 h-3.5" /> Side-by-Side Review
            </button>
            <a href={api.pdfUrl(report.id)} target="_blank" rel="noreferrer" className="btn-secondary">
              <Download className="w-3.5 h-3.5" /> PDF
            </a>
            {report.editable && (
              <button type="button" onClick={handleSubmitForReview} className="btn-primary">
                <Send className="w-3.5 h-3.5" /> Send for Specialist Review
              </button>
            )}
          </div>
        )}
      </div>

      {/* 3-Column Clinical Workstation */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN (3 cols): Worklist + Patient & Exam Context */}
        <div className="xl:col-span-3 space-y-3">
          {/* Patient & Exam Context */}
          {report && (
            <div className="card p-3.5 space-y-2.5">
              <div className="flex items-center justify-between border-b border-[#E3E8ED] pb-2">
                <span className="text-xs font-semibold text-[#182633]">Patient & Exam Context</span>
                <StatusBadge status={report.case.priority} />
              </div>
              <div className="text-xs space-y-1">
                <div className="font-semibold text-sm text-[#182633]">{report.patient.name}</div>
                <div className="text-[#64748B]">
                  {report.patient.mrn} · {report.patient.age}Y / {report.patient.sex}
                </div>
                <div className="pt-1">
                  <span className="text-[#64748B]">Study: </span>
                  <span className="font-medium">{report.case.description}</span>
                </div>
                <div>
                  <span className="text-[#64748B]">Modality: </span>
                  <span className="font-medium">{report.case.modality}</span>
                </div>
                <div>
                  <span className="text-[#64748B]">Referring: </span>
                  <span>{report.case.referring_clinician || '—'}</span>
                </div>
              </div>
              <div className="bg-[#F7F8FA] p-2.5 rounded border border-[#E3E8ED] text-xs">
                <div className="text-[10px] uppercase font-semibold text-[#64748B] mb-0.5">Clinical History</div>
                <p className="text-[#182633] leading-relaxed">{report.patient.clinical_history || 'Not recorded.'}</p>
              </div>
            </div>
          )}

          {/* Department Worklist Switcher */}
          <div className="card overflow-hidden">
            <div className="p-2.5 border-b border-[#E3E8ED] space-y-2">
              <div className="text-xs font-semibold text-[#182633]">Department Worklist</div>
              <div className="grid grid-cols-3 gap-1 bg-[#F7F8FA] p-0.5 rounded border border-[#E3E8ED]">
                {(['all', 'radiology', 'pathology'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setDeptTab(t)}
                    className={`py-1 text-[11px] font-medium rounded capitalize ${
                      deptTab === t ? 'bg-white text-[#167B80] shadow-sm' : 'text-[#64748B]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div className="divide-y divide-[#E3E8ED] max-h-[420px] overflow-y-auto">
              {cases.map((c) => {
                const active = report && c.report?.id === report.id
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selectCase(c)}
                    className={`w-full text-left px-3 py-2.5 text-xs transition-colors ${
                      active ? 'bg-[#E9F4F4]/70 border-l-2 border-l-[#167B80]' : 'hover:bg-[#FAFBFD]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-medium text-[#182633] truncate">{c.patient?.name}</span>
                      <StatusBadge status={c.report?.status || c.status} />
                    </div>
                    <div className="text-[11px] text-[#64748B] truncate mt-0.5">{c.description}</div>
                    <div className="text-[10px] font-mono text-[#426B8A] mt-0.5">
                      {c.accession} · {c.modality}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* CENTRE COLUMN (6 cols): Dictation, Transcript & Structured Editor */}
        <div className="xl:col-span-6 space-y-3">
          {loading && !report ? (
            <div className="card p-8 text-xs text-[#64748B] text-center">Loading report...</div>
          ) : !report ? (
            <div className="card p-10 text-center space-y-3">
              <div className="text-sm font-semibold text-[#182633]">No Active Report Selected</div>
              <p className="text-xs text-[#64748B]">
                Start a new clinical report to register a patient, choose Radiology or Pathology, and begin dictating.
              </p>
              <button type="button" onClick={openNewReport} className="btn-primary">
                + New Clinical Report
              </button>
            </div>
          ) : (
            <>
              {/* Dictation & Live Transcript Panel */}
              <div className="card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-[#182633]">Voice Dictation & Transcript</h2>
                    <p className="text-[11px] text-[#64748B]">
                      {aiStatus?.app_mode === 'local_ai'
                        ? `Local AI Mode: audio is transcribed by faster-whisper (${aiStatus.whisper.model}).`
                        : 'Demo Mode: audio capture works locally; sample dictation is clearly labelled as simulated.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {recState === 'idle' && (
                      <>
                        <button
                          type="button"
                          disabled={!report.editable}
                          onClick={startRecording}
                          className="btn-primary"
                        >
                          <Mic className="w-3.5 h-3.5" /> Start Dictation
                        </button>
                        <button
                          type="button"
                          disabled={!report.editable}
                          onClick={loadDemoDictation}
                          className="btn-secondary"
                          title="Load synthetic template dictation to test structuring & validation"
                        >
                          Load Demo Dictation
                        </button>
                      </>
                    )}
                    {(recState === 'recording' || recState === 'paused') && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-red-200 bg-red-50 text-red-700 text-xs font-medium">
                        <span
                          className={`w-2 h-2 rounded-full bg-red-600 ${recState === 'recording' ? 'animate-pulse' : ''}`}
                        />
                        <span>
                          {String(Math.floor(recSeconds / 60)).padStart(2, '0')}:
                          {String(recSeconds % 60).padStart(2, '0')}
                        </span>
                        <button type="button" onClick={togglePause} className="p-1 hover:bg-red-100 rounded">
                          {recState === 'recording' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        </button>
                        <button type="button" onClick={stopRecording} className="p-1 hover:bg-red-100 rounded">
                          <Square className="w-3.5 h-3.5 fill-current" />
                        </button>
                        <button type="button" onClick={cancelRecording} className="p-1 hover:bg-red-100 rounded">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    {recState === 'processing' && (
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#167B80] font-medium">
                        <Loader2 className="w-4 h-4 animate-spin" /> Processing audio...
                      </span>
                    )}
                  </div>
                </div>

                {/* Audio playback & metadata if available */}
                {latestTr && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-[#F7F8FA] px-2.5 py-1.5 rounded border border-[#E3E8ED]">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-[#334155]">Engine: {latestTr.engine}</span>
                      {latestTr.simulated && (
                        <span className="badge bg-amber-50 text-amber-800 border-amber-200 text-[10px]">
                          Simulated Demo Transcript
                        </span>
                      )}
                      {latestTr.duration_sec > 0 && <span className="text-[#64748B]">{latestTr.duration_sec}s</span>}
                      {latestTr.confidence != null && (
                        <span className="text-[#64748B]">Lang conf: {(latestTr.confidence * 100).toFixed(0)}%</span>
                      )}
                    </div>
                    {latestTr.has_audio && (
                      <audio controls className="h-7 max-w-[220px]" src={api.audioUrl(report.id, latestTr.id)} />
                    )}
                  </div>
                )}

                <textarea
                  className="input text-sm leading-relaxed"
                  rows={4}
                  disabled={!report.editable}
                  value={transcriptText}
                  onChange={(e) => {
                    setTranscriptText(e.target.value)
                    setDirty(true)
                  }}
                  placeholder="Dictate clinical findings or type directly here. You can edit the transcript manually before structuring."
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] text-[#64748B]">
                    <input
                      type="checkbox"
                      checked={appendDictation}
                      onChange={(e) => setAppendDictation(e.target.checked)}
                    />
                    Append new recordings to existing transcript
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!report.editable || structuringBusy || !transcriptText.trim()}
                      onClick={() => handleStructure('fill_empty')}
                      className="btn-primary"
                    >
                      {structuringBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      Generate Structured Report (Preserve Edits)
                    </button>
                    <button
                      type="button"
                      disabled={!report.editable || structuringBusy || !transcriptText.trim()}
                      onClick={() => handleStructure('replace_all')}
                      className="btn-secondary"
                      title="Re-structure all sections from the transcript"
                    >
                      Replace All
                    </button>
                  </div>
                </div>
              </div>

              {/* Structured Report Editor */}
              <div className="card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E8ED] pb-2.5">
                  <div>
                    <h2 className="text-sm font-semibold text-[#182633]">Structured Clinical Report</h2>
                    <div className="text-[11px] text-[#64748B]">
                      {report.structured_by ? (
                        <>
                          Last structured by <span className="font-medium text-[#334155]">{report.structured_by}</span>
                        </>
                      ) : (
                        'Every section supports both voice dictation and manual editing.'
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-[11px] text-[#64748B]">Template:</label>
                    <select
                      className="input py-1 text-xs w-auto"
                      disabled={!report.editable}
                      value={report.template_key}
                      onChange={(e) => handleSwitchTemplate(e.target.value)}
                    >
                      {deptTemplates.map((t) => (
                        <option key={t.key} value={t.key}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Reusable phrase chips */}
                {report.editable && report.phrases.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-[#64748B]">Quick phrases:</span>
                    {report.phrases.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => insertPhrase(p)}
                        className="text-[11px] px-2 py-0.5 rounded border border-[#E3E8ED] bg-[#F7F8FA] text-[#334155] hover:border-[#167B80]"
                      >
                        + {p}
                      </button>
                    ))}
                  </div>
                )}

                {!report.editable && (
                  <div className="p-2.5 rounded border border-emerald-200 bg-emerald-50 text-xs text-emerald-900">
                    This report is <strong>{report.status_label}</strong> and locked against silent edits. Open{' '}
                    <strong>Approval & Reports</strong> to view versions or create a formal revision.
                  </div>
                )}

                {/* Sections */}
                <div className="space-y-3">
                  {report.sections.map((sec) => {
                    const draft = sectionDrafts[sec.key] || { content: sec.content, source: sec.source }
                    const hasIssue = report.issues.some((i) => i.status === 'open' && i.section_key === sec.key)
                    return (
                      <div
                        key={sec.key}
                        id={`sec-${sec.key}`}
                        className={`p-3 rounded border transition-colors ${
                          hasIssue ? 'border-amber-300 bg-amber-50/20' : 'border-[#E3E8ED] bg-[#FAFBFD]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-[#182633]">
                              {sec.title}
                              {sec.required && <span className="text-red-600 ml-0.5">*</span>}
                            </span>
                            <SourceBadge source={draft.source} simulated={report.structured_simulated} />
                          </div>
                        </div>
                        <VoiceInput
                          fieldHint={sec.key}
                          value={draft.content}
                          disabled={!report.editable}
                          multiline={sec.kind !== 'field'}
                          rows={sec.group === 'impression' ? 2 : 3}
                          compact
                          placeholder={`Dictate or type ${sec.title.toLowerCase()}...`}
                          onChange={(val, src) => {
                            setSectionDrafts((d) => ({
                              ...d,
                              [sec.key]: { content: val, source: src === 'dictated' ? 'dictated' : 'edited' },
                            }))
                            setDirty(true)
                          }}
                        />
                      </div>
                    )
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* RIGHT COLUMN (3 cols): AI Status & Clinical Validation Panel */}
        <div className="xl:col-span-3 space-y-3">
          <div className="card p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#182633]">AI & Processing Status</span>
              <span
                className={`badge text-[10px] ${
                  aiStatus?.app_mode === 'local_ai'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {aiStatus?.app_mode === 'local_ai' ? 'Local AI Mode' : 'Demo Mode'}
              </span>
            </div>
            <div className="text-[11px] text-[#64748B] space-y-1">
              <div>
                <span className="font-medium text-[#334155]">Speech:</span> {aiStatus?.transcription_engine || 'Demo'}
              </div>
              <div>
                <span className="font-medium text-[#334155]">Structuring:</span> {aiStatus?.structuring_engine || 'Rule-based'}
              </div>
              <div>
                <span className="font-medium text-[#334155]">Validation:</span> Deterministic Python rules
              </div>
            </div>
          </div>

          {report && (
            <div className="card p-3.5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#E3E8ED] pb-2">
                <div>
                  <div className="text-xs font-semibold text-[#182633]">Clinical Validation</div>
                  <div className="text-[10px] text-[#64748B]">
                    {openCritical} critical · {openWarnings} warnings
                  </div>
                </div>
                <button type="button" onClick={handleValidate} className="btn-secondary text-[11px] py-1 px-2">
                  <RefreshCw className="w-3 h-3" /> Re-check
                </button>
              </div>

              {report.issues.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded p-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>No automated validation warnings detected.</span>
                </div>
              ) : (
                <div className="space-y-2 max-h-[540px] overflow-y-auto">
                  {report.issues.map((issue) => (
                    <div
                      key={issue.id}
                      className={`p-2.5 rounded border text-xs space-y-1 ${
                        issue.status === 'acknowledged'
                          ? 'bg-slate-50 border-slate-200 opacity-75'
                          : issue.severity === 'critical'
                            ? 'bg-red-50/70 border-red-200'
                            : issue.severity === 'warning'
                              ? 'bg-amber-50/70 border-amber-200'
                              : 'bg-sky-50/60 border-sky-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 font-semibold capitalize">
                          {issue.severity === 'critical' ? (
                            <AlertCircle className="w-3.5 h-3.5 text-red-600" />
                          ) : issue.severity === 'warning' ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                          ) : (
                            <Info className="w-3.5 h-3.5 text-sky-600" />
                          )}
                          <span>{issue.severity}</span>
                        </div>
                        {issue.status === 'acknowledged' && (
                          <span className="text-[10px] text-slate-600 font-medium">Acknowledged</span>
                        )}
                      </div>
                      <p className="text-[#182633] leading-snug">{issue.message}</p>
                      {issue.suggestion && <p className="text-[11px] text-[#64748B]">{issue.suggestion}</p>}
                      {issue.section_key && (
                        <button
                          type="button"
                          onClick={() =>
                            document.getElementById(`sec-${issue.section_key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                          }
                          className="text-[11px] text-[#167B80] hover:underline"
                        >
                          Jump to section →
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <p className="text-[10px] text-[#64748B] border-t border-[#E3E8ED] pt-2">
                Automated validation flags potential discrepancies; it does not guarantee clinical accuracy.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

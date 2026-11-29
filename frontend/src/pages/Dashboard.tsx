import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Mic,
  Plus,
  Users,
} from 'lucide-react'
import { api } from '../api'
import { StatusBadge } from '../components/StatusBadge'
import { useApp } from '../context/AppContext'

export function Dashboard() {
  const { department, notify, openNewReport } = useApp()
  const navigate = useNavigate()
  const [days, setDays] = useState(30)
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    setLoading(true)
    api
      .dashboard(department, days)
      .then((d) => active && setData(d))
      .catch((e) => notify(e.message || 'Failed to load dashboard', 'error'))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [department, days, notify])

  const openCaseInStudio = async (caseId: number, existingReportId?: number) => {
    if (existingReportId) {
      navigate(`/studio/${existingReportId}`)
      return
    }
    try {
      const rep = await api.openReport(caseId)
      navigate(`/studio/${rep.id}`)
    } catch (e: any) {
      notify(e.message || 'Could not open report', 'error')
    }
  }

  if (loading && !data) {
    return <div className="p-8 text-xs text-[#64748B]">Loading clinical workstation...</div>
  }
  if (!data) return null

  const { kpis, workload, recent_cases, pending_approvals, recent_activity } = data

  return (
    <div className="space-y-4">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-[#182633]">Clinical Operations Overview</h1>
          <p className="text-xs text-[#64748B]">
            Live operational metrics derived from the database{department ? ` — filtered to ${department}` : ''}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className="input py-1 text-xs w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
          <button type="button" onClick={openNewReport} className="btn-primary">
            <Plus className="w-3.5 h-3.5" /> New Clinical Report
          </button>
        </div>
      </div>

      {/* Clear Guided Workflow Strip when starting fresh */}
      {kpis.total_cases === 0 && (
        <div className="card p-5 border-[#167B80]/30 bg-gradient-to-r from-[#E9F4F4]/60 to-white space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#182633]">Start Your First Clinical Report</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Follow the 4-step workflow from voice dictation to a validated, specialist-approved PDF report.
              </p>
            </div>
            <button type="button" onClick={openNewReport} className="btn-primary py-2 px-4">
              <Plus className="w-4 h-4" /> Start New Report
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 pt-1">
            {[
              { step: '1', title: 'Patient & Study', desc: 'Register patient & select CT, MRI, US, or Pathology template' },
              { step: '2', title: 'Dictate or Type', desc: 'Record voice dictation or type findings directly' },
              { step: '3', title: 'Structure & Validate', desc: 'Generate structured sections & review clinical warnings' },
              { step: '4', title: 'Approve & Export PDF', desc: 'Sign off as specialist & download the clinical PDF' },
            ].map((s) => (
              <div key={s.step} className="bg-white border border-[#E3E8ED] rounded p-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#167B80]">
                  <span className="w-5 h-5 rounded-full bg-[#E9F4F4] text-[#116165] inline-flex items-center justify-center text-[11px]">
                    {s.step}
                  </span>
                  {s.title}
                </div>
                <p className="text-[11px] text-[#64748B] mt-1">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {[
          { label: 'Total Patients', value: kpis.total_patients, icon: Users, accent: 'text-[#167B80]' },
          { label: 'Reports Today', value: kpis.reports_today, icon: FileText, accent: 'text-[#426B8A]' },
          { label: 'Pending Approval', value: kpis.pending_review, icon: AlertTriangle, accent: 'text-amber-600' },
          { label: 'Approved / Final', value: kpis.approved_reports, icon: CheckCircle2, accent: 'text-emerald-700' },
          {
            label: 'Avg Turnaround',
            value: kpis.avg_turnaround_min != null ? `${kpis.avg_turnaround_min} min` : '—',
            icon: Clock,
            accent: 'text-[#426B8A]',
          },
          { label: 'Drafts In Progress', value: kpis.draft_reports, icon: Mic, accent: 'text-[#167B80]' },
        ].map((k) => (
          <div key={k.label} className="card p-3.5">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-medium text-[#64748B]">{k.label}</span>
              <k.icon className={`w-4 h-4 ${k.accent}`} />
            </div>
            <div className="text-xl font-semibold text-[#182633]">{k.value}</div>
          </div>
        ))}
      </div>

      {/* Department Workload */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {(['radiology', 'pathology'] as const).map((dept) => {
          const w = workload[dept]
          const pct = w.total ? Math.round((w.completed / w.total) * 100) : 0
          return (
            <div key={dept} className="card p-4 flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <StatusBadge status={dept} />
                  <span className="text-xs font-semibold text-[#182633] capitalize">{dept} Workload</span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/studio?dept=${dept}`)}
                  className="text-xs text-[#167B80] hover:underline inline-flex items-center gap-1"
                >
                  Open worklist <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="bg-[#F7F8FA] rounded p-2 border border-[#E3E8ED]">
                  <div className="text-base font-semibold">{w.total}</div>
                  <div className="text-[10px] text-[#64748B]">Total Cases</div>
                </div>
                <div className="bg-[#F7F8FA] rounded p-2 border border-[#E3E8ED]">
                  <div className="text-base font-semibold text-sky-700">{w.in_progress}</div>
                  <div className="text-[10px] text-[#64748B]">Draft / New</div>
                </div>
                <div className="bg-[#F7F8FA] rounded p-2 border border-[#E3E8ED]">
                  <div className="text-base font-semibold text-amber-700">{w.pending}</div>
                  <div className="text-[10px] text-[#64748B]">Pending Review</div>
                </div>
                <div className="bg-[#F7F8FA] rounded p-2 border border-[#E3E8ED]">
                  <div className="text-base font-semibold text-emerald-700">{w.completed}</div>
                  <div className="text-[10px] text-[#64748B]">Approved</div>
                </div>
              </div>
              <div className="w-full h-1.5 bg-[#E3E8ED] rounded overflow-hidden">
                <div className="h-full bg-[#167B80]" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )
        })}
      </div>

      {/* Main grid: Recent Cases + Pending Approvals + Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Recent Cases */}
        <div className="card xl:col-span-2 overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E3E8ED] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#182633]">Recent Examinations & Cases</h2>
            <button type="button" onClick={() => navigate('/patients')} className="text-xs text-[#167B80] hover:underline">
              View all patients
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8FA] text-[#64748B] border-b border-[#E3E8ED]">
                <tr>
                  <th className="px-3.5 py-2 font-medium">Accession</th>
                  <th className="px-3.5 py-2 font-medium">Patient</th>
                  <th className="px-3.5 py-2 font-medium">Examination</th>
                  <th className="px-3.5 py-2 font-medium">Priority</th>
                  <th className="px-3.5 py-2 font-medium">Status</th>
                  <th className="px-3.5 py-2 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E8ED]">
                {recent_cases.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-xs text-[#64748B]">
                      No examinations yet. Register a patient and create your first case to get started.
                    </td>
                  </tr>
                ) : (
                  recent_cases.map((c: any) => (
                    <tr key={c.id} className="hover:bg-[#FAFBFD]">
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#426B8A]">{c.accession}</td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-medium text-[#182633]">{c.patient?.name}</div>
                        <div className="text-[11px] text-[#64748B]">
                          {c.patient?.mrn} · {c.patient?.age}Y/{c.patient?.sex?.[0]}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="text-[#182633]">{c.description}</div>
                        <div className="text-[11px] text-[#64748B] capitalize">
                          {c.department} · {c.modality}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <StatusBadge status={c.priority} />
                      </td>
                      <td className="px-3.5 py-2.5">
                        <StatusBadge status={c.report?.status || c.status} label={c.report?.status_label} />
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openCaseInStudio(c.id, c.report?.id)}
                          className="btn-secondary text-[11px] py-1 px-2"
                        >
                          {c.report ? 'Open Studio' : 'Start Report'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right rail: Pending approvals & Recent activity */}
        <div className="space-y-4">
          <div className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E3E8ED] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#182633]">Pending Specialist Approvals</h2>
              <button
                type="button"
                onClick={() => navigate('/reports?tab=pending')}
                className="text-xs text-[#167B80] hover:underline"
              >
                Open queue
              </button>
            </div>
            <div className="divide-y divide-[#E3E8ED]">
              {pending_approvals.length === 0 ? (
                <div className="p-4 text-xs text-[#64748B]">No reports currently awaiting approval.</div>
              ) : (
                pending_approvals.map((item: any) => (
                  <div key={item.report_id} className="p-3 flex items-start justify-between gap-2 hover:bg-[#FAFBFD]">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#182633] truncate">{item.patient_name}</div>
                      <div className="text-[11px] text-[#64748B] truncate">
                        {item.accession} · {item.description}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5">
                        <StatusBadge status={item.department} />
                        {item.critical_issues > 0 && (
                          <span className="badge bg-red-50 text-red-700 border-red-200 text-[10px]">
                            {item.critical_issues} critical
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/review/${item.report_id}`)}
                      className="btn-primary text-[11px] py-1 px-2 shrink-0"
                    >
                      Review
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E3E8ED]">
              <h2 className="text-sm font-semibold text-[#182633]">Recent Audit Activity</h2>
            </div>
            <div className="divide-y divide-[#E3E8ED] max-h-64 overflow-y-auto">
              {recent_activity.length === 0 ? (
                <div className="p-4 text-xs text-[#64748B]">No activity recorded yet.</div>
              ) : (
                recent_activity.map((a: any) => (
                  <div key={a.id} className="px-3.5 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#182633]">{a.user}</span>
                      <span className="text-[10px] text-[#64748B]">{new Date(a.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      <span className="font-mono text-[#426B8A]">{a.action}</span>
                      {a.detail ? ` — ${a.detail}` : ''}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

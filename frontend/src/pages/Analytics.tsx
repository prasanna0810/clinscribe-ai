import { useEffect, useState } from 'react'
import { BarChart3, Clock, FileCheck, Pencil } from 'lucide-react'
import { api } from '../api'
import { useApp } from '../context/AppContext'

export function Analytics() {
  const { department, notify } = useApp()
  const [days, setDays] = useState(14)
  const [data, setData] = useState<any>(null)

  useEffect(() => {
    api
      .analytics(department, days)
      .then(setData)
      .catch((e) => notify(e.message || 'Failed to load analytics', 'error'))
  }, [department, days, notify])

  if (!data) return <div className="p-8 text-xs text-[#64748B]">Loading analytics...</div>

  const { summary, daily_volume, by_department, by_status, by_modality, validation_triggers } = data
  const maxDay = Math.max(1, ...daily_volume.map((d: any) => d.total))
  const maxStatus = Math.max(1, ...by_status.map((s: any) => s.count))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-[#182633]">Operational Analytics</h1>
          <p className="text-xs text-[#64748B]">
            All figures are computed directly from stored clinical records (no synthetic chart fabrication).
          </p>
        </div>
        <select className="input py-1 text-xs w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>Last 7 days</option>
          <option value={14}>Last 14 days</option>
          <option value={30}>Last 30 days</option>
        </select>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="card p-3.5">
          <div className="flex items-center justify-between text-xs text-[#64748B] mb-1">
            <span>Total Reports</span>
            <BarChart3 className="w-4 h-4 text-[#167B80]" />
          </div>
          <div className="text-xl font-semibold text-[#182633]">{summary.total_reports}</div>
          <div className="text-[11px] text-[#64748B]">{summary.pending_review} awaiting review</div>
        </div>
        <div className="card p-3.5">
          <div className="flex items-center justify-between text-xs text-[#64748B] mb-1">
            <span>Approved / Finalized</span>
            <FileCheck className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-xl font-semibold text-[#182633]">{summary.approved_or_finalized}</div>
          <div className="text-[11px] text-[#64748B]">
            {summary.total_reports
              ? `${Math.round((summary.approved_or_finalized / summary.total_reports) * 100)}% completion rate`
              : '—'}
          </div>
        </div>
        <div className="card p-3.5">
          <div className="flex items-center justify-between text-xs text-[#64748B] mb-1">
            <span>Avg Turnaround Time</span>
            <Clock className="w-4 h-4 text-[#426B8A]" />
          </div>
          <div className="text-xl font-semibold text-[#182633]">
            {summary.avg_turnaround_min != null ? `${summary.avg_turnaround_min} min` : '—'}
          </div>
          <div className="text-[11px] text-[#64748B]">
            Review time: {summary.avg_review_min != null ? `${summary.avg_review_min} min` : '—'}
          </div>
        </div>
        <div className="card p-3.5">
          <div className="flex items-center justify-between text-xs text-[#64748B] mb-1">
            <span>Clinician Corrections</span>
            <Pencil className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-semibold text-[#182633]">{summary.total_corrections}</div>
          <div className="text-[11px] text-[#64748B]">{summary.avg_corrections_per_report} edits / report</div>
        </div>
      </div>

      {/* Daily Volume Bar Chart */}
      <div className="card p-4">
        <h2 className="text-sm font-semibold text-[#182633] mb-3">Reports Generated Per Day</h2>
        <div className="flex items-end gap-2 h-40 pt-4">
          {daily_volume.map((d: any) => (
            <div key={d.date} className="flex-1 flex flex-col items-center gap-1 min-w-0">
              <span className="text-[10px] text-[#64748B]">{d.total || ''}</span>
              <div className="w-full bg-[#F1F5F9] rounded-t h-28 flex flex-col justify-end overflow-hidden">
                <div
                  className="bg-[#167B80] w-full transition-all"
                  style={{ height: `${Math.round((d.total / maxDay) * 100)}%` }}
                  title={`${d.date}: ${d.total} total (${d.radiology} rad, ${d.pathology} path)`}
                />
              </div>
              <span className="text-[10px] text-[#64748B] truncate w-full text-center">{d.date.slice(5)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* By Department */}
        <div className="card p-4 space-y-3">
          <h2 className="text-sm font-semibold text-[#182633]">Department Performance</h2>
          <div className="space-y-2.5">
            {by_department.map((d: any) => (
              <div key={d.department} className="p-3 rounded border border-[#E3E8ED] bg-[#FAFBFD] flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold capitalize text-[#182633]">{d.department}</div>
                  <div className="text-[11px] text-[#64748B]">
                    Avg TAT: {d.avg_turnaround_min != null ? `${d.avg_turnaround_min} min` : '—'}
                  </div>
                </div>
                <div className="text-lg font-semibold text-[#167B80]">{d.count}</div>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-[#E3E8ED]">
            <div className="text-xs font-semibold text-[#182633] mb-2">By Modality</div>
            <div className="flex flex-wrap gap-1.5">
              {by_modality.map((m: any) => (
                <span key={m.modality} className="badge bg-[#F7F8FA] text-[#334155] border-[#E3E8ED]">
                  {m.modality}: {m.count}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Status Distribution */}
        <div className="card p-4 space-y-3">
          <h2 className="text-sm font-semibold text-[#182633]">Report Status Distribution</h2>
          <div className="space-y-2.5">
            {by_status.map((s: any) => (
              <div key={s.status} className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#334155]">{s.label}</span>
                  <span className="font-semibold text-[#182633]">{s.count}</span>
                </div>
                <div className="h-2 bg-[#F1F5F9] rounded overflow-hidden">
                  <div className="h-full bg-[#426B8A]" style={{ width: `${Math.round((s.count / maxStatus) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Validation Engine Triggers */}
        <div className="card p-4 space-y-3">
          <h2 className="text-sm font-semibold text-[#182633]">Validation Checks Triggered</h2>
          {validation_triggers.length === 0 ? (
            <div className="text-xs text-[#64748B]">No validation issues logged yet.</div>
          ) : (
            <div className="divide-y divide-[#E3E8ED]">
              {validation_triggers.map((v: any) => (
                <div key={v.code} className="py-2 flex items-center justify-between text-xs">
                  <span className="font-mono text-[11px] text-[#334155]">{v.code}</span>
                  <span className="badge bg-amber-50 text-amber-800 border-amber-200">{v.count}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

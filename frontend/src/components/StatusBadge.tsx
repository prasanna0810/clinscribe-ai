export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const styles: Record<string, string> = {
    draft: 'bg-slate-100 text-slate-700 border-slate-200',
    scheduled: 'bg-slate-100 text-slate-600 border-slate-200',
    in_progress: 'bg-sky-50 text-sky-800 border-sky-200',
    awaiting_structuring: 'bg-sky-50 text-sky-800 border-sky-200',
    awaiting_review: 'bg-amber-50 text-amber-800 border-amber-200',
    reported: 'bg-amber-50 text-amber-800 border-amber-200',
    changes_requested: 'bg-orange-50 text-orange-800 border-orange-200',
    approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    finalized: 'bg-[#E9F4F4] text-[#116165] border-[#B8DBDC]',
    completed: 'bg-[#E9F4F4] text-[#116165] border-[#B8DBDC]',
    stat: 'bg-red-50 text-red-700 border-red-200',
    urgent: 'bg-amber-50 text-amber-800 border-amber-200',
    routine: 'bg-slate-50 text-slate-600 border-slate-200',
    critical: 'bg-red-50 text-red-700 border-red-200',
    warning: 'bg-amber-50 text-amber-800 border-amber-200',
    info: 'bg-sky-50 text-sky-700 border-sky-200',
    radiology: 'bg-[#EEF4F8] text-[#2F536E] border-[#D1E0EB]',
    pathology: 'bg-[#F3F0F7] text-[#4E3D6B] border-[#DFD8EC]',
  }
  const text = label || status.replace(/_/g, ' ')
  return <span className={`badge capitalize ${styles[status] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>{text}</span>
}

export function SourceBadge({ source, simulated }: { source: string; simulated?: boolean }) {
  if (source === 'empty') return null
  const map: Record<string, { label: string; cls: string }> = {
    manual: { label: 'Manual', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
    dictated: { label: 'Dictated', cls: 'bg-[#E9F4F4] text-[#116165] border-[#B8DBDC]' },
    rule_structured: { label: 'Demo Structured (Simulated)', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
    ai_structured: {
      label: simulated ? 'Demo Structured' : 'AI Structured',
      cls: 'bg-sky-50 text-sky-800 border-sky-200',
    },
    edited: { label: 'Clinician Edited', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    template_phrase: { label: 'Template Phrase', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  }
  const item = map[source] || { label: source, cls: 'bg-slate-100 text-slate-600 border-slate-200' }
  return <span className={`badge text-[10px] ${item.cls}`}>{item.label}</span>
}

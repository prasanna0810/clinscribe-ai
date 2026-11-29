export interface User {
  id: number
  name: string
  email: string
  role: 'admin' | 'radiologist' | 'pathologist' | 'attendant'
  department: string
  qualification: string
  registration_no: string
  active: boolean
  created_at?: string
}

export interface ReportBrief {
  id: number
  status: string
  status_label: string
  version: number
  updated_at: string
  open_issues: number
}

export interface PatientBrief {
  id: number
  mrn: string
  name: string
  age: number
  sex: string
  clinical_history?: string
  referring_clinician?: string
}

export interface CaseItem {
  id: number
  accession: string
  patient_id: number
  department: 'radiology' | 'pathology'
  modality: string
  template_key: string
  description: string
  clinical_indication: string
  referring_clinician: string
  priority: 'routine' | 'urgent' | 'stat'
  exam_date: string
  status: string
  created_at: string
  report: ReportBrief | null
  patient?: PatientBrief
}

export interface Patient {
  id: number
  mrn: string
  name: string
  age: number
  sex: string
  dob: string
  phone: string
  email: string
  address: string
  referring_clinician: string
  clinical_history: string
  created_at: string
  updated_at: string
  case_count: number
  last_exam: string | null
  last_case: CaseItem | null
  departments: string[]
  cases?: CaseItem[]
}

export interface ReportSection {
  id: number
  key: string
  title: string
  group: 'header' | 'findings' | 'impression' | 'recommendations' | 'synoptic'
  required: boolean
  content: string
  source: 'empty' | 'manual' | 'dictated' | 'rule_structured' | 'ai_structured' | 'edited' | 'template_phrase'
  ai_content: string
  kind: 'text' | 'field'
}

export interface TranscriptSegment {
  start: number
  end: number
  text: string
  avg_logprob?: number
  no_speech_prob?: number
  unclear?: boolean
}

export interface Transcript {
  id: number
  original_text: string
  edited_text: string
  engine: string
  model: string
  simulated: boolean
  language: string
  duration_sec: number
  has_audio: boolean
  status: string
  confidence: number | null
  segments: TranscriptSegment[]
  created_at: string
  updated_at: string
}

export interface ValidationIssue {
  id: number
  code: string
  severity: 'critical' | 'warning' | 'info'
  section_key: string
  message: string
  suggestion: string
  status: 'open' | 'acknowledged' | 'resolved'
  note: string
}

export interface ReportVersion {
  id: number
  version: number
  status: string
  reason: string
  created_at: string
  created_by: User | null
  snapshot: {
    status: string
    template_key: string
    sections: { key: string; title: string; content: string; source: string }[]
    transcript: string
  }
}

export interface ApprovalRecord {
  id: number
  action: string
  version: number
  comment: string
  created_at: string
  user: User | null
}

export interface ReportDetail {
  id: number
  status: string
  status_label: string
  version: number
  template_key: string
  template_name: string
  structured_by: string
  structured_simulated: boolean
  corrections_count: number
  editable: boolean
  created_at: string
  updated_at: string
  submitted_at: string | null
  approved_at: string | null
  finalized_at: string | null
  created_by: User | null
  approved_by: User | null
  case: CaseItem
  patient: PatientBrief
  sections: ReportSection[]
  transcripts: Transcript[]
  issues: ValidationIssue[]
  versions: ReportVersion[]
  approvals: ApprovalRecord[]
  phrases: string[]
}

export interface ReportListItem {
  id: number
  status: string
  status_label: string
  version: number
  template_key: string
  updated_at: string
  submitted_at: string | null
  approved_at: string | null
  finalized_at: string | null
  approved_by: string | null
  created_by: string | null
  impression: string
  structured_simulated: boolean
  open_issues: number
  critical_issues: number
  case: CaseItem
}

export interface Template {
  id: number
  key: string
  name: string
  department: 'radiology' | 'pathology'
  modality: string
  sections: { key: string; title: string; group: string; required: boolean; kind?: string }[]
  phrases: string[]
  sample_dictation: string
  active: boolean
}

export interface AIStatus {
  app_mode: 'demo' | 'local_ai'
  allow_mode_switch: boolean
  local_ai_ready: boolean
  whisper: {
    engine: string
    installed: boolean
    message: string
    model: string
    loaded: boolean
    language: string
    auto_download: boolean
    device: string
    compute_type: string
  }
  ollama: {
    url: string
    model: string
    reachable: boolean
    models: string[]
    model_available: boolean
    message: string
  }
  structuring_engine: string
  transcription_engine: string
  database: string
  checked_at: string
  languages: { code: string; label: string }[]
  whisper_models: string[]
}

export interface VoiceAction {
  action: 'navigate' | 'search' | 'ui_event' | 'confirm' | 'blocked' | 'unknown'
  label: string
  path: string
  query: string
  event: string
  requires_confirmation: boolean
  message: string
}

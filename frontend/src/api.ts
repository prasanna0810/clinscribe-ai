import type {
  AIStatus,
  CaseItem,
  Patient,
  ReportDetail,
  ReportListItem,
  Template,
  User,
  VoiceAction,
} from './types'

let currentUserId: number | null = null

export function setApiUserId(id: number | null) {
  currentUserId = id
}

export class ApiError extends Error {
  status: number
  detail: unknown
  constructor(status: number, message: string, detail?: unknown) {
    super(message)
    this.status = status
    this.detail = detail
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (currentUserId !== null) {
    headers.set('X-User-Id', String(currentUserId))
  }
  if (!(init.body instanceof FormData) && !headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json')
  }
  const resp = await fetch(path, { ...init, headers })
  if (!resp.ok) {
    let message = `Request failed (${resp.status})`
    let detail: unknown = null
    try {
      const data = await resp.json()
      detail = data?.detail ?? data
      if (typeof detail === 'string') message = detail
      else if (detail && typeof detail === 'object' && 'message' in detail) {
        message = String((detail as { message: string }).message)
      }
    } catch {
      // ignore non-json error bodies
    }
    throw new ApiError(resp.status, message, detail)
  }
  if (resp.status === 204) return undefined as T
  return resp.json() as Promise<T>
}

const qs = (params: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') p.set(k, String(v))
  })
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const api = {
  // Dashboard & analytics
  dashboard: (department = '', days = 30) => request<any>(`/api/dashboard${qs({ department, days })}`),
  analytics: (department = '', days = 14) => request<any>(`/api/analytics${qs({ department, days })}`),

  // Patients
  listPatients: (params: { q?: string; department?: string; date_from?: string; date_to?: string } = {}) =>
    request<Patient[]>(`/api/patients${qs(params)}`),
  getPatient: (id: number) => request<Patient>(`/api/patients/${id}`),
  extractPatientVoice: (form: FormData) =>
    request<{
      transcript: string
      fields: {
        name: string
        age: number | null
        sex: string
        dob: string
        phone: string
        referring_clinician: string
        address: string
        clinical_history: string
      }
      extracted_keys: string[]
      skipped_keys: string[]
    }>('/api/patients/extract-voice', { method: 'POST', body: form }),
  createPatient: (body: Record<string, unknown>) =>
    request<Patient>('/api/patients', { method: 'POST', body: JSON.stringify(body) }),
  updatePatient: (id: number, body: Record<string, unknown>) =>
    request<Patient>(`/api/patients/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deletePatient: (id: number) =>
    request<{ ok: boolean }>(`/api/patients/${id}?confirm=true`, { method: 'DELETE' }),

  // Cases
  listCases: (params: { department?: string; status?: string; q?: string; priority?: string } = {}) =>
    request<CaseItem[]>(`/api/cases${qs(params)}`),
  createCase: (body: Record<string, unknown>) =>
    request<CaseItem>('/api/cases', { method: 'POST', body: JSON.stringify(body) }),
  openReport: (caseId: number) => request<ReportDetail>(`/api/cases/${caseId}/report`, { method: 'POST' }),

  // Reports
  listReports: (params: { status?: string; department?: string; q?: string } = {}) =>
    request<ReportListItem[]>(`/api/reports${qs(params)}`),
  getReport: (id: number) => request<ReportDetail>(`/api/reports/${id}`),
  updateSections: (id: number, sections: { key: string; content: string; source?: string }[]) =>
    request<ReportDetail>(`/api/reports/${id}/sections`, { method: 'PUT', body: JSON.stringify({ sections }) }),
  switchTemplate: (id: number, template_key: string) =>
    request<ReportDetail>(`/api/reports/${id}/template`, { method: 'PUT', body: JSON.stringify({ template_key }) }),
  addDictation: (id: number, form: FormData) =>
    request<ReportDetail>(`/api/reports/${id}/dictation`, { method: 'POST', body: form }),
  updateTranscript: (reportId: number, transcriptId: number, edited_text: string) =>
    request<ReportDetail>(`/api/reports/${reportId}/transcripts/${transcriptId}`, {
      method: 'PUT',
      body: JSON.stringify({ edited_text }),
    }),
  retranscribe: (reportId: number, transcriptId: number) =>
    request<ReportDetail>(`/api/reports/${reportId}/transcripts/${transcriptId}/retranscribe`, { method: 'POST' }),
  structureReport: (id: number, body: { mode: 'fill_empty' | 'replace_all'; transcript?: string }) =>
    request<ReportDetail & { structuring?: any }>(`/api/reports/${id}/structure`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  validateReport: (id: number) => request<ReportDetail>(`/api/reports/${id}/validate`, { method: 'POST' }),
  acknowledgeIssue: (reportId: number, issueId: number, note: string) =>
    request<ReportDetail>(`/api/reports/${reportId}/issues/${issueId}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),
  reopenIssue: (reportId: number, issueId: number) =>
    request<ReportDetail>(`/api/reports/${reportId}/issues/${issueId}/reopen`, { method: 'POST' }),
  submitReport: (id: number) => request<ReportDetail>(`/api/reports/${id}/submit`, { method: 'POST' }),
  requestChanges: (id: number, comment: string) =>
    request<ReportDetail>(`/api/reports/${id}/request-changes`, { method: 'POST', body: JSON.stringify({ comment }) }),
  approveReport: (id: number, body: { confirm: boolean; checklist: Record<string, boolean>; comment?: string }) =>
    request<ReportDetail>(`/api/reports/${id}/approve`, { method: 'POST', body: JSON.stringify(body) }),
  finalizeReport: (id: number) =>
    request<ReportDetail>(`/api/reports/${id}/finalize`, { method: 'POST', body: JSON.stringify({ confirm: true }) }),
  reviseReport: (id: number, reason: string) =>
    request<ReportDetail>(`/api/reports/${id}/revise`, { method: 'POST', body: JSON.stringify({ reason }) }),
  pdfUrl: (id: number) => `/api/reports/${id}/pdf`,
  audioUrl: (reportId: number, transcriptId: number) => `/api/reports/${reportId}/transcripts/${transcriptId}/audio`,

  // Templates
  listTemplates: (department = '') => request<Template[]>(`/api/templates${qs({ department })}`),
  updateTemplate: (key: string, body: Record<string, unknown>) =>
    request<Template>(`/api/templates/${key}`, { method: 'PUT', body: JSON.stringify(body) }),

  // AI & Voice
  aiStatus: () => request<AIStatus>('/api/ai/status'),
  transcribeField: (form: FormData) =>
    request<{ text: string; engine: string; model: string; simulated: boolean }>('/api/transcribe', {
      method: 'POST',
      body: form,
    }),
  voiceCommand: (text: string) =>
    request<VoiceAction>('/api/voice/command', { method: 'POST', body: JSON.stringify({ text }) }),
  voiceExamples: () => request<string[]>('/api/voice/examples'),

  // Users, Settings & Audit
  listUsers: () => request<User[]>('/api/users'),
  bootstrapUser: (body: Record<string, unknown>) =>
    request<User>('/api/users/bootstrap', { method: 'POST', body: JSON.stringify(body) }),
  createUser: (body: Record<string, unknown>) =>
    request<User>('/api/users', { method: 'POST', body: JSON.stringify(body) }),
  updateUser: (id: number, body: Record<string, unknown>) =>
    request<User>(`/api/users/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  getSettings: () => request<any>('/api/settings'),
  updateSettings: (patch: Record<string, unknown>) =>
    request<any>('/api/settings', { method: 'PUT', body: JSON.stringify(patch) }),
  auditLog: (limit = 50) => request<any[]>(`/api/audit?limit=${limit}`),
}

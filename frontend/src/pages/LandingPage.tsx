import { useNavigate } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Cpu,
  FileCheck2,
  FileText,
  Mic,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserPlus,
} from 'lucide-react'
import { useApp } from '../context/AppContext'

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Register Patient & Select Study',
    icon: UserPlus,
    desc: 'Register a patient via voice or manual entry and select a Radiology (CT, MRI, US, X-Ray) or Pathology (Histopathology, Biopsy, Cytology, Synoptic) template in one step.',
  },
  {
    step: '02',
    title: 'Dictate Naturally or Type',
    icon: Mic,
    desc: 'Speak findings hands-free with local faster-whisper speech recognition—or type and edit manually at any point without losing previous edits.',
  },
  {
    step: '03',
    title: 'AI Structuring & Safety Validation',
    icon: Sparkles,
    desc: 'Local Qwen2.5 (via Ollama) organizes dictation into structured clinical sections, followed by an independent deterministic Python engine checking laterality, measurements, negations, and missing fields.',
  },
  {
    step: '04',
    title: 'Specialist Approval & PDF Export',
    icon: FileCheck2,
    desc: 'Authorized specialists verify the structured report against the original transcript, complete the mandatory sign-off checklist, and generate a formatted clinical PDF.',
  },
]

const VOICE_CAPABILITIES = [
  { area: 'Every Form & Search Bar', detail: 'Inline microphone controls on patient registration, clinical history, search filters, comments, and settings alongside manual typing.' },
  { area: 'Reporting Studio Dictation', detail: 'Full-report audio capture with pause/resume, playback, editable transcript, and per-section voice dictation.' },
  { area: 'Global Voice Navigation', detail: 'Header voice assistant to jump between Dashboard, Patients, Reporting Studio, Pending Approvals, Archive, Analytics, and Settings.' },
  { area: 'Clinical Safety Guardrails', detail: 'Never always-on. Sensitive operations (report approval, deletion, patient identity changes) always require explicit manual confirmation.' },
]

export function LandingPage() {
  const navigate = useNavigate()
  const { users, aiStatus } = useApp()
  const hasProfile = users.length > 0

  const handleEnter = () => {
    try {
      sessionStorage.setItem('clinscribe_seen_welcome', '1')
    } catch {
      // ignore
    }
    navigate(hasProfile ? '/' : '/setup')
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#182633] flex flex-col">
      {/* Top Bar */}
      <header className="h-14 bg-white border-b border-[#E3E8ED] px-4 md:px-8 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded bg-[#167B80] flex items-center justify-center text-white">
            <Stethoscope className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold leading-tight">ClinScribe AI</div>
            <div className="text-[11px] text-[#64748B]">Clinical Voice Documentation Workstation</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {aiStatus && (
            <span
              className={`badge text-[11px] hidden sm:inline-flex ${
                aiStatus.app_mode === 'local_ai'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              <Activity className="w-3 h-3" />
              {aiStatus.app_mode === 'local_ai'
                ? `Local AI (${aiStatus.ollama.model} + Whisper)`
                : 'Demo Mode'}
            </span>
          )}
          <button type="button" onClick={handleEnter} className="btn-primary py-1.5 px-3.5 text-xs">
            {hasProfile ? 'Open Workstation' : 'Set Up & Launch'} <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 md:px-8 py-8 space-y-8">
        {/* Hero / Clinical Overview */}
        <section className="card p-6 md:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded bg-[#E9F4F4] text-[#116165] border border-[#B8DBDC]">
              <ShieldCheck className="w-3.5 h-3.5" /> Voice-First · Privacy-Preserving · Local Open-Source AI
            </div>
            <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#182633]">
              From Clinical Voice Dictation to Verified Radiology & Pathology Reports
            </h1>
            <p className="text-sm text-[#475569] leading-relaxed">
              ClinScribe AI streamlines diagnostic reporting by pairing local speech recognition (<strong>faster-whisper</strong>)
              and open-weight clinical structuring (<strong>Qwen2.5 via Ollama</strong>) with deterministic clinical safety
              validation, mandatory specialist approval, and formatted PDF export.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button type="button" onClick={handleEnter} className="btn-primary py-2.5 px-5 text-xs">
                {hasProfile ? 'Enter Clinical Workstation' : 'Set Up Your Clinician Profile'}{' '}
                <ArrowRight className="w-4 h-4" />
              </button>
              {hasProfile && (
                <button
                  type="button"
                  onClick={() => navigate('/studio')}
                  className="btn-secondary py-2.5 px-4 text-xs"
                >
                  <Mic className="w-3.5 h-3.5 text-[#167B80]" /> Go to Reporting Studio
                </button>
              )}
            </div>
          </div>

          {/* Live Engine Readiness Card */}
          <div className="bg-[#FAFBFD] border border-[#E3E8ED] rounded-md p-4 w-full lg:w-80 shrink-0 space-y-2.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[#182633] border-b border-[#E3E8ED] pb-2">
              <Cpu className="w-4 h-4 text-[#167B80]" /> Live System Readiness
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Speech Engine</span>
              <span className="font-medium text-[#182633]">
                {aiStatus?.whisper.installed ? `faster-whisper (${aiStatus.whisper.model})` : 'Demo sample'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Clinical LLM</span>
              <span className="font-medium text-[#182633]">
                {aiStatus?.ollama.model_available ? aiStatus.ollama.model : 'Rule-based fallback'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Validation Engine</span>
              <span className="font-medium text-emerald-700 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Deterministic Active
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Database</span>
              <span className="font-mono text-[#426B8A]">{aiStatus?.database || 'SQLite'}</span>
            </div>
          </div>
        </section>

        {/* How the Application Works */}
        <section className="space-y-3">
          <div>
            <h2 className="text-base font-semibold text-[#182633]">How ClinScribe AI Works</h2>
            <p className="text-xs text-[#64748B]">
              A structured 4-step clinical reporting pipeline designed so specialists never lose control of clinical meaning.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {WORKFLOW_STEPS.map(({ step, title, icon: Icon, desc }) => (
              <div key={step} className="card p-4 space-y-2.5 flex flex-col">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[#167B80] bg-[#E9F4F4] px-2 py-0.5 rounded">
                    STEP {step}
                  </span>
                  <Icon className="w-4 h-4 text-[#426B8A]" />
                </div>
                <h3 className="text-sm font-semibold text-[#182633]">{title}</h3>
                <p className="text-xs text-[#64748B] leading-relaxed flex-1">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Voice + Manual Across All Screens */}
        <section className="card p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#E3E8ED] pb-3">
            <Mic className="w-4 h-4 text-[#167B80]" />
            <div>
              <h2 className="text-sm font-semibold text-[#182633]">Voice-Automated & Manual Input on Every Screen</h2>
              <p className="text-xs text-[#64748B]">
                Dictate into any form, search bar, or report section—and switch freely to manual editing at any moment.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {VOICE_CAPABILITIES.map((c) => (
              <div key={c.area} className="p-3 rounded border border-[#E3E8ED] bg-[#FAFBFD]">
                <div className="text-xs font-semibold text-[#182633] flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#167B80]" /> {c.area}
                </div>
                <p className="text-xs text-[#64748B] mt-1 leading-relaxed">{c.detail}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E3E8ED] bg-white px-4 md:px-8 py-3 text-[11px] text-[#64748B] flex flex-wrap items-center justify-between gap-2">
        <span>ClinScribe AI — Clinical Voice Documentation Prototype</span>
        <span>Not a certified medical device. Specialist review and explicit approval are mandatory.</span>
      </footer>
    </div>
  )
}

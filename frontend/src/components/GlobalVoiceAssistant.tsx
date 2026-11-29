import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, Command, Mic, MicOff, Send, X } from 'lucide-react'
import { api } from '../api'
import { useApp } from '../context/AppContext'
import type { VoiceAction } from '../types'

const QUICK_COMMANDS = [
  'Go to dashboard',
  'Open patient registry',
  'Search patient 1001',
  'Open radiology',
  'Open pathology',
  'Show pending reports',
  'Open report archive',
  'Show analytics',
  'Save report',
  'Export PDF',
]

export function GlobalVoiceAssistant() {
  const navigate = useNavigate()
  const { notify, emitVoiceEvent } = useApp()
  const [open, setOpen] = useState(false)
  const [listening, setListening] = useState(false)
  const [commandText, setCommandText] = useState('')
  const [lastResult, setLastResult] = useState<VoiceAction | null>(null)
  const [pendingConfirm, setPendingConfirm] = useState<VoiceAction | null>(null)
  const recognitionRef = useRef<any>(null)

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop()
      } catch {
        // ignore
      }
    }
  }, [])

  const executeCommand = async (raw: string) => {
    const text = raw.trim()
    if (!text) return
    try {
      const action = await api.voiceCommand(text)
      setLastResult(action)
      if (action.action === 'navigate') {
        navigate(action.path)
        notify(`Voice navigation: ${action.label}`, 'success')
        setOpen(false)
      } else if (action.action === 'search') {
        const sep = action.path.includes('?') ? '&' : '?'
        navigate(`${action.path}${sep}q=${encodeURIComponent(action.query)}`)
        notify(`Voice search: "${action.query}"`, 'success')
        setOpen(false)
      } else if (action.action === 'ui_event') {
        if (action.event === 'new-patient') navigate('/patients?new=1')
        else if (action.event === 'new-case') navigate('/patients?newCase=1')
        else emitVoiceEvent(action.event)
        notify(`Voice command: ${action.label}`, 'info')
        setOpen(false)
      } else if (action.action === 'confirm') {
        setPendingConfirm(action)
      } else if (action.action === 'blocked') {
        notify(action.message, 'warning')
      } else {
        notify(action.message, 'warning')
      }
    } catch (err: any) {
      notify(err?.message || 'Could not process voice command', 'error')
    }
  }

  const toggleSpeech = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SR) {
      notify('Browser speech recognition is unavailable here. Type or click a command below.', 'info')
      return
    }
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }
    const rec = new SR()
    rec.lang = 'en-IN'
    rec.interimResults = false
    rec.maxAlternatives = 1
    rec.onresult = (e: any) => {
      const transcript = e.results?.[0]?.[0]?.transcript || ''
      setCommandText(transcript)
      setListening(false)
      if (transcript) executeCommand(transcript)
    }
    rec.onerror = () => {
      setListening(false)
      notify('Could not capture speech. Type or click a command instead.', 'warning')
    }
    rec.onend = () => setListening(false)
    recognitionRef.current = rec
    setListening(true)
    rec.start()
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium border transition-colors ${
          open || listening
            ? 'bg-[#167B80] text-white border-[#167B80]'
            : 'bg-white text-[#182633] border-[#E3E8ED] hover:bg-[#F7F8FA]'
        }`}
        title="Voice Navigation Assistant (explicit activation only)"
      >
        <Mic className="w-3.5 h-3.5" />
        <span className="hidden md:inline">Voice Assistant</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-96 max-w-[92vw] card p-3.5 z-50 shadow-lg">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#182633]">
              <Command className="w-3.5 h-3.5 text-[#167B80]" />
              Global Voice Navigation
            </div>
            <button type="button" onClick={() => setOpen(false)} className="text-[#64748B] hover:text-[#182633]">
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[11px] text-[#64748B] mb-2.5">
            Explicit activation only — never always-on. Sensitive actions (approval, deletion, identity edits) require manual confirmation.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              executeCommand(commandText)
            }}
            className="flex items-center gap-1.5 mb-2.5"
          >
            <button
              type="button"
              onClick={toggleSpeech}
              className={`btn px-2.5 py-1.5 ${listening ? 'bg-red-600 text-white' : 'btn-primary'}`}
              title="Speak a navigation command"
            >
              {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {listening ? 'Listening...' : 'Speak'}
            </button>
            <input
              className="input text-xs flex-1"
              value={commandText}
              onChange={(e) => setCommandText(e.target.value)}
              placeholder="Or type a command, e.g. Open patient registry"
            />
            <button type="submit" className="btn-secondary px-2" title="Run command">
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>

          {pendingConfirm && (
            <div className="mb-2.5 p-2.5 rounded border border-amber-200 bg-amber-50 text-xs text-amber-900 space-y-2">
              <div className="flex items-start gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>{pendingConfirm.message}</span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigate('/reports?tab=pending')
                    setPendingConfirm(null)
                    setOpen(false)
                  }}
                  className="btn-primary text-[11px]"
                >
                  Open Approval Screen
                </button>
                <button type="button" onClick={() => setPendingConfirm(null)} className="btn-secondary text-[11px]">
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {lastResult && lastResult.action === 'blocked' && (
            <div className="mb-2.5 p-2 rounded border border-red-200 bg-red-50 text-[11px] text-red-800">
              {lastResult.message}
            </div>
          )}

          <div>
            <div className="text-[11px] font-medium text-[#64748B] mb-1.5">Supported commands (click to test):</div>
            <div className="flex flex-wrap gap-1">
              {QUICK_COMMANDS.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => {
                    setCommandText(cmd)
                    executeCommand(cmd)
                  }}
                  className="text-[11px] px-2 py-0.5 rounded border border-[#E3E8ED] bg-[#F7F8FA] text-[#334155] hover:border-[#167B80] hover:text-[#167B80]"
                >
                  {cmd}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { Loader2, Mic, Pause, Play, Square, X } from 'lucide-react'
import { api } from '../api'
import { useApp } from '../context/AppContext'

interface VoiceInputProps {
  value: string
  onChange: (next: string, source?: 'manual' | 'dictated') => void
  fieldHint?: string
  placeholder?: string
  multiline?: boolean
  rows?: number
  disabled?: boolean
  label?: string
  required?: boolean
  compact?: boolean
  inline?: boolean
  inputClassName?: string
}

export function VoiceInput({
  value,
  onChange,
  fieldHint = 'default',
  placeholder,
  multiline = true,
  rows = 3,
  disabled = false,
  label,
  required = false,
  compact = false,
  inline = false,
  inputClassName = '',
}: VoiceInputProps) {
  const { aiStatus, notify } = useApp()
  const [state, setState] = useState<'idle' | 'recording' | 'paused' | 'processing'>('idle')
  const [seconds, setSeconds] = useState(0)
  const [insertMode, setInsertMode] = useState<'append' | 'replace'>('append')
  const [statusNote, setStatusNote] = useState('')

  const mediaRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<number | null>(null)
  const startSecRef = useRef(0)

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current)
      mediaRef.current?.stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  const stopTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }

  const startTimer = () => {
    stopTimer()
    timerRef.current = window.setInterval(() => {
      startSecRef.current += 1
      setSeconds(startSecRef.current)
    }, 1000)
  }

  const applyTranscript = (text: string, simulated: boolean, engine: string) => {
    const clean = text.trim()
    if (!clean) return
    if (insertMode === 'replace' || !value.trim()) {
      onChange(clean, 'dictated')
    } else {
      onChange(`${value.trim()} ${clean}`, 'dictated')
    }
    setStatusNote(
      simulated
        ? 'Demo Mode: sample transcript inserted (simulated — not live speech recognition).'
        : `Transcribed via ${engine}.`
    )
  }

  const startRecording = async () => {
    if (disabled) return
    setStatusNote('')
    chunksRef.current = []
    startSecRef.current = 0
    setSeconds(0)

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      // Fallback in Demo Mode if browser lacks microphone API
      if (aiStatus?.app_mode !== 'local_ai') {
        await insertDemoSample()
        return
      }
      notify('Microphone recording is not supported in this browser.', 'error')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      mediaRef.current = recorder
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }
      recorder.start()
      setState('recording')
      startTimer()
    } catch {
      if (aiStatus?.app_mode !== 'local_ai') {
        setStatusNote('Microphone unavailable — you can use the Demo sample button or type manually.')
      } else {
        notify('Microphone permission denied. Allow microphone access or type manually.', 'error')
      }
    }
  }

  const togglePause = () => {
    const rec = mediaRef.current
    if (!rec) return
    if (state === 'recording' && rec.state === 'recording') {
      rec.pause()
      stopTimer()
      setState('paused')
    } else if (state === 'paused' && rec.state === 'paused') {
      rec.resume()
      startTimer()
      setState('recording')
    }
  }

  const cancelRecording = () => {
    stopTimer()
    const rec = mediaRef.current
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null
      rec.stop()
      rec.stream.getTracks().forEach((t) => t.stop())
    }
    mediaRef.current = null
    chunksRef.current = []
    setState('idle')
    setSeconds(0)
  }

  const stopAndTranscribe = () => {
    const rec = mediaRef.current
    if (!rec) return
    stopTimer()
    setState('processing')
    const duration = startSecRef.current
    rec.onstop = async () => {
      rec.stream.getTracks().forEach((t) => t.stop())
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' })
      const form = new FormData()
      form.append('audio', blob, 'dictation.webm')
      form.append('field_hint', fieldHint)
      form.append('duration', String(duration))
      try {
        const res = await api.transcribeField(form)
        applyTranscript(res.text, res.simulated, res.engine)
      } catch (err: any) {
        notify(err?.message || 'Transcription failed', 'error')
      } finally {
        setState('idle')
        setSeconds(0)
      }
    }
    rec.stop()
  }

  const insertDemoSample = async () => {
    setState('processing')
    const form = new FormData()
    form.append('field_hint', fieldHint)
    try {
      const res = await api.transcribeField(form)
      applyTranscript(res.text, res.simulated, res.engine)
    } catch (err: any) {
      notify(err?.message || 'Could not load demo sample', 'error')
    } finally {
      setState('idle')
    }
  }

  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

  if (inline) {
    return (
      <div className="space-y-1 w-full">
        {label && (
          <label className="label">
            {label} {required && <span className="text-red-600">*</span>}
          </label>
        )}
        <div className="flex items-center gap-1.5">
          <input
            className={`input text-xs flex-1 ${inputClassName}`}
            value={value}
            disabled={disabled}
            required={required}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value, 'manual')}
          />
          {!disabled && state === 'idle' && (
            <button
              type="button"
              onClick={startRecording}
              className="p-1.5 rounded border border-[#167B80]/30 bg-[#E9F4F4] text-[#116165] hover:bg-[#d8ecec] shrink-0"
              title="Dictate into this field"
              aria-label={`Dictate ${label || fieldHint}`}
            >
              <Mic className="w-3.5 h-3.5" />
            </button>
          )}
          {!disabled && (state === 'recording' || state === 'paused') && (
            <div className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 bg-red-50 text-red-700 text-[11px] font-medium shrink-0">
              <span className={`w-2 h-2 rounded-full bg-red-600 ${state === 'recording' ? 'animate-pulse' : ''}`} />
              <span>{fmt(seconds)}</span>
              <button type="button" onClick={stopAndTranscribe} className="p-0.5 hover:bg-red-100 rounded" title="Stop & transcribe">
                <Square className="w-3 h-3 fill-current" />
              </button>
              <button type="button" onClick={cancelRecording} className="p-0.5 hover:bg-red-100 rounded" title="Cancel">
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
          {!disabled && state === 'processing' && (
            <span className="p-1.5 text-[#167B80] shrink-0" title="Transcribing...">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            </span>
          )}
        </div>
        {statusNote && <p className="text-[10px] text-[#64748B]">{statusNote}</p>}
      </div>
    )
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {label ? (
          <label className="text-xs font-medium text-[#334155]">
            {label} {required && <span className="text-red-600">*</span>}
          </label>
        ) : (
          <span />
        )}
        {!disabled && (
          <div className="flex items-center gap-1.5">
            {value.trim() && state === 'idle' && !compact && (
              <button
                type="button"
                onClick={() => setInsertMode((m) => (m === 'append' ? 'replace' : 'append'))}
                className="text-[11px] px-1.5 py-0.5 rounded border border-[#E3E8ED] text-[#64748B] hover:text-[#182633] bg-[#F7F8FA]"
                title="Choose whether dictation appends to or replaces existing text"
              >
                {insertMode === 'append' ? 'Mode: Append' : 'Mode: Replace'}
              </button>
            )}

            {state === 'idle' && (
              <>
                <button
                  type="button"
                  onClick={startRecording}
                  className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded border border-[#167B80]/30 bg-[#E9F4F4] text-[#116165] hover:bg-[#d8ecec]"
                  title="Dictate into this field"
                >
                  <Mic className="w-3 h-3" /> Dictate
                </button>
                {aiStatus?.app_mode !== 'local_ai' && !compact && (
                  <button
                    type="button"
                    onClick={insertDemoSample}
                    className="text-[11px] px-2 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                    title="Insert simulated sample dictation (Demo Mode)"
                  >
                    Demo sample
                  </button>
                )}
              </>
            )}

            {(state === 'recording' || state === 'paused') && (
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-red-200 bg-red-50 text-red-700 text-[11px] font-medium">
                <span className={`w-2 h-2 rounded-full bg-red-600 ${state === 'recording' ? 'animate-pulse' : ''}`} />
                <span>{fmt(seconds)}</span>
                <button type="button" onClick={togglePause} className="p-0.5 hover:bg-red-100 rounded" title="Pause / Resume">
                  {state === 'recording' ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={stopAndTranscribe}
                  className="p-0.5 hover:bg-red-100 rounded text-red-800"
                  title="Stop & transcribe"
                >
                  <Square className="w-3 h-3 fill-current" />
                </button>
                <button type="button" onClick={cancelRecording} className="p-0.5 hover:bg-red-100 rounded" title="Cancel">
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {state === 'processing' && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#167B80] font-medium">
                <Loader2 className="w-3 h-3 animate-spin" /> Transcribing...
              </span>
            )}
          </div>
        )}
      </div>

      {multiline ? (
        <textarea
          className="input text-sm leading-relaxed"
          rows={rows}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value, 'manual')}
        />
      ) : (
        <input
          className="input text-sm"
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value, 'manual')}
        />
      )}

      {statusNote && <p className="text-[11px] text-[#64748B]">{statusNote}</p>}
    </div>
  )
}

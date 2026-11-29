import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Loader2, Mic, Pause, Play, Square, X } from 'lucide-react'
import { api } from '../api'
import { useApp } from '../context/AppContext'

export interface ExtractedPatientFields {
  name: string
  age: number | null
  sex: string
  dob: string
  phone: string
  referring_clinician: string
  address: string
  clinical_history: string
}

interface VoicePatientCaptureProps {
  onExtracted: (fields: ExtractedPatientFields, transcript: string) => void
}

export function VoicePatientCapture({ onExtracted }: VoicePatientCaptureProps) {
  const { notify } = useApp()
  const [state, setState] = useState<'idle' | 'recording' | 'paused' | 'processing'>('idle')
  const [seconds, setSeconds] = useState(0)
  const [lastSummary, setLastSummary] = useState<{ transcript: string; extracted: string[]; skipped: string[] } | null>(
    null
  )

  const mediaRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<number | null>(null)
  const secRef = useRef(0)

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
      secRef.current += 1
      setSeconds(secRef.current)
    }, 1000)
  }

  const startRecording = async () => {
    chunksRef.current = []
    secRef.current = 0
    setSeconds(0)
    setLastSummary(null)
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      notify('Microphone recording is not supported in this browser.', 'error')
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
      setState('recording')
      startTimer()
    } catch {
      notify('Microphone permission denied. Allow microphone access or type fields manually.', 'error')
    }
  }

  const togglePause = () => {
    const rec = mediaRef.current
    if (!rec) return
    if (state === 'recording') {
      rec.pause()
      stopTimer()
      setState('paused')
    } else if (state === 'paused') {
      rec.resume()
      startTimer()
      setState('recording')
    }
  }

  const cancel = () => {
    stopTimer()
    const rec = mediaRef.current
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null
      rec.stop()
      rec.stream.getTracks().forEach((t) => t.stop())
    }
    setState('idle')
    setSeconds(0)
  }

  const stopAndExtract = () => {
    const rec = mediaRef.current
    if (!rec) return
    stopTimer()
    setState('processing')
    rec.onstop = async () => {
      rec.stream.getTracks().forEach((t) => t.stop())
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' })
      const form = new FormData()
      form.append('audio', blob, 'patient_registration.webm')
      try {
        const res = await api.extractPatientVoice(form)
        onExtracted(res.fields, res.transcript)
        setLastSummary({
          transcript: res.transcript,
          extracted: res.extracted_keys,
          skipped: res.skipped_keys,
        })
        notify(`Extracted ${res.extracted_keys.length} field(s) from voice. Missing fields skipped.`, 'success')
      } catch (err: any) {
        notify(err?.message || 'Voice extraction failed', 'error')
      } finally {
        setState('idle')
        setSeconds(0)
      }
    }
    rec.stop()
  }

  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

  return (
    <div className="p-3 rounded border border-[#167B80]/30 bg-[#E9F4F4]/50 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-[#116165]">Single Voice Registration (Whisper + Qwen2.5)</div>
          <p className="text-[11px] text-[#475569]">
            Speak all patient details in one recording — e.g. <em>&ldquo;Ramesh Kumar, 54 male, phone 9848012345, referred by Dr. Sharma, persistent cough for 3 weeks.&rdquo;</em> Unmentioned fields are skipped.
          </p>
        </div>

        {state === 'idle' && (
          <button type="button" onClick={startRecording} className="btn-primary text-xs shrink-0">
            <Mic className="w-3.5 h-3.5" /> Record Patient Details
          </button>
        )}

        {(state === 'recording' || state === 'paused') && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-red-200 bg-red-50 text-red-700 text-xs font-medium shrink-0">
            <span className={`w-2 h-2 rounded-full bg-red-600 ${state === 'recording' ? 'animate-pulse' : ''}`} />
            <span>{fmt(seconds)}</span>
            <button type="button" onClick={togglePause} className="p-0.5 hover:bg-red-100 rounded" title="Pause / Resume">
              {state === 'recording' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={stopAndExtract}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-600 text-white hover:bg-red-700 text-[11px]"
            >
              <Square className="w-2.5 h-2.5 fill-current" /> Extract Fields
            </button>
            <button type="button" onClick={cancel} className="p-0.5 hover:bg-red-100 rounded" title="Cancel">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {state === 'processing' && (
          <span className="inline-flex items-center gap-1.5 text-xs text-[#167B80] font-medium shrink-0">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Transcribing & extracting...
          </span>
        )}
      </div>

      {lastSummary && (
        <div className="bg-white border border-[#E3E8ED] rounded p-2 text-[11px] space-y-1">
          <div className="flex items-center gap-1.5 text-emerald-800 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              Filled: {lastSummary.extracted.length ? lastSummary.extracted.join(', ') : 'none'}
              {lastSummary.skipped.length > 0 && ` · Skipped (not mentioned): ${lastSummary.skipped.join(', ')}`}
            </span>
          </div>
          <div className="text-[#64748B] italic">&ldquo;{lastSummary.transcript}&rdquo;</div>
        </div>
      )}
    </div>
  )
}

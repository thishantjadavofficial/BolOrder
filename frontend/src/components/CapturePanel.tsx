import { useEffect, useRef, useState } from 'react'
import {
  FileAudio,
  Loader2,
  Mic,
  Play,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react'
import type { InputMode } from '../types'
import {
  formatDuration,
  normalizeBlobTo16kMonoWav,
  validateAudioFile,
} from '../utils/audio'

export interface SampleClip {
  id: string
  title: string
  subtitle: string
  inputMode: InputMode
  transcript: string
}

export const SAMPLE_CLIPS: SampleClip[] = [
  {
    id: 'patel_plywood',
    title: 'Patel Hardware · 60s Hinglish Recap',
    subtitle: '50 -> 40 self-correction, missing thickness flagged in amber',
    inputMode: 'recap',
    transcript:
      'Patel Hardware ko kal delivery bhejni hai. 50 sheets—nahi 40 sheets Century Ply Sainik 710 19mm 8x4 BWR rate 115, aur 15 sheets Greenply BWP Marine 7x4 bhi likh lo, 15 days credit.',
  },
  {
    id: 'mehta_packaging',
    title: 'Mehta Exports · Packaging Call Clip',
    subtitle: 'Dedh hazar (1500) boxes, Gujlish/Hinglish call upload',
    inputMode: 'call_upload',
    transcript:
      'Mehta Exports se bol raha hoon. Dedh hazar 5-ply corrugated boxes chahiye 18 by 12 by 10 inch 2-color logo ke saath. Rate 42 chalega, 50% advance, GSM abhi confirm nahi hai.',
  },
]

interface CapturePanelProps {
  processingStage: string | null
  onProcessNormalizedAudio: (params: {
    wavBase64: string
    inputMode: InputMode
    audioUrl: string
    durationSeconds: number
    metaLabel: string
  }) => Promise<void>
  onExtractTranscriptText: (
    transcript: string,
    inputMode: InputMode
  ) => Promise<void>
  onTriggerSampleClip: (clip: SampleClip) => Promise<void>
  onError: (title: string, message: string) => void
}

const MAX_RECAP_SECONDS = 60

export function CapturePanel({
  processingStage,
  onProcessNormalizedAudio,
  onExtractTranscriptText,
  onTriggerSampleClip,
  onError,
}: CapturePanelProps) {
  const [tab, setTab] = useState<'recap' | 'upload' | 'paste'>('recap')
  const [recording, setRecording] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(MAX_RECAP_SECONDS)
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null)
  const [audioMeta, setAudioMeta] = useState<string | null>(null)
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [pastedTranscript, setPastedTranscript] = useState('')

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const rafRef = useRef<number | null>(null)
  const timerRef = useRef<number | null>(null)
  const chunksRef = useRef<BlobPart[]>([])
  const recordingStartRef = useRef<number>(0)
  const isRecordingRef = useRef<boolean>(false)

  useEffect(() => {
    return () => {
      cleanupAudioResources()
    }
  }, [])

  const cleanupAudioResources = () => {
    isRecordingRef.current = false
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {})
      audioCtxRef.current = null
    }
  }

  const drawWaveform = (analyser: AnalyserNode) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const bufferLength = analyser.frequencyBinCount
    const dataArray = new Uint8Array(bufferLength)

    const renderFrame = () => {
      if (!isRecordingRef.current) return
      analyser.getByteFrequencyData(dataArray)
      const { width, height } = canvas
      ctx.clearRect(0, 0, width, height)

      const barCount = 36
      const gap = 4
      const barWidth = (width - gap * (barCount - 1)) / barCount
      const step = Math.max(1, Math.floor(bufferLength / barCount))

      for (let i = 0; i < barCount; i++) {
        const val = dataArray[i * step] / 255
        const barH = Math.max(4, val * (height - 8))
        const x = i * (barWidth + gap)
        const y = (height - barH) / 2
        ctx.fillStyle = '#FF3B30'
        ctx.beginPath()
        ctx.roundRect(x, y, barWidth, barH, 3)
        ctx.fill()
      }
      rafRef.current = requestAnimationFrame(renderFrame)
    }
    rafRef.current = requestAnimationFrame(renderFrame)
  }

  const startRecapRecording = async () => {
    if (processingStage) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      chunksRef.current = []

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext
      const audioCtx = new AudioCtx()
      audioCtxRef.current = audioCtx
      const source = audioCtx.createMediaStreamSource(stream)
      const analyser = audioCtx.createAnalyser()
      analyser.fftSize = 128
      source.connect(analyser)

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : ''

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream)

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data)
      }

      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        })
        cleanupAudioResources()
        setRecording(false)
        setSecondsLeft(MAX_RECAP_SECONDS)

        if (blob.size < 256) {
          onError('Recording too short', 'Please speak for at least 1 second.')
          return
        }

        const url = URL.createObjectURL(blob)
        setAudioPreviewUrl(url)
        setUploadedFileName('60s Voice Recap')

        try {
          const norm = await normalizeBlobTo16kMonoWav(blob, false)
          const meta = `${formatDuration(norm.durationSeconds)} · 16 kHz Mono PCM WAV`
          setAudioMeta(meta)
          await onProcessNormalizedAudio({
            wavBase64: norm.wavBase64,
            inputMode: 'recap',
            audioUrl: url,
            durationSeconds: norm.durationSeconds,
            metaLabel: meta,
          })
        } catch (err) {
          onError(
            'Audio normalization failed',
            err instanceof Error ? err.message : 'Unable to decode audio.'
          )
        }
      }

      mediaRecorderRef.current = recorder
      recorder.start(250)
      recordingStartRef.current = Date.now()
      isRecordingRef.current = true
      setRecording(true)
      setSecondsLeft(MAX_RECAP_SECONDS)
      drawWaveform(analyser)

      timerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordingStartRef.current) / 1000)
        const left = Math.max(0, MAX_RECAP_SECONDS - elapsed)
        setSecondsLeft(left)
        if (left <= 0) {
          stopRecapRecording()
        }
      }, 250)
    } catch (err) {
      cleanupAudioResources()
      setRecording(false)
      onError(
        'Microphone unavailable',
        err instanceof Error
          ? err.message
          : 'Allow microphone permission or use Upload Call / Paste Text.'
      )
    }
  }

  const stopRecapRecording = () => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      mediaRecorderRef.current.stop()
    }
  }

  const handleUploadedFile = async (file: File) => {
    const validationErr = validateAudioFile(file)
    if (validationErr) {
      onError('Invalid audio file', validationErr)
      return
    }

    const url = URL.createObjectURL(file)
    setAudioPreviewUrl(url)
    setUploadedFileName(file.name)

    try {
      const norm = await normalizeBlobTo16kMonoWav(file, true)
      const meta = `${formatDuration(norm.durationSeconds)} · 16 kHz Mono PCM WAV`
      setAudioMeta(meta)
      await onProcessNormalizedAudio({
        wavBase64: norm.wavBase64,
        inputMode: 'call_upload',
        audioUrl: url,
        durationSeconds: norm.durationSeconds,
        metaLabel: meta,
      })
    } catch (err) {
      onError(
        'Call processing failed',
        err instanceof Error ? err.message : 'Could not normalize uploaded audio.'
      )
    }
  }

  const isBusy = Boolean(processingStage)

  return (
    <section className="apple-card rounded-[20px] p-5 sm:p-6">
      {/* Header + 3-Way Segmented Control */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="apple-heading text-[18px] font-semibold text-[#1D1D1F]">
            Capture Voice Order
          </h2>
          <p className="text-[13px] text-[#6E6E73]">
            Speak naturally in Hinglish, Gujlish, Hindi, Gujarati, or Indian English
          </p>
        </div>

        <div className="inline-flex rounded-full bg-[#E8E8ED] p-1">
          <button
            type="button"
            onClick={() => setTab('recap')}
            disabled={recording}
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-all duration-200 ease-apple ${
              tab === 'recap'
                ? 'bg-white text-[#1D1D1F] shadow-pill'
                : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            60s Voice Recap
          </button>
          <button
            type="button"
            onClick={() => setTab('upload')}
            disabled={recording}
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-all duration-200 ease-apple ${
              tab === 'upload'
                ? 'bg-white text-[#1D1D1F] shadow-pill'
                : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            Upload Call
          </button>
          <button
            type="button"
            onClick={() => setTab('paste')}
            disabled={recording}
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-all duration-200 ease-apple ${
              tab === 'paste'
                ? 'bg-white text-[#1D1D1F] shadow-pill'
                : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            Paste Text
          </button>
        </div>
      </div>

      {/* Mode Content */}
      <div className="mt-5 grid gap-5 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-7">
          {tab === 'recap' && (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-black/[0.05] bg-[#F5F5F7]/70 px-5 py-6 text-center sm:flex-row sm:justify-start sm:gap-6 sm:text-left">
              <div className="relative flex shrink-0 items-center justify-center">
                {recording && (
                  <span className="mic-breathing-ring absolute h-20 w-20 rounded-full bg-[#FF3B30]" />
                )}
                <button
                  type="button"
                  onClick={recording ? stopRecapRecording : startRecapRecording}
                  disabled={isBusy}
                  aria-label={recording ? 'Stop recording' : 'Start 60s voice recap'}
                  className={`relative z-10 flex h-16 w-16 items-center justify-center rounded-full text-white shadow-card transition-all duration-200 ease-apple active:scale-95 disabled:opacity-60 ${
                    recording
                      ? 'bg-[#FF3B30] hover:bg-[#E0352B]'
                      : 'bg-[#0071E3] hover:bg-[#0062C4]'
                  }`}
                >
                  {isBusy ? (
                    <Loader2 className="h-6 w-6 animate-spin" strokeWidth={1.8} />
                  ) : recording ? (
                    <Square className="h-5 w-5 fill-current" strokeWidth={1.6} />
                  ) : (
                    <Mic className="h-6 w-6" strokeWidth={1.7} />
                  )}
                </button>
              </div>

              <div className="mt-4 flex-1 sm:mt-0">
                <div className="flex items-center justify-center gap-2 sm:justify-start">
                  <span
                    className={`tabular-nums text-[24px] font-semibold tracking-tight ${
                      recording ? 'text-[#FF3B30]' : 'text-[#1D1D1F]'
                    }`}
                  >
                    {formatDuration(secondsLeft)}
                  </span>
                  <span className="text-[12px] text-[#86868B]">
                    {recording
                      ? 'Listening · auto-stops at 00:00'
                      : 'Tap mic for 60s order recap'}
                  </span>
                </div>

                {recording ? (
                  <canvas
                    ref={canvasRef}
                    width={320}
                    height={40}
                    className="mt-2 h-10 w-full max-w-[340px]"
                  />
                ) : (
                  <p className="mt-1.5 text-[13px] text-[#6E6E73]">
                    {processingStage ||
                      'Normalized in browser to 16 kHz mono WAV before Wispr Flow transcription.'}
                  </p>
                )}
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <div
              onDragOver={(e) => {
                e.preventDefault()
                setDragActive(true)
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragActive(false)
                const file = e.dataTransfer.files?.[0]
                if (file) void handleUploadedFile(file)
              }}
              onClick={() => !isBusy && fileInputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-7 text-center transition-all duration-200 ease-apple ${
                dragActive
                  ? 'border-[#0071E3] bg-[#0071E3]/[0.05]'
                  : 'border-black/[0.12] bg-[#F5F5F7]/60 hover:border-[#0071E3]/50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp3,.m4a,.wav,.ogg,.webm,.opus,audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void handleUploadedFile(file)
                  e.target.value = ''
                }}
              />
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-[#0071E3] shadow-pill">
                {isBusy ? (
                  <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.7} />
                ) : (
                  <Upload className="h-5 w-5" strokeWidth={1.6} />
                )}
              </div>
              <p className="mt-3 text-[13px] font-medium text-[#1D1D1F]">
                {processingStage || 'Drag & drop call recording or click to browse'}
              </p>
              <p className="mt-1 text-[12px] text-[#86868B]">
                MP3, M4A, WAV, OGG, WebM, OPUS · Max 5 min · Max 15 MB
              </p>
            </div>
          )}

          {tab === 'paste' && (
            <div className="space-y-2.5 rounded-2xl border border-black/[0.06] bg-[#F5F5F7]/70 p-4">
              <textarea
                rows={3}
                value={pastedTranscript}
                onChange={(e) => setPastedTranscript(e.target.value)}
                placeholder='Paste Hinglish / Gujlish transcript, e.g. "Patel Traders ko kal 40 sheets Century Ply 19mm 8x4 BWR bhejna hai..."'
                className="w-full rounded-xl border border-black/[0.1] bg-white p-3 text-[13px] text-[#1D1D1F] outline-none focus:border-[#0071E3]"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isBusy || !pastedTranscript.trim()}
                  onClick={() =>
                    onExtractTranscriptText(pastedTranscript.trim(), 'paste')
                  }
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-4 py-2 text-[13px] font-medium text-white shadow-pill transition hover:bg-[#0062C4] disabled:opacity-50"
                >
                  {isBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" strokeWidth={1.6} />
                  )}
                  <span>Extract into Order Table</span>
                </button>
              </div>
            </div>
          )}

          {/* Original Audio Playback Bar */}
          {audioPreviewUrl && (
            <div className="mt-3 rounded-2xl border border-black/[0.06] bg-[#F5F5F7]/70 p-3">
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#6E6E73]">
                <span className="flex items-center gap-1.5 font-medium text-[#1D1D1F]">
                  <FileAudio
                    className="h-3.5 w-3.5 text-[#0071E3]"
                    strokeWidth={1.6}
                  />
                  <span>{uploadedFileName}</span>
                </span>
                {audioMeta && <span className="tabular-nums">{audioMeta}</span>}
              </div>
              <audio controls src={audioPreviewUrl} className="h-8 w-full" />
            </div>
          )}
        </div>

        {/* Right: 2 One-Click Sample Hinglish Clips */}
        <div className="space-y-2.5 lg:col-span-5">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-[#86868B]">
            One-Click Sample Hinglish Clips
          </p>
          {SAMPLE_CLIPS.map((clip) => (
            <button
              key={clip.id}
              type="button"
              disabled={isBusy}
              onClick={() => void onTriggerSampleClip(clip)}
              className="flex w-full items-start justify-between gap-3 rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/70 p-3.5 text-left transition-all duration-200 ease-apple hover:border-[#0071E3]/40 hover:bg-white hover:shadow-pill disabled:opacity-50"
            >
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[#1D1D1F]">
                  {clip.title}
                </p>
                <p className="mt-0.5 text-[12px] text-[#6E6E73]">
                  {clip.subtitle}
                </p>
              </div>
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0071E3]/10 text-[#0071E3]">
                <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} />
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

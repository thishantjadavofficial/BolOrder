import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, Square, Volume2 } from 'lucide-react'
import type { ColumnDefinition, OrderRecord } from '../types'
import { buildReadbackSegments, pickIndianVoice } from '../utils/speech'

interface ReadbackBarProps {
  order: OrderRecord
  columns: ColumnDefinition[]
  onActiveRowChange: (rowIndex: number | null) => void
}

export function ReadbackBar({
  order,
  columns,
  onActiveRowChange,
}: ReadbackBarProps) {
  const segments = useMemo(
    () => buildReadbackSegments(order, columns),
    [order, columns]
  )
  const [playing, setPlaying] = useState(false)
  const [activeIdx, setActiveIdx] = useState<number>(0)
  const timerRef = useRef<number | null>(null)
  const cancelledRef = useRef(false)

  useEffect(() => {
    stopPlayback()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id])

  useEffect(() => {
    return () => {
      cancelledRef.current = true
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
      onActiveRowChange(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stopPlayback = () => {
    cancelledRef.current = true
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setPlaying(false)
    setActiveIdx(0)
    onActiveRowChange(null)
  }

  const speakIndex = (idx: number) => {
    if (cancelledRef.current || idx >= segments.length) {
      setPlaying(false)
      onActiveRowChange(null)
      return
    }

    const seg = segments[idx]
    setActiveIdx(idx)
    onActiveRowChange(seg.rowIndex)

    const hasSpeech =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined'

    if (!hasSpeech) {
      // Timed visual fallback when SpeechSynthesis is unavailable
      timerRef.current = window.setTimeout(() => {
        speakIndex(idx + 1)
      }, 2800)
      return
    }

    try {
      const utt = new SpeechSynthesisUtterance(seg.text)
      const voice = pickIndianVoice()
      if (voice) utt.voice = voice
      utt.rate = 0.96
      utt.pitch = 1.0

      let advanced = false
      const advance = () => {
        if (advanced || cancelledRef.current) return
        advanced = true
        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current)
          timerRef.current = null
        }
        speakIndex(idx + 1)
      }

      utt.onend = advance
      utt.onerror = advance

      // Fallback timer in case headless/OS engine never fires onend
      const estimatedMs = Math.max(2400, Math.min(8000, seg.text.length * 65))
      timerRef.current = window.setTimeout(advance, estimatedMs)

      window.speechSynthesis.speak(utt)
    } catch {
      timerRef.current = window.setTimeout(() => speakIndex(idx + 1), 2600)
    }
  }

  const startPlayback = () => {
    if (!segments.length) return
    cancelledRef.current = false
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setPlaying(true)
    speakIndex(0)
  }

  const currentSeg = segments[activeIdx] || segments[0]

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-[#0071E3]/15 bg-[#0071E3]/[0.04] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0071E3]/10 text-[#0071E3]">
          <Volume2 className="h-4 w-4" strokeWidth={1.7} />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-medium text-[#0071E3]">
            <span>Spoken Readback</span>
            {playing && (
              <span className="tabular-nums rounded-full bg-[#0071E3] px-1.5 py-0.5 text-[10px] text-white">
                {activeIdx + 1}/{segments.length}
              </span>
            )}
          </div>
          <p className="truncate text-[13px] font-medium text-[#1D1D1F]">
            {currentSeg ? currentSeg.text : 'Ready to read order aloud'}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {!playing ? (
          <button
            type="button"
            onClick={startPlayback}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-3.5 py-1.5 text-[12px] font-medium text-white transition hover:bg-[#0062C4]"
          >
            <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} />
            <span>Read Aloud</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={stopPlayback}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.1] bg-white px-3 py-1.5 text-[12px] font-medium text-[#1D1D1F] transition hover:bg-[#F5F5F7]"
            >
              <Pause className="h-3.5 w-3.5" strokeWidth={1.7} />
              <span>Pause</span>
            </button>
            <button
              type="button"
              onClick={stopPlayback}
              aria-label="Stop readback"
              className="rounded-full border border-black/[0.1] bg-white p-1.5 text-[#6E6E73] transition hover:text-[#FF3B30]"
            >
              <Square className="h-3.5 w-3.5 fill-current" strokeWidth={1.6} />
            </button>
          </>
        )}
      </div>
    </div>
  )
}

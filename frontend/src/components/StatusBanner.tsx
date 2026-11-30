import { AlertTriangle, CheckCircle2, Info, Sparkles, X } from 'lucide-react'
import type { BannerAlert } from '../types'

interface StatusBannerProps {
  alert: BannerAlert | null
  onTrySampleOrder: () => Promise<void>
  onDismiss: () => void
}

export function StatusBanner({
  alert,
  onTrySampleOrder,
  onDismiss,
}: StatusBannerProps) {
  if (!alert) return null

  const styles = {
    amber: {
      wrap: 'border-[#FF9F0A]/30 bg-[#FFF8EB] text-[#7D4B00]',
      icon: (
        <AlertTriangle
          className="h-4 w-4 shrink-0 text-[#FF9F0A]"
          strokeWidth={1.7}
        />
      ),
    },
    blue: {
      wrap: 'border-[#0071E3]/25 bg-[#EFF6FF] text-[#0A3A6E]',
      icon: (
        <Info className="h-4 w-4 shrink-0 text-[#0071E3]" strokeWidth={1.7} />
      ),
    },
    green: {
      wrap: 'border-[#34C759]/30 bg-[#EDF9F0] text-[#145A28]',
      icon: (
        <CheckCircle2
          className="h-4 w-4 shrink-0 text-[#34C759]"
          strokeWidth={1.7}
        />
      ),
    },
    red: {
      wrap: 'border-[#FF3B30]/25 bg-[#FFF1F0] text-[#7A1610]',
      icon: (
        <AlertTriangle
          className="h-4 w-4 shrink-0 text-[#FF3B30]"
          strokeWidth={1.7}
        />
      ),
    },
  }[alert.tone]

  return (
    <div
      className={`mx-auto mt-3 flex max-w-[1280px] flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-[13px] transition-all duration-200 ease-apple ${styles.wrap}`}
      role="status"
    >
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5">{styles.icon}</div>
        <div>
          <span className="font-semibold">{alert.title}</span>
          <span className="mx-1.5 opacity-50">—</span>
          <span>{alert.message}</span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {alert.showSampleButton && (
          <button
            type="button"
            onClick={() => void onTrySampleOrder()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-3.5 py-1.5 text-[12px] font-medium text-white shadow-pill transition hover:bg-black/85"
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.6} />
            <span>Try Sample Hinglish Order (No API Key Needed)</span>
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notice"
          className="rounded-full p-1 opacity-60 transition hover:bg-black/5 hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>
      </div>
    </div>
  )
}

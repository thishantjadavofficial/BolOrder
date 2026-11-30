import {
  ChevronDown,
  FolderKanban,
  Plus,
  SlidersHorizontal,
  Waves,
} from 'lucide-react'
import type { IntegrationStatus, StarterTemplate, Workspace } from '../types'

interface TopNavProps {
  workspace: Workspace
  templates: StarterTemplate[]
  integrations: IntegrationStatus | null
  orderCount: number
  onOpenOnboarding: () => void
  onOpenSchemaDrawer: () => void
  onOpenLedgerDrawer: () => void
  onCreateManualOrder: () => void
}

export function TopNav({
  workspace,
  templates,
  integrations,
  orderCount,
  onOpenOnboarding,
  onOpenSchemaDrawer,
  onOpenLedgerDrawer,
  onCreateManualOrder,
}: TopNavProps) {
  const wisprOk = Boolean(integrations?.wispr.configured)
  const geminiOk = Boolean(integrations?.gemini.configured)
  const activeTemplateName =
    templates.find((t) => t.id === workspace.template_id)?.name || 'Custom Table'

  return (
    <header className="sticky top-0 z-30 glass-nav">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        {/* Left: Brand & Workspace / Template Switcher Pill */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0071E3] text-white shadow-pill">
              <Waves className="h-[18px] w-[18px]" strokeWidth={1.7} />
            </div>
            <div>
              <span className="apple-heading block text-[16px] font-semibold leading-tight text-[#1D1D1F]">
                BolOrder
              </span>
              <span className="block text-[11px] text-[#6E6E73]">
                {workspace.shop_name}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenOnboarding}
            className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-[#F5F5F7]/90 px-3 py-1.5 text-[12px] font-medium text-[#1D1D1F] transition hover:bg-white hover:shadow-pill"
          >
            <span>{activeTemplateName}</span>
            <ChevronDown className="h-3.5 w-3.5 text-[#6E6E73]" strokeWidth={1.7} />
          </button>
        </div>

        {/* Right: Primary Controls & Subtle API Indicator */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Subtle API Status Indicator */}
          <div
            className="hidden items-center gap-1.5 rounded-full border border-black/[0.06] bg-white/75 px-3 py-1.5 text-[11px] text-[#6E6E73] md:inline-flex"
            title={`Wispr Flow: ${wisprOk ? 'Connected' : 'Not configured'} | Gemini: ${geminiOk ? 'Connected' : 'Not configured'}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                wisprOk && geminiOk ? 'bg-[#34C759]' : 'bg-[#FF9F0A]'
              }`}
            />
            <span>
              {wisprOk && geminiOk
                ? 'Wispr + Gemini Ready'
                : 'Zero-Key Demo Ready'}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenSchemaDrawer}
            className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/90 px-3.5 py-1.5 text-[13px] font-medium text-[#1D1D1F] transition hover:bg-white hover:shadow-pill"
          >
            <SlidersHorizontal className="h-4 w-4 text-[#6E6E73]" strokeWidth={1.6} />
            <span>Customize Columns</span>
          </button>

          <button
            type="button"
            onClick={onOpenLedgerDrawer}
            className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/90 px-3.5 py-1.5 text-[13px] font-medium text-[#1D1D1F] transition hover:bg-white hover:shadow-pill"
          >
            <FolderKanban className="h-4 w-4 text-[#6E6E73]" strokeWidth={1.6} />
            <span>Saved Orders & CSV</span>
            <span className="tabular-nums rounded-full bg-[#E8E8ED] px-1.5 py-0.5 text-[11px] font-semibold text-[#1D1D1F]">
              {orderCount}
            </span>
          </button>

          <button
            type="button"
            onClick={onCreateManualOrder}
            className="inline-flex items-center gap-1 rounded-full bg-[#1D1D1F] px-3.5 py-1.5 text-[13px] font-medium text-white transition hover:bg-black/85"
          >
            <Plus className="h-4 w-4" strokeWidth={1.7} />
            <span className="hidden sm:inline">New Order</span>
          </button>
        </div>
      </div>
    </header>
  )
}

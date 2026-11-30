import { useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  History,
  Search,
  X,
} from 'lucide-react'
import type { OrderRecord, OrderStatus } from '../types'

interface SavedOrdersDrawerProps {
  isOpen: boolean
  orders: OrderRecord[]
  selectedOrderId: string | null
  sessionAudioByOrderId: Record<string, string>
  onSelectOrder: (orderId: string) => void
  onExportCsv: () => void
  onClose: () => void
}

export function SavedOrdersDrawer({
  isOpen,
  orders,
  selectedOrderId,
  sessionAudioByOrderId,
  onSelectOrder,
  onExportCsv,
  onClose,
}: SavedOrdersDrawerProps) {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL')

  const filteredOrders = useMemo(() => {
    const q = query.trim().toLowerCase()
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false
      if (!q) return true
      return (
        o.id.toLowerCase().includes(q) ||
        o.buyer_name.toLowerCase().includes(q) ||
        o.transcript.toLowerCase().includes(q)
      )
    })
  }, [orders, query, statusFilter])

  const inspectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || filteredOrders[0] || null,
    [orders, selectedOrderId, filteredOrders]
  )

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/20 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-sheet transition-transform duration-200 ease-apple">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-6 py-4">
          <div>
            <h2 className="apple-heading text-[18px] font-semibold text-[#1D1D1F]">
              Saved Orders & Audit Trail
            </h2>
            <p className="tabular-nums text-[12px] text-[#6E6E73]">
              {orders.length} orders persisted in SQLite
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-3.5 py-1.5 text-[12px] font-medium text-white shadow-pill transition hover:bg-[#0062C4]"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="rounded-full p-2 text-[#86868B] hover:bg-black/5 hover:text-[#1D1D1F]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search & Filter Strip */}
        <div className="flex flex-wrap items-center gap-2 border-b border-black/[0.06] bg-[#F5F5F7]/60 px-6 py-3">
          <div className="relative flex-1 min-w-[180px]">
            <Search
              className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B]"
              strokeWidth={1.7}
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search buyer, order ID, or transcript..."
              className="w-full rounded-full border border-black/[0.08] bg-white py-1.5 pl-8 pr-3 text-[13px] outline-none focus:border-[#0071E3]"
            />
          </div>

          <div className="inline-flex rounded-full bg-[#E8E8ED] p-0.5 text-[12px]">
            {(['ALL', 'Draft', 'Verified'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-full px-3 py-1 font-medium transition ${
                  statusFilter === st
                    ? 'bg-white text-[#1D1D1F] shadow-pill'
                    : 'text-[#6E6E73]'
                }`}
              >
                {st === 'ALL' ? 'All' : st}
              </button>
            ))}
          </div>
        </div>

        {/* Split Content: Ledger List + Selected Audit Inspection */}
        <div className="grid flex-1 divide-y overflow-hidden sm:grid-cols-12 sm:divide-x sm:divide-y-0 divide-black/[0.06]">
          {/* Order List */}
          <div className="space-y-2 overflow-y-auto p-4 sm:col-span-5">
            {filteredOrders.map((o) => {
              const isSelected = o.id === inspectedOrder?.id
              const missing = o.rows.reduce(
                (acc, r) => acc + r.missing_mandatory_fields.length,
                0
              )
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => {
                    onSelectOrder(o.id)
                  }}
                  className={`w-full rounded-2xl border p-3 text-left transition ${
                    isSelected
                      ? 'border-[#0071E3] bg-[#0071E3]/[0.04] ring-1 ring-[#0071E3]'
                      : 'border-black/[0.06] bg-white hover:bg-[#F5F5F7]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="tabular-nums text-[12px] font-semibold text-[#0071E3]">
                      {o.id}
                    </span>
                    {o.status === 'Verified' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#EDF9F0] px-2 py-0.5 text-[10px] font-medium text-[#1D7A36]">
                        <CheckCircle2 className="h-3 w-3" />
                        Verified
                      </span>
                    ) : (
                      <span className="rounded-full bg-[#F5F5F7] px-2 py-0.5 text-[10px] font-medium text-[#6E6E73]">
                        Draft
                      </span>
                    )}
                  </div>
                  <p className="mt-1 truncate text-[13px] font-semibold text-[#1D1D1F]">
                    {o.buyer_name || 'Walk-in Buyer'}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#6E6E73]">
                    <span className="tabular-nums">{o.rows.length} items</span>
                    {missing > 0 ? (
                      <span className="inline-flex items-center gap-1 text-[#B26800]">
                        <AlertCircle className="h-3 w-3 text-[#FF9F0A]" />
                        {missing} missing
                      </span>
                    ) : (
                      <span className="tabular-nums">{o.delivery_date || '—'}</span>
                    )}
                  </div>
                </button>
              )
            })}

            {filteredOrders.length === 0 && (
              <p className="py-8 text-center text-[13px] text-[#86868B]">
                No matching orders.
              </p>
            )}
          </div>

          {/* Audit & Transcript Detail */}
          <div className="space-y-4 overflow-y-auto bg-[#F5F5F7]/40 p-5 sm:col-span-7">
            {inspectedOrder ? (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <span className="tabular-nums text-[12px] font-semibold text-[#0071E3]">
                      {inspectedOrder.id}
                    </span>
                    <h3 className="text-[16px] font-semibold text-[#1D1D1F]">
                      {inspectedOrder.buyer_name || 'Walk-in Buyer'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectOrder(inspectedOrder.id)
                      onClose()
                    }}
                    className="rounded-full bg-[#1D1D1F] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-black/85"
                  >
                    Open in Check Sheet
                  </button>
                </div>

                {sessionAudioByOrderId[inspectedOrder.id] && (
                  <div className="rounded-xl border border-black/[0.06] bg-white p-3">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[#86868B]">
                      Original Audio
                    </span>
                    <audio
                      controls
                      src={sessionAudioByOrderId[inspectedOrder.id]}
                      className="h-8 w-full"
                    />
                  </div>
                )}

                <div className="rounded-xl border border-black/[0.06] bg-white p-3.5">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-[#86868B]">
                    Cleaned Transcript
                  </span>
                  <p className="mt-1 text-[13px] leading-relaxed text-[#1D1D1F]">
                    {inspectedOrder.transcript || 'No transcript attached.'}
                  </p>
                </div>

                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-[#6E6E73]">
                    <History className="h-3.5 w-3.5" />
                    <span>Field Edit Trail ({inspectedOrder.edit_trail.length})</span>
                  </div>
                  <div className="space-y-2.5">
                    {[...inspectedOrder.edit_trail]
                      .reverse()
                      .map((entry, idx) => (
                        <div
                          key={`${entry.timestamp}-${idx}`}
                          className="rounded-xl border border-black/[0.06] bg-white p-3.5"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="rounded-full bg-[#0071E3]/10 px-2 py-0.5 font-medium uppercase tracking-wide text-[#0071E3]">
                              {entry.source.replace('_', ' ')}
                            </span>
                            <span className="tabular-nums text-[#86868B]">
                              {entry.timestamp.replace('T', ' ').slice(0, 19)}
                            </span>
                          </div>
                          <p className="mt-1.5 text-[13px] font-medium text-[#1D1D1F]">
                            {entry.summary}
                          </p>
                          {entry.changes.length > 0 && (
                            <div className="mt-2 space-y-1 border-t border-black/[0.05] pt-2">
                              {entry.changes.map((c, cIdx) => (
                                <div
                                  key={cIdx}
                                  className="flex flex-wrap items-center gap-1.5 text-[12px]"
                                >
                                  <span className="font-medium text-[#6E6E73]">
                                    {c.row_index !== null
                                      ? `Row ${c.row_index + 1} · `
                                      : ''}
                                    {c.label}:
                                  </span>
                                  <span className="rounded bg-[#FFF1F0] px-1.5 py-0.5 text-[#B42318] line-through">
                                    {c.before === null ||
                                    c.before === undefined ||
                                    c.before === ''
                                      ? 'empty'
                                      : String(c.before)}
                                  </span>
                                  <ArrowRight className="h-3 w-3 text-[#86868B]" />
                                  <span className="rounded bg-[#EDF9F0] px-1.5 py-0.5 font-medium text-[#145A28]">
                                    {c.after === null ||
                                    c.after === undefined ||
                                    c.after === ''
                                      ? 'empty'
                                      : String(c.after)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                  </div>
                </div>
              </>
            ) : (
              <p className="text-[13px] text-[#86868B]">Select an order to inspect.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

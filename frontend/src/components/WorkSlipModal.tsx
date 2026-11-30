import { Printer, X } from 'lucide-react'
import type { ColumnDefinition, OrderRecord } from '../types'

interface WorkSlipModalProps {
  isOpen: boolean
  order: OrderRecord | null
  columns: ColumnDefinition[]
  shopName: string
  onClose: () => void
}

function isPricingColumn(col: ColumnDefinition): boolean {
  const haystack = `${col.key} ${col.label}`.toLowerCase()
  return (
    haystack.includes('rate') ||
    haystack.includes('price') ||
    haystack.includes('amount') ||
    haystack.includes('cost') ||
    haystack.includes('₹')
  )
}

export function WorkSlipModal({
  isOpen,
  order,
  columns,
  shopName,
  onClose,
}: WorkSlipModalProps) {
  if (!isOpen || !order) return null

  // Staff Work Slip explicitly hides rates and pricing
  const staffColumns = columns.filter((col) => !isPricingColumn(col))

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-md">
      <div
        id="work-slip-printable"
        className="apple-card w-full max-w-2xl overflow-hidden rounded-[24px] bg-white shadow-sheet"
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-black/[0.08] px-6 py-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#86868B]">
              Godown & Workshop Staff Work Slip · Rates Hidden
            </p>
            <h2 className="apple-heading mt-1 text-[22px] font-semibold text-[#1D1D1F]">
              {shopName}
            </h2>
          </div>

          <div className="no-print flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-4 py-1.5 text-[13px] font-medium text-white transition hover:bg-[#0062C4]"
            >
              <Printer className="h-4 w-4" strokeWidth={1.6} />
              <span>Print Slip</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close work slip"
              className="rounded-full p-2 text-[#86868B] hover:bg-black/5 hover:text-[#1D1D1F]"
            >
              <X className="h-4 w-4" strokeWidth={1.7} />
            </button>
          </div>
        </div>

        {/* Slip Metadata */}
        <div className="grid grid-cols-2 gap-4 border-b border-black/[0.06] bg-[#F5F5F7]/60 px-6 py-4 sm:grid-cols-4">
          <div>
            <span className="block text-[11px] text-[#86868B]">Order ID</span>
            <span className="tabular-nums text-[14px] font-semibold text-[#1D1D1F]">
              {order.id}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-[#86868B]">Party / Buyer</span>
            <span className="text-[14px] font-semibold text-[#1D1D1F]">
              {order.buyer_name || 'Walk-in'}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-[#86868B]">Delivery Date</span>
            <span className="tabular-nums text-[14px] font-medium text-[#1D1D1F]">
              {order.delivery_date || 'As discussed'}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-[#86868B]">Status</span>
            <span className="text-[14px] font-medium text-[#1D1D1F]">
              {order.status}
            </span>
          </div>
        </div>

        {/* Items Table (No prices) */}
        <div className="px-6 py-5">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-black/[0.1] text-[11px] font-semibold uppercase tracking-wide text-[#6E6E73]">
                <th className="py-2 pr-3">#</th>
                {staffColumns.map((col) => (
                  <th key={col.key} className="px-3 py-2">
                    {col.label}
                  </th>
                ))}
                <th className="py-2 pl-3 text-right">Packed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.06]">
              {order.rows.map((row, idx) => (
                <tr key={row.id} className="text-[14px]">
                  <td className="tabular-nums py-3 pr-3 font-medium text-[#86868B]">
                    {idx + 1}
                  </td>
                  {staffColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-3 py-3 ${
                        col.type === 'number' ? 'tabular-nums font-semibold' : ''
                      }`}
                    >
                      {row.cells[col.key] ?? (
                        <span className="text-[#D97706]">Pending spec</span>
                      )}
                    </td>
                  ))}
                  <td className="py-3 pl-3 text-right">
                    <span className="inline-block h-4 w-4 rounded border border-black/30" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {order.notes && (
            <div className="mt-5 rounded-xl border border-black/[0.08] bg-[#F5F5F7]/70 p-3.5">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-[#86868B]">
                Dispatch Instructions
              </span>
              <p className="mt-1 text-[13px] text-[#1D1D1F]">{order.notes}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

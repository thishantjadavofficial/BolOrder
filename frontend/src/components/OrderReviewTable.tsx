import { useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardList,
  Languages,
  Loader2,
  Mic,
  Plus,
  Send,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react'
import type {
  ColumnDefinition,
  OrderIntent,
  OrderRecord,
  OrderRow,
} from '../types'
import { normalizeBlobTo16kMonoWav } from '../utils/audio'
import { ReadbackBar } from './ReadbackBar'

interface OrderReviewTableProps {
  order: OrderRecord | null
  columns: ColumnDefinition[]
  onUpdateOrder: (
    orderId: string,
    patch: {
      buyer_name?: string
      buyer_phone?: string
      detected_language?: string
      delivery_date?: string
      payment_terms?: string
      intent?: OrderIntent
      notes?: string
      rows?: OrderRow[]
      edit_summary?: string
    }
  ) => Promise<void>
  onSpeakFixVoice: (orderId: string, wavBase64: string) => Promise<void>
  onSpeakFixText: (orderId: string, instruction: string) => Promise<void>
  onApproveOrder: (orderId: string) => Promise<void>
  onDeleteOrder: (orderId: string) => Promise<void>
  onOpenWorkSlip: () => void
  onError: (title: string, message: string) => void
}

export function OrderReviewTable({
  order,
  columns,
  onUpdateOrder,
  onSpeakFixVoice,
  onSpeakFixText,
  onApproveOrder,
  onDeleteOrder,
  onOpenWorkSlip,
  onError,
}: OrderReviewTableProps) {
  const [highlightedRowIdx, setHighlightedRowIdx] = useState<number | null>(null)
  const [showReadback, setShowReadback] = useState(true)
  const [showSpeakFixBox, setShowSpeakFixBox] = useState(false)
  const [fixText, setFixText] = useState('')
  const [fixing, setFixing] = useState(false)
  const [recordingFix, setRecordingFix] = useState(false)
  const [approving, setApproving] = useState(false)

  const fixRecorderRef = useRef<MediaRecorder | null>(null)
  const fixChunksRef = useRef<BlobPart[]>([])

  if (!order) {
    return (
      <div className="apple-card flex min-h-[360px] flex-col items-center justify-center rounded-[20px] p-10 text-center">
        <ClipboardList className="h-10 w-10 text-[#86868B]" strokeWidth={1.4} />
        <h3 className="apple-heading mt-3 text-[18px] font-semibold text-[#1D1D1F]">
          No active order selected
        </h3>
        <p className="mt-1 max-w-sm text-[13px] text-[#6E6E73]">
          Record a 60s voice recap, click a Sample Hinglish Clip, or open Saved Orders.
        </p>
      </div>
    )
  }

  const totalMissing = order.rows.reduce(
    (sum, r) => sum + r.missing_mandatory_fields.length,
    0
  )

  const handleCellChange = async (
    rowIndex: number,
    col: ColumnDefinition,
    rawValue: string
  ) => {
    const nextValue =
      rawValue === ''
        ? null
        : col.type === 'number'
          ? Number.isNaN(Number(rawValue))
            ? rawValue
            : Number(rawValue)
          : rawValue

    const updatedRows = order.rows.map((r, idx) => {
      if (idx !== rowIndex) return r
      const nextCells = { ...r.cells, [col.key]: nextValue }
      if (nextValue === null) {
        delete nextCells[col.key]
      }
      const nextConfidence = { ...r.confidence, [col.key]: 'high' as const }
      return {
        ...r,
        cells: nextCells,
        confidence: nextConfidence,
      }
    })

    await onUpdateOrder(order.id, {
      rows: updatedRows,
      edit_summary: `Edited ${col.label} on row ${rowIndex + 1}`,
    })
  }

  const handleAddRow = async () => {
    const newRow: OrderRow = {
      id: `row_${Date.now()}`,
      cells: {},
      confidence: {},
      missing_mandatory_fields: columns
        .filter((c) => c.mandatory)
        .map((c) => c.key),
    }
    await onUpdateOrder(order.id, {
      rows: [...order.rows, newRow],
      edit_summary: 'Added new line item row',
    })
  }

  const handleDeleteRow = async (rowIndex: number) => {
    const updated = order.rows.filter((_, idx) => idx !== rowIndex)
    await onUpdateOrder(order.id, {
      rows: updated,
      edit_summary: `Removed line item row ${rowIndex + 1}`,
    })
  }

  const startSpeakFixRecording = async () => {
    if (fixing) return
    setShowSpeakFixBox(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      fixChunksRef.current = []
      const recorder = new MediaRecorder(stream)
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) fixChunksRef.current.push(ev.data)
      }
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        setRecordingFix(false)
        const blob = new Blob(fixChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        })
        if (blob.size < 256) return
        setFixing(true)
        try {
          const norm = await normalizeBlobTo16kMonoWav(blob, false)
          await onSpeakFixVoice(order.id, norm.wavBase64)
        } catch (err) {
          onError(
            'Speak Fix failed',
            err instanceof Error
              ? err.message
              : 'Unable to process voice correction.'
          )
        } finally {
          setFixing(false)
        }
      }
      fixRecorderRef.current = recorder
      recorder.start(200)
      setRecordingFix(true)
    } catch (err) {
      setRecordingFix(false)
      onError(
        'Microphone unavailable',
        err instanceof Error
          ? err.message
          : 'Allow microphone permission or type your correction below.'
      )
    }
  }

  const stopSpeakFixRecording = () => {
    if (fixRecorderRef.current && fixRecorderRef.current.state !== 'inactive') {
      fixRecorderRef.current.stop()
    }
  }

  const handleSubmitTextFix = async () => {
    if (!fixText.trim() || fixing) return
    setFixing(true)
    try {
      await onSpeakFixText(order.id, fixText.trim())
      setFixText('')
    } finally {
      setFixing(false)
    }
  }

  return (
    <section className="apple-card space-y-5 rounded-[20px] p-5 sm:p-6">
      {/* Top Bar: Order ID, Status, Intent, Language, Transcript */}
      <div className="space-y-3 border-b border-black/[0.06] pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums rounded-full bg-[#0071E3]/10 px-3 py-1 text-[12px] font-semibold text-[#0071E3]">
              {order.id}
            </span>

            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium ${
                order.status === 'Verified'
                  ? 'bg-[#EDF9F0] text-[#1D7A36]'
                  : 'bg-[#F5F5F7] text-[#6E6E73]'
              }`}
            >
              {order.status === 'Verified' && (
                <CheckCircle2 className="h-3.5 w-3.5 text-[#34C759]" strokeWidth={1.8} />
              )}
              <span>{order.status}</span>
            </span>

            <select
              value={order.intent}
              onChange={(e) =>
                void onUpdateOrder(order.id, {
                  intent: e.target.value as OrderIntent,
                  edit_summary: `Changed intent to ${e.target.value}`,
                })
              }
              className="rounded-full border border-black/[0.08] bg-[#F5F5F7] px-3 py-1 text-[12px] font-medium text-[#1D1D1F] outline-none focus:border-[#0071E3]"
            >
              <option value="Confirmed Order">Confirmed Order</option>
              <option value="Quote / Inquiry">Quote / Inquiry</option>
              <option value="Unclear">Unclear</option>
            </select>

            {order.detected_language && (
              <span className="inline-flex items-center gap-1 rounded-full border border-black/[0.06] bg-white px-2.5 py-1 text-[12px] text-[#6E6E73]">
                <Languages className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>{order.detected_language}</span>
              </span>
            )}

            {totalMissing > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF8EB] px-2.5 py-1 text-[12px] font-medium text-[#9A5B00]">
                <AlertTriangle className="h-3.5 w-3.5 text-[#FF9F0A]" strokeWidth={1.7} />
                <span className="tabular-nums">
                  {totalMissing} mandatory {totalMissing === 1 ? 'spec' : 'specs'} missing
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EDF9F0] px-2.5 py-1 text-[12px] font-medium text-[#1D7A36]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#34C759]" strokeWidth={1.7} />
                <span>All mandatory specs filled</span>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => void onDeleteOrder(order.id)}
            aria-label="Delete order"
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] text-[#86868B] transition hover:bg-[#FFF1F0] hover:text-[#FF3B30]"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
            <span>Delete</span>
          </button>
        </div>

        {/* Cleaned Transcript Strip */}
        <div className="rounded-2xl border border-black/[0.05] bg-[#F5F5F7]/70 px-4 py-3">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-[#86868B]">
            Cleaned Transcript
          </span>
          <p className="mt-0.5 text-[13px] leading-relaxed text-[#1D1D1F]">
            {order.transcript || 'Manual order entry (no voice transcript attached).'}
          </p>
        </div>
      </div>

      {/* Buyer, Delivery, Payment Terms */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-[#86868B]">
            Buyer / Party Name
          </label>
          <input
            key={`buyer-${order.id}-${order.buyer_name}`}
            defaultValue={order.buyer_name}
            onBlur={(e) => {
              if (e.target.value !== order.buyer_name) {
                void onUpdateOrder(order.id, { buyer_name: e.target.value })
              }
            }}
            placeholder="e.g. Patel Traders"
            className="w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7]/60 px-3 py-2 text-[14px] font-medium text-[#1D1D1F] outline-none transition focus:border-[#0071E3] focus:bg-white"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-[#86868B]">
            Phone
          </label>
          <input
            key={`phone-${order.id}-${order.buyer_phone}`}
            defaultValue={order.buyer_phone}
            onBlur={(e) => {
              if (e.target.value !== order.buyer_phone) {
                void onUpdateOrder(order.id, { buyer_phone: e.target.value })
              }
            }}
            placeholder="+91 98..."
            className="tabular-nums w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7]/60 px-3 py-2 text-[14px] text-[#1D1D1F] outline-none transition focus:border-[#0071E3] focus:bg-white"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-[#86868B]">
            Delivery Date
          </label>
          <input
            type="date"
            key={`date-${order.id}-${order.delivery_date}`}
            defaultValue={order.delivery_date}
            onBlur={(e) => {
              if (e.target.value !== order.delivery_date) {
                void onUpdateOrder(order.id, { delivery_date: e.target.value })
              }
            }}
            className="tabular-nums w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7]/60 px-3 py-2 text-[14px] text-[#1D1D1F] outline-none transition focus:border-[#0071E3] focus:bg-white"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-[#86868B]">
            Payment Terms
          </label>
          <input
            key={`pay-${order.id}-${order.payment_terms}`}
            defaultValue={order.payment_terms}
            onBlur={(e) => {
              if (e.target.value !== order.payment_terms) {
                void onUpdateOrder(order.id, { payment_terms: e.target.value })
              }
            }}
            placeholder="e.g. 30 days credit"
            className="w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7]/60 px-3 py-2 text-[14px] text-[#1D1D1F] outline-none transition focus:border-[#0071E3] focus:bg-white"
          />
        </div>
      </div>

      {/* Synchronized Readback Bar */}
      {showReadback && (
        <ReadbackBar
          order={order}
          columns={columns}
          onActiveRowChange={setHighlightedRowIdx}
        />
      )}

      {/* Dynamic Order Table */}
      <div className="overflow-hidden rounded-2xl border border-black/[0.08]">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-black/[0.06] bg-[#F5F5F7]/80">
                <th className="w-10 px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-[#86868B]">
                  #
                </th>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className="min-w-[125px] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-[#6E6E73]"
                  >
                    <span>{col.label}</span>
                    {col.mandatory && (
                      <span className="ml-1 text-[#FF9F0A]" title="Mandatory spec">
                        *
                      </span>
                    )}
                  </th>
                ))}
                <th className="w-10 px-2 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {order.rows.map((row, rowIdx) => {
                const isReading = highlightedRowIdx === rowIdx
                return (
                  <tr
                    key={row.id}
                    className={`transition-colors duration-200 ${
                      isReading
                        ? 'bg-[#0071E3]/[0.06]'
                        : 'bg-white hover:bg-[#F5F5F7]/40'
                    }`}
                  >
                    <td className="tabular-nums px-3 py-2 text-[12px] font-medium text-[#86868B]">
                      {rowIdx + 1}
                    </td>

                    {columns.map((col) => {
                      const val = row.cells[col.key]
                      const strVal =
                        val === null || val === undefined ? '' : String(val)
                      const isMissingMandatory =
                        row.missing_mandatory_fields.includes(col.key)
                      const isLowConf =
                        row.confidence[col.key] === 'low' && strVal !== ''
                      const isAmber = isMissingMandatory || isLowConf

                      return (
                        <td
                          key={col.key}
                          className={`px-2 py-1.5 ${isAmber ? 'bg-[#FFF8EB]' : ''}`}
                        >
                          <div className="flex flex-col gap-0.5">
                            {col.type === 'select' && col.options.length > 0 ? (
                              <select
                                value={strVal}
                                onChange={(e) =>
                                  void handleCellChange(rowIdx, col, e.target.value)
                                }
                                className={`w-full rounded-lg border px-2 py-1.5 text-[13px] outline-none transition ${
                                  isAmber
                                    ? 'border-[#FF9F0A]/60 bg-white text-[#9A5B00]'
                                    : 'border-transparent bg-transparent text-[#1D1D1F] hover:border-black/10 focus:border-[#0071E3] focus:bg-white'
                                }`}
                              >
                                <option value="">
                                  {isMissingMandatory ? 'Missing' : '—'}
                                </option>
                                {col.options.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type={
                                  col.type === 'number'
                                    ? 'number'
                                    : col.type === 'date'
                                      ? 'date'
                                      : 'text'
                                }
                                step="any"
                                key={`${row.id}-${col.key}-${strVal}`}
                                defaultValue={strVal}
                                onBlur={(e) => {
                                  if (e.target.value !== strVal) {
                                    void handleCellChange(rowIdx, col, e.target.value)
                                  }
                                }}
                                placeholder={isMissingMandatory ? 'Missing' : '—'}
                                className={`w-full rounded-lg border px-2 py-1.5 text-[13px] outline-none transition ${
                                  col.type === 'number' ? 'tabular-nums' : ''
                                } ${
                                  isAmber
                                    ? 'border-[#FF9F0A]/60 bg-white/95 font-medium text-[#9A5B00] placeholder:text-[#D97706]'
                                    : 'border-transparent bg-transparent text-[#1D1D1F] placeholder:text-[#86868B] hover:border-black/10 focus:border-[#0071E3] focus:bg-white'
                                }`}
                              />
                            )}
                            {isMissingMandatory && (
                              <span className="px-1 text-[10px] font-semibold uppercase tracking-wide text-[#D97706]">
                                Missing
                              </span>
                            )}
                          </div>
                        </td>
                      )
                    })}

                    <td className="px-2 py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDeleteRow(rowIdx)}
                        aria-label="Remove row"
                        className="rounded-lg p-1 text-[#86868B] transition hover:bg-[#FFF1F0] hover:text-[#FF3B30]"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] bg-[#F5F5F7]/50 px-3 py-2.5">
          <button
            type="button"
            onClick={() => void handleAddRow()}
            className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium text-[#0071E3] transition hover:bg-[#0071E3]/10"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>Add Row</span>
          </button>
          <span className="text-[11px] text-[#86868B]">
            Click any cell to edit inline · Optional rate fields never block saving
          </span>
        </div>
      </div>

      {/* Expandable Speak Fix Voice / Text Patch Bar */}
      {(showSpeakFixBox || recordingFix) && (
        <div className="rounded-2xl border border-[#0071E3]/20 bg-[#F5F5F7]/80 p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={
                recordingFix ? stopSpeakFixRecording : startSpeakFixRecording
              }
              disabled={fixing}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[12px] font-medium text-white shadow-pill transition ${
                recordingFix
                  ? 'bg-[#FF3B30] hover:bg-[#E0352B]'
                  : 'bg-[#1D1D1F] hover:bg-black/85'
              } disabled:opacity-60`}
            >
              {recordingFix ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop Voice Patch</span>
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" strokeWidth={1.7} />
                  <span>Record Voice Patch</span>
                </>
              )}
            </button>

            <input
              value={fixText}
              onChange={(e) => setFixText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSubmitTextFix()
              }}
              placeholder='Or type correction: "Thickness 19 mm daal do aur delivery Saturday kar do"'
              className="min-w-[220px] flex-1 rounded-full border border-black/[0.08] bg-white px-4 py-2 text-[13px] text-[#1D1D1F] outline-none transition focus:border-[#0071E3]"
            />

            <button
              type="button"
              onClick={() => void handleSubmitTextFix()}
              disabled={fixing || !fixText.trim()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-4 py-2 text-[12px] font-medium text-white transition hover:bg-[#0062C4] disabled:opacity-45"
            >
              {fixing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" strokeWidth={1.7} />
              )}
              <span>Apply Patch</span>
            </button>
          </div>
        </div>
      )}

      {/* Prominent Four-Button Counter Action Bar */}
      <div className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setShowReadback((s) => !s)}
          className="inline-flex items-center justify-center gap-2 rounded-2xl border border-black/[0.08] bg-[#F5F5F7] px-4 py-3 text-[13px] font-semibold text-[#1D1D1F] transition hover:bg-[#E8E8ED]"
        >
          <Volume2 className="h-[18px] w-[18px] text-[#0071E3]" strokeWidth={1.6} />
          <span>Read Aloud (TTS)</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (!showSpeakFixBox) {
              setShowSpeakFixBox(true)
            } else if (recordingFix) {
              stopSpeakFixRecording()
            } else {
              void startSpeakFixRecording()
            }
          }}
          className={`inline-flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-[13px] font-semibold transition ${
            recordingFix
              ? 'border-[#FF3B30] bg-[#FFF1F0] text-[#FF3B30]'
              : 'border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
          }`}
        >
          <Mic className="h-[18px] w-[18px]" strokeWidth={1.6} />
          <span>{recordingFix ? 'Stop Speak Fix' : 'Speak Fix'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenWorkSlip}
          className="inline-flex items-center justify-center gap-2 rounded-2xl border border-black/[0.08] bg-[#F5F5F7] px-4 py-3 text-[13px] font-semibold text-[#1D1D1F] transition hover:bg-[#E8E8ED]"
        >
          <ClipboardList className="h-[18px] w-[18px] text-[#6E6E73]" strokeWidth={1.6} />
          <span>Work Slip</span>
        </button>

        <button
          type="button"
          disabled={approving}
          onClick={async () => {
            setApproving(true)
            try {
              await onApproveOrder(order.id)
            } finally {
              setApproving(false)
            }
          }}
          className={`inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-[13px] font-semibold text-white shadow-pill transition disabled:opacity-60 ${
            order.status === 'Verified'
              ? 'bg-[#34C759] hover:bg-[#2DB350]'
              : 'bg-[#0071E3] hover:bg-[#0062C4]'
          }`}
        >
          {approving ? (
            <Loader2 className="h-[18px] w-[18px] animate-spin" />
          ) : (
            <Check className="h-[18px] w-[18px]" strokeWidth={2} />
          )}
          <span>{order.status === 'Verified' ? 'Verified' : 'Approve & Save'}</span>
        </button>
      </div>
    </section>
  )
}

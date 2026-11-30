import type { ColumnDefinition, OrderRecord } from '../types'

export interface ReadbackSegment {
  id: string
  rowIndex: number | null
  label: string
  text: string
}

export function buildReadbackSegments(
  order: OrderRecord,
  columns: ColumnDefinition[]
): ReadbackSegment[] {
  const segments: ReadbackSegment[] = []
  const buyer = order.buyer_name?.trim() || 'Walk-in Buyer'
  const delivery = order.delivery_date?.trim()
    ? `delivery ${order.delivery_date}`
    : 'delivery date not specified'

  segments.push({
    id: 'header',
    rowIndex: null,
    label: 'Buyer & Delivery',
    text: `Order ${order.id} for ${buyer}, ${order.intent}, ${delivery}.`,
  })

  order.rows.forEach((row, idx) => {
    const parts: string[] = []
    columns.forEach((col) => {
      const val = row.cells[col.key]
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        parts.push(`${col.label}: ${val}`)
      }
    })
    const missingLabels = columns
      .filter((c) => row.missing_mandatory_fields.includes(c.key))
      .map((c) => c.label)

    const missingText =
      missingLabels.length > 0
        ? ` Warning: missing ${missingLabels.join(', ')}.`
        : ''

    segments.push({
      id: row.id,
      rowIndex: idx,
      label: `Item ${idx + 1}`,
      text:
        parts.length > 0
          ? `Item ${idx + 1}: ${parts.join(', ')}.${missingText}`
          : `Item ${idx + 1}: empty row.${missingText}`,
    })
  })

  return segments
}

export function pickIndianVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null
  }
  const voices = window.speechSynthesis.getVoices()
  if (!voices.length) return null
  return (
    voices.find((v) => v.lang.toLowerCase().includes('en-in')) ||
    voices.find((v) => v.lang.toLowerCase().includes('hi-in')) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
    voices[0]
  )
}

export type ColumnType = 'text' | 'number' | 'date' | 'select'
export type InputMode = 'recap' | 'call_upload' | 'paste' | 'manual'
export type OrderIntent = 'Confirmed Order' | 'Quote / Inquiry' | 'Unclear'
export type OrderStatus = 'Draft' | 'Verified'
export type ConfidenceLevel = 'high' | 'medium' | 'low'

export interface ColumnDefinition {
  id?: string
  key: string
  label: string
  type: ColumnType
  mandatory: boolean
  options: string[]
  sort_order?: number
}

export interface StarterTemplate {
  id: string
  name: string
  description: string
  columns: ColumnDefinition[]
  glossary: string[]
}

export interface Workspace {
  id: string
  shop_name: string
  owner_name: string
  template_id: string
  onboarding_completed: boolean
  glossary: string[]
  columns: ColumnDefinition[]
  updated_at: string
}

export interface OrderRow {
  id: string
  cells: Record<string, string | number | null | undefined>
  confidence: Record<string, ConfidenceLevel>
  missing_mandatory_fields: string[]
}

export interface EditTrailChange {
  row_index: number | null
  field: string
  label: string
  before: unknown
  after: unknown
}

export interface EditTrailEntry {
  timestamp: string
  source: string
  summary: string
  changes: EditTrailChange[]
}

export interface OrderRecord {
  id: string
  input_mode: InputMode
  intent: OrderIntent
  status: OrderStatus
  buyer_name: string
  buyer_phone: string
  detected_language: string
  delivery_date: string
  payment_terms: string
  transcript: string
  notes: string
  rows: OrderRow[]
  edit_trail: EditTrailEntry[]
  created_at: string
  updated_at: string
}

export interface IntegrationStatus {
  wispr: {
    configured: boolean
    url: string
    missing_env: string[]
  }
  gemini: {
    configured: boolean
    model: string
    missing_env: string[]
  }
}

export interface StatusResponse {
  status: string
  app: string
  template_id: string
  onboarding_completed: boolean
  order_count: number
  integrations: IntegrationStatus
}

export interface BannerAlert {
  id: string
  tone: 'amber' | 'blue' | 'green' | 'red'
  title: string
  message: string
  showSampleButton?: boolean
}

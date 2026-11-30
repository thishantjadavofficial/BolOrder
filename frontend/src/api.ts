import type {
  ColumnDefinition,
  InputMode,
  OrderIntent,
  OrderRecord,
  OrderRow,
  StarterTemplate,
  StatusResponse,
  Workspace,
} from './types'

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  })
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const errBody = await res.json()
      detail = errBody.detail || errBody.error || detail
    } catch {
      // ignore parse failure
    }
    throw new Error(detail)
  }
  return res.json() as Promise<T>
}

export const api = {
  getStatus: () => request<StatusResponse>('/api/status'),

  getTemplates: () =>
    request<{ templates: StarterTemplate[] }>('/api/templates'),

  getWorkspace: () => request<Workspace>('/api/workspace'),

  updateWorkspace: (payload: {
    shop_name?: string
    owner_name?: string
    template_id?: string
    onboarding_completed?: boolean
    glossary?: string[]
  }) =>
    request<Workspace>('/api/workspace', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  applyTemplate: (payload: {
    template_id: string
    shop_name?: string
    owner_name?: string
    complete_onboarding?: boolean
  }) =>
    request<Workspace>('/api/workspace/apply-template', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateColumns: (columns: ColumnDefinition[]) =>
    request<Workspace>('/api/workspace/columns', {
      method: 'PUT',
      body: JSON.stringify({ columns }),
    }),

  transcribeAudio: (payload: {
    audio_base64: string
    input_mode: InputMode
    language_hints?: string[]
  }) =>
    request<{
      key_missing?: boolean
      missing_keys?: string[]
      message?: string
      error?: string
      transcript: string
    }>('/api/voice/transcribe', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  extractOrder: (payload: {
    transcript: string
    input_mode: InputMode
    save_draft?: boolean
  }) =>
    request<{
      key_missing?: boolean
      missing_keys?: string[]
      message?: string
      error?: string
      order?: OrderRecord
    }>('/api/orders/extract', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createSampleOrder: (clip_id = 'patel_plywood') =>
    request<{ order: OrderRecord }>('/api/orders/sample', {
      method: 'POST',
      body: JSON.stringify({ clip_id }),
    }),

  patchOrder: (payload: {
    order_id: string
    instruction: string
    source?: 'voice_patch' | 'text_patch'
  }) =>
    request<{
      key_missing?: boolean
      missing_keys?: string[]
      message?: string
      error?: string
      order?: OrderRecord
      changes?: unknown[]
    }>('/api/orders/patch', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listOrders: () => request<{ orders: OrderRecord[] }>('/api/orders'),

  createOrder: (payload: {
    buyer_name: string
    buyer_phone?: string
    detected_language?: string
    delivery_date?: string
    payment_terms?: string
    intent?: OrderIntent
    input_mode?: InputMode
    transcript?: string
    notes?: string
    rows: OrderRow[]
  }) =>
    request<{ order: OrderRecord }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateOrder: (
    orderId: string,
    payload: {
      buyer_name?: string
      buyer_phone?: string
      detected_language?: string
      delivery_date?: string
      payment_terms?: string
      intent?: OrderIntent
      notes?: string
      transcript?: string
      rows?: OrderRow[]
      edit_summary?: string
    }
  ) =>
    request<{ order: OrderRecord }>(`/api/orders/${orderId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteOrder: (orderId: string) =>
    request<{ deleted: boolean; id: string }>(`/api/orders/${orderId}`, {
      method: 'DELETE',
    }),

  approveOrder: (orderId: string) =>
    request<{ order: OrderRecord }>(`/api/orders/${orderId}/approve`, {
      method: 'POST',
    }),
}

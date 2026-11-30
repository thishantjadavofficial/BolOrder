import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from './api'
import { CapturePanel, type SampleClip } from './components/CapturePanel'
import { OnboardingModal } from './components/OnboardingModal'
import { OrderReviewTable } from './components/OrderReviewTable'
import { SavedOrdersDrawer } from './components/SavedOrdersDrawer'
import { SchemaDrawer } from './components/SchemaDrawer'
import { StatusBanner } from './components/StatusBanner'
import { TopNav } from './components/TopNav'
import { WorkSlipModal } from './components/WorkSlipModal'
import type {
  BannerAlert,
  ColumnDefinition,
  InputMode,
  IntegrationStatus,
  OrderIntent,
  OrderRecord,
  OrderRow,
  StarterTemplate,
  Workspace,
} from './types'

export default function App() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [templates, setTemplates] = useState<StarterTemplate[]>([])
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null)
  const [orders, setOrders] = useState<OrderRecord[]>([])
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)
  const [sessionAudioByOrderId, setSessionAudioByOrderId] = useState<
    Record<string, string>
  >({})
  const [lastSampleClipId, setLastSampleClipId] = useState<string>('patel_plywood')

  const [alert, setAlert] = useState<BannerAlert | null>(null)
  const [processingStage, setProcessingStage] = useState<string | null>(null)

  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [schemaOpen, setSchemaOpen] = useState(false)
  const [ledgerOpen, setLedgerOpen] = useState(false)
  const [workSlipOpen, setWorkSlipOpen] = useState(false)

  const pushAlert = useCallback(
    (
      tone: BannerAlert['tone'],
      title: string,
      message: string,
      showSampleButton = false
    ) => {
      setAlert({
        id: String(Date.now()),
        tone,
        title,
        message,
        showSampleButton,
      })
    },
    []
  )

  const loadInitialData = useCallback(async () => {
    try {
      const [statusRes, wsRes, tplRes, ordersRes] = await Promise.all([
        api.getStatus(),
        api.getWorkspace(),
        api.getTemplates(),
        api.listOrders(),
      ])
      setIntegrations(statusRes.integrations)
      setWorkspace(wsRes)
      setTemplates(tplRes.templates)
      setOrders(ordersRes.orders)
      if (ordersRes.orders.length > 0) {
        setSelectedOrderId(ordersRes.orders[0].id)
      }
      if (!wsRes.onboarding_completed) {
        setOnboardingOpen(true)
      }
    } catch (err) {
      pushAlert(
        'red',
        'Failed to load BolOrder',
        err instanceof Error ? err.message : 'Backend connection error.'
      )
    }
  }, [pushAlert])

  useEffect(() => {
    void loadInitialData()
  }, [loadInitialData])

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  )

  const upsertOrderInState = (order: OrderRecord) => {
    setOrders((prev) => {
      const exists = prev.some((o) => o.id === order.id)
      if (exists) {
        return prev.map((o) => (o.id === order.id ? order : o))
      }
      return [order, ...prev]
    })
    setSelectedOrderId(order.id)
  }

  const handleSaveSetup = async (payload: {
    shop_name: string
    owner_name: string
    template_id: string
    columns: ColumnDefinition[]
    glossary: string[]
  }) => {
    await api.applyTemplate({
      template_id: payload.template_id,
      shop_name: payload.shop_name,
      owner_name: payload.owner_name,
      complete_onboarding: true,
    })
    await api.updateColumns(payload.columns)
    const ws = await api.updateWorkspace({
      glossary: payload.glossary,
      onboarding_completed: true,
    })
    setWorkspace(ws)
    const freshOrders = await api.listOrders()
    setOrders(freshOrders.orders)
    pushAlert(
      'green',
      'Shop table ready',
      `Configured ${ws.columns.length} columns in local SQLite.`
    )
  }

  const handleExploreDemo = async () => {
    const ws = await api.updateWorkspace({ onboarding_completed: true })
    setWorkspace(ws)
  }

  const handleTrySampleOrder = async (clipId = lastSampleClipId) => {
    const res = await api.createSampleOrder(clipId)
    upsertOrderInState(res.order)
    pushAlert(
      'green',
      `Loaded Sample Order ${res.order.id}`,
      'Review amber missing specs, test Read Aloud (TTS), Approve & Save, or open Work Slip.'
    )
  }

  const handleTriggerSampleClip = async (clip: SampleClip) => {
    setLastSampleClipId(clip.id)
    if (!integrations?.gemini.configured) {
      pushAlert(
        'amber',
        'Gemini API key not set',
        'Add GEMINI_API_KEY in .env for live AI extraction, or try the built-in sample flow right now.',
        true
      )
      return
    }
    await handleExtractTranscriptText(clip.transcript, clip.inputMode)
  }

  const handleProcessNormalizedAudio = async ({
    wavBase64,
    inputMode,
    audioUrl,
    metaLabel,
  }: {
    wavBase64: string
    inputMode: InputMode
    audioUrl: string
    durationSeconds: number
    metaLabel: string
  }) => {
    setProcessingStage(`Transcribing via Wispr Flow (${metaLabel})...`)
    try {
      const tr = await api.transcribeAudio({
        audio_base64: wavBase64,
        input_mode: inputMode,
      })

      if (tr.key_missing) {
        pushAlert(
          'amber',
          'Wispr Flow API key not set',
          tr.message ||
            'Add WISPR_API_KEY in .env to enable live transcription.',
          true
        )
        return
      }
      if (tr.error) {
        pushAlert('red', 'Transcription error', tr.error)
        return
      }
      if (!tr.transcript) {
        pushAlert(
          'amber',
          'No speech detected',
          'Try speaking closer to the microphone.'
        )
        return
      }

      const created = await handleExtractTranscriptText(tr.transcript, inputMode)
      if (created && audioUrl) {
        setSessionAudioByOrderId((prev) => ({
          ...prev,
          [created.id]: audioUrl,
        }))
      }
    } finally {
      setProcessingStage(null)
    }
  }

  const handleExtractTranscriptText = async (
    transcript: string,
    inputMode: InputMode
  ): Promise<OrderRecord | null> => {
    setProcessingStage('Extracting structured order with Gemini...')
    try {
      const ex = await api.extractOrder({
        transcript,
        input_mode: inputMode,
        save_draft: true,
      })
      if (ex.key_missing) {
        pushAlert(
          'amber',
          'Gemini API key not set',
          ex.message ||
            'Add GEMINI_API_KEY in .env to enable AI order extraction.',
          true
        )
        return null
      }
      if (ex.error) {
        pushAlert('red', 'Extraction error', ex.error)
        return null
      }
      if (ex.order) {
        upsertOrderInState(ex.order)
        pushAlert(
          'green',
          `Draft ${ex.order.id} created`,
          `Extracted ${ex.order.rows.length} item(s) for ${ex.order.buyer_name || 'Walk-in Buyer'}.`
        )
        return ex.order
      }
      return null
    } finally {
      setProcessingStage(null)
    }
  }

  const handleCreateManualOrder = async () => {
    if (!workspace) return
    const emptyRow: OrderRow = {
      id: `row_${Date.now()}`,
      cells: {},
      confidence: {},
      missing_mandatory_fields: workspace.columns
        .filter((c) => c.mandatory)
        .map((c) => c.key),
    }
    const res = await api.createOrder({
      buyer_name: 'New Counter Order',
      intent: 'Confirmed Order',
      input_mode: 'manual',
      rows: [emptyRow],
    })
    upsertOrderInState(res.order)
    pushAlert(
      'blue',
      `Created ${res.order.id}`,
      'Fill in buyer details and line items directly in the table.'
    )
  }

  const handleUpdateOrder = async (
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
  ) => {
    const res = await api.updateOrder(orderId, patch)
    upsertOrderInState(res.order)
  }

  const handleSpeakFixVoice = async (orderId: string, wavBase64: string) => {
    const tr = await api.transcribeAudio({
      audio_base64: wavBase64,
      input_mode: 'recap',
    })
    if (tr.key_missing) {
      pushAlert(
        'amber',
        'Wispr Flow API key not set',
        tr.message || 'Add WISPR_API_KEY in .env to enable voice corrections.',
        true
      )
      return
    }
    if (tr.error) {
      pushAlert('red', 'Voice fix transcription failed', tr.error)
      return
    }
    if (tr.transcript) {
      await handleSpeakFixText(orderId, tr.transcript, 'voice_patch')
    }
  }

  const handleSpeakFixText = async (
    orderId: string,
    instruction: string,
    source: 'voice_patch' | 'text_patch' = 'text_patch'
  ) => {
    const res = await api.patchOrder({ order_id: orderId, instruction, source })
    if (res.key_missing) {
      pushAlert(
        'amber',
        'Gemini API key not set',
        res.message ||
          'Add GEMINI_API_KEY in .env to enable Speak Fix AI patching.',
        true
      )
      return
    }
    if (res.error) {
      pushAlert('red', 'Speak Fix error', res.error)
      return
    }
    if (res.order) {
      upsertOrderInState(res.order)
      pushAlert(
        'green',
        `Patched ${res.order.id}`,
        `Applied ${res.changes?.length || 0} change(s) from "${instruction}".`
      )
    }
  }

  const handleApproveOrder = async (orderId: string) => {
    const res = await api.approveOrder(orderId)
    upsertOrderInState(res.order)
    pushAlert(
      'green',
      `${res.order.id} Approved & Saved`,
      'Order marked Verified in BolOrder table. Staff Work Slip is ready to print.'
    )
  }

  const handleDeleteOrder = async (orderId: string) => {
    await api.deleteOrder(orderId)
    setOrders((prev) => {
      const next = prev.filter((o) => o.id !== orderId)
      if (selectedOrderId === orderId) {
        setSelectedOrderId(next[0]?.id || null)
      }
      return next
    })
    pushAlert('blue', 'Order removed', `${orderId} deleted from SQLite ledger.`)
  }

  if (!workspace) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F5F7] text-[14px] text-[#6E6E73]">
        Loading BolOrder counter...
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#F5F5F7] pb-14">
      <TopNav
        workspace={workspace}
        templates={templates}
        integrations={integrations}
        orderCount={orders.length}
        onOpenOnboarding={() => setOnboardingOpen(true)}
        onOpenSchemaDrawer={() => setSchemaOpen(true)}
        onOpenLedgerDrawer={() => setLedgerOpen(true)}
        onCreateManualOrder={() => void handleCreateManualOrder()}
      />

      <div className="px-4 sm:px-6 lg:px-8">
        <StatusBanner
          alert={alert}
          onTrySampleOrder={() => handleTrySampleOrder(lastSampleClipId)}
          onDismiss={() => setAlert(null)}
        />
      </div>

      <main className="mx-auto mt-5 max-w-[1280px] space-y-5 px-4 sm:px-6 lg:px-8">
        {/* Top Card: Capture Section */}
        <CapturePanel
          processingStage={processingStage}
          onProcessNormalizedAudio={handleProcessNormalizedAudio}
          onExtractTranscriptText={async (txt, mode) => {
            await handleExtractTranscriptText(txt, mode)
          }}
          onTriggerSampleClip={handleTriggerSampleClip}
          onError={(title, msg) => pushAlert('red', title, msg)}
        />

        {/* Quick Order Switcher Pills */}
        {orders.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-medium text-[#86868B]">
              Recent Orders:
            </span>
            {orders.slice(0, 6).map((o) => {
              const active = o.id === selectedOrderId
              const missing = o.rows.reduce(
                (acc, r) => acc + r.missing_mandatory_fields.length,
                0
              )
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setSelectedOrderId(o.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-medium transition ${
                    active
                      ? 'border-[#0071E3] bg-[#0071E3] text-white shadow-pill'
                      : 'border-black/[0.08] bg-white text-[#1D1D1F] hover:bg-[#F5F5F7]'
                  }`}
                >
                  <span className="tabular-nums">{o.id}</span>
                  <span>·</span>
                  <span className="max-w-[140px] truncate">
                    {o.buyer_name || 'Walk-in'}
                  </span>
                  {missing > 0 && (
                    <span
                      className={`tabular-nums rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                        active
                          ? 'bg-white/25 text-white'
                          : 'bg-[#FFF8EB] text-[#B26800]'
                      }`}
                    >
                      {missing} missing
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        )}

        {/* Main Workspace: Live Order Check Sheet */}
        <OrderReviewTable
          order={selectedOrder}
          columns={workspace.columns}
          onUpdateOrder={handleUpdateOrder}
          onSpeakFixVoice={handleSpeakFixVoice}
          onSpeakFixText={(id, text) =>
            handleSpeakFixText(id, text, 'text_patch')
          }
          onApproveOrder={handleApproveOrder}
          onDeleteOrder={handleDeleteOrder}
          onOpenWorkSlip={() => setWorkSlipOpen(true)}
          onError={(title, msg) => pushAlert('red', title, msg)}
        />
      </main>

      {/* Modals & Slide-Over Drawers */}
      <OnboardingModal
        isOpen={onboardingOpen}
        workspace={workspace}
        templates={templates}
        onClose={() => setOnboardingOpen(false)}
        onSaveSetup={handleSaveSetup}
        onExploreDemo={handleExploreDemo}
      />

      <SchemaDrawer
        isOpen={schemaOpen}
        workspace={workspace}
        onClose={() => setSchemaOpen(false)}
        onSaveColumns={async (cols) => {
          const ws = await api.updateColumns(cols)
          setWorkspace(ws)
          const fresh = await api.listOrders()
          setOrders(fresh.orders)
          pushAlert(
            'green',
            'Columns updated',
            `Saved ${cols.length} active columns.`
          )
        }}
        onSaveGlossary={async (glossary) => {
          const ws = await api.updateWorkspace({ glossary })
          setWorkspace(ws)
        }}
      />

      <SavedOrdersDrawer
        isOpen={ledgerOpen}
        orders={orders}
        selectedOrderId={selectedOrderId}
        sessionAudioByOrderId={sessionAudioByOrderId}
        onSelectOrder={setSelectedOrderId}
        onExportCsv={() => {
          window.location.href = '/api/orders/export/csv'
        }}
        onClose={() => setLedgerOpen(false)}
      />

      <WorkSlipModal
        isOpen={workSlipOpen}
        order={selectedOrder}
        columns={workspace.columns}
        shopName={workspace.shop_name}
        onClose={() => setWorkSlipOpen(false)}
      />
    </div>
  )
}

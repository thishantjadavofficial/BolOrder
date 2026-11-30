import { useEffect, useState } from 'react'
import { Loader2, Plus, Trash2, X } from 'lucide-react'
import type {
  ColumnDefinition,
  ColumnType,
  StarterTemplate,
  Workspace,
} from '../types'

interface OnboardingModalProps {
  isOpen: boolean
  workspace: Workspace
  templates: StarterTemplate[]
  onClose: () => void
  onSaveSetup: (payload: {
    shop_name: string
    owner_name: string
    template_id: string
    columns: ColumnDefinition[]
    glossary: string[]
  }) => Promise<void>
  onExploreDemo: () => Promise<void>
}

export function OnboardingModal({
  isOpen,
  workspace,
  templates,
  onClose,
  onSaveSetup,
  onExploreDemo,
}: OnboardingModalProps) {
  const [shopName, setShopName] = useState(workspace.shop_name)
  const [ownerName, setOwnerName] = useState(workspace.owner_name)
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    workspace.template_id || 'hardware_plywood'
  )
  const [draftColumns, setDraftColumns] = useState<ColumnDefinition[]>(
    workspace.columns
  )
  const [glossaryText, setGlossaryText] = useState(workspace.glossary.join(', '))
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setShopName(workspace.shop_name)
    setOwnerName(workspace.owner_name)
    setSelectedTemplateId(workspace.template_id || 'hardware_plywood')
    setDraftColumns(workspace.columns)
    setGlossaryText(workspace.glossary.join(', '))
  }, [workspace])

  if (!isOpen) return null

  const handleSelectTemplate = (tpl: StarterTemplate) => {
    setSelectedTemplateId(tpl.id)
    setDraftColumns(
      tpl.columns.map((c) => ({ ...c, options: [...(c.options || [])] }))
    )
    setGlossaryText(tpl.glossary.join(', '))
  }

  const handleAddColumn = () => {
    const idx = draftColumns.length + 1
    setDraftColumns([
      ...draftColumns,
      {
        key: `custom_col_${idx}`,
        label: `Column ${idx}`,
        type: 'text',
        mandatory: false,
        options: [],
      },
    ])
  }

  const handleUpdateCol = (index: number, patch: Partial<ColumnDefinition>) => {
    setDraftColumns((prev) =>
      prev.map((c, i) => (i === index ? { ...c, ...patch } : c))
    )
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const cleanedCols = draftColumns
        .filter((c) => c.label.trim())
        .map((c, idx) => ({
          ...c,
          key:
            c.key.trim() ||
            c.label
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .replace(/^_|_$/g, '') ||
            `col_${idx + 1}`,
          label: c.label.trim(),
        }))
      const glossary = glossaryText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)

      await onSaveSetup({
        shop_name: shopName.trim() || 'BolOrder Shop',
        owner_name: ownerName.trim(),
        template_id: selectedTemplateId,
        columns: cleanedCols,
        glossary,
      })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-md">
      <div className="apple-card relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[24px] bg-white shadow-sheet">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-black/[0.06] px-6 py-5">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-wider text-[#0071E3]">
              Shop Table Setup
            </p>
            <h2 className="apple-heading mt-0.5 text-[22px] font-semibold text-[#1D1D1F]">
              Configure your BolOrder table & trade glossary
            </h2>
            <p className="mt-1 text-[13px] text-[#6E6E73]">
              Pick an industry starter template or customize columns freely—saved natively in local SQLite.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup"
            className="rounded-full p-2 text-[#86868B] transition hover:bg-black/5 hover:text-[#1D1D1F]"
          >
            <X className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#6E6E73]">
                Shop / Business Name
              </label>
              <input
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="Shree Ganesh Ply & Hardware"
                className="w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7]/60 px-3 py-2 text-[14px] text-[#1D1D1F] outline-none transition focus:border-[#0071E3] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#6E6E73]">
                Owner / Counter Operator
              </label>
              <input
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Rajeshbhai"
                className="w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7]/60 px-3 py-2 text-[14px] text-[#1D1D1F] outline-none transition focus:border-[#0071E3] focus:bg-white"
              />
            </div>
          </div>

          {/* Starter Template Picker */}
          <div>
            <label className="mb-2 block text-[12px] font-medium text-[#6E6E73]">
              Industry Starter Template
            </label>
            <div className="flex flex-wrap gap-2">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleSelectTemplate(tpl)}
                  className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                    selectedTemplateId === tpl.id
                      ? 'bg-[#0071E3] text-white shadow-pill'
                      : 'border border-black/[0.08] bg-[#F5F5F7] text-[#1D1D1F] hover:bg-[#E8E8ED]'
                  }`}
                >
                  {tpl.name}
                </button>
              ))}
            </div>
          </div>

          {/* Column Preview & Quick Editor */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12px] font-medium text-[#6E6E73]">
                Order Line-Item Columns ({draftColumns.length})
              </span>
              <button
                type="button"
                onClick={handleAddColumn}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium text-[#0071E3] hover:bg-[#0071E3]/10"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
                Add Column
              </button>
            </div>
            <div className="space-y-2 rounded-2xl border border-black/[0.06] bg-[#F5F5F7]/60 p-3">
              {draftColumns.map((col, idx) => (
                <div
                  key={`${col.key}-${idx}`}
                  className="grid grid-cols-12 items-center gap-2 rounded-xl bg-white px-3 py-2 shadow-sm"
                >
                  <input
                    value={col.label}
                    onChange={(e) =>
                      handleUpdateCol(idx, { label: e.target.value })
                    }
                    placeholder="Column Label"
                    className="col-span-5 rounded-lg border border-black/[0.08] px-2.5 py-1 text-[13px] outline-none focus:border-[#0071E3]"
                  />
                  <select
                    value={col.type}
                    onChange={(e) =>
                      handleUpdateCol(idx, {
                        type: e.target.value as ColumnType,
                      })
                    }
                    className="col-span-3 rounded-lg border border-black/[0.08] bg-white px-2 py-1 text-[12px] outline-none focus:border-[#0071E3]"
                  >
                    <option value="text">Text</option>
                    <option value="number">Number</option>
                    <option value="date">Date</option>
                    <option value="select">Select</option>
                  </select>
                  <label className="col-span-3 flex cursor-pointer items-center gap-1.5 text-[12px] text-[#6E6E73]">
                    <input
                      type="checkbox"
                      checked={col.mandatory}
                      onChange={(e) =>
                        handleUpdateCol(idx, { mandatory: e.target.checked })
                      }
                      className="rounded accent-[#0071E3]"
                    />
                    <span>Mandatory</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftColumns((prev) =>
                        prev.filter((_, i) => i !== idx)
                      )
                    }
                    aria-label="Remove column"
                    className="col-span-1 flex justify-end text-[#86868B] hover:text-[#FF3B30]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Shop Glossary */}
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[#6E6E73]">
              Shop Glossary (comma-separated brands, sizes, and Indian unit aliases)
            </label>
            <input
              value={glossaryText}
              onChange={(e) => setGlossaryText(e.target.value)}
              placeholder="Century Ply, panna, taka, sheets, mm, sava, dedh"
              className="w-full rounded-xl border border-black/[0.1] bg-[#F5F5F7]/60 px-3 py-2 text-[13px] text-[#1D1D1F] outline-none transition focus:border-[#0071E3] focus:bg-white"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] bg-[#F5F5F7]/50 px-6 py-4">
          <button
            type="button"
            onClick={async () => {
              await onExploreDemo()
              onClose()
            }}
            className="rounded-full px-4 py-2 text-[13px] font-medium text-[#6E6E73] transition hover:bg-black/5 hover:text-[#1D1D1F]"
          >
            Continue with Demo Orders
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-full bg-[#0071E3] px-5 py-2 text-[13px] font-medium text-white shadow-pill transition hover:bg-[#0062C4] disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Save & Start Counter</span>
          </button>
        </div>
      </div>
    </div>
  )
}

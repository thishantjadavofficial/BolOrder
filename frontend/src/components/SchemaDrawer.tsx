import { useEffect, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import type { ColumnDefinition, ColumnType, Workspace } from '../types'

interface SchemaDrawerProps {
  isOpen: boolean
  workspace: Workspace
  onClose: () => void
  onSaveColumns: (columns: ColumnDefinition[]) => Promise<void>
  onSaveGlossary: (glossary: string[]) => Promise<void>
}

export function SchemaDrawer({
  isOpen,
  workspace,
  onClose,
  onSaveColumns,
  onSaveGlossary,
}: SchemaDrawerProps) {
  const [cols, setCols] = useState<ColumnDefinition[]>(workspace.columns)
  const [glossary, setGlossary] = useState<string[]>(workspace.glossary)
  const [newTerm, setNewTerm] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setCols(workspace.columns)
    setGlossary(workspace.glossary)
  }, [workspace])

  if (!isOpen) return null

  const moveColumn = (index: number, dir: -1 | 1) => {
    const target = index + dir
    if (target < 0 || target >= cols.length) return
    const next = [...cols]
    ;[next[index], next[target]] = [next[target], next[index]]
    setCols(next)
  }

  const addColumn = () => {
    const num = cols.length + 1
    setCols([
      ...cols,
      {
        key: `field_${num}`,
        label: `Custom Field ${num}`,
        type: 'text',
        mandatory: false,
        options: [],
      },
    ])
  }

  const handleSaveAll = async () => {
    setSaving(true)
    try {
      const sanitized = cols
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
      await onSaveColumns(sanitized)
      await onSaveGlossary(glossary)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const addGlossaryTerm = () => {
    const t = newTerm.trim()
    if (!t || glossary.includes(t)) return
    setGlossary([...glossary, t])
    setNewTerm('')
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/20 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-sheet transition-transform duration-200 ease-apple">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4">
          <div>
            <h2 className="apple-heading text-[18px] font-semibold text-[#1D1D1F]">
              Customize Columns & Glossary
            </h2>
            <p className="text-[12px] text-[#6E6E73]">
              Add, rename, reorder, or delete columns anytime without breaking past rows.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-[#86868B] hover:bg-black/5 hover:text-[#1D1D1F]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[13px] font-semibold uppercase tracking-wide text-[#6E6E73]">
                Order Table Columns
              </h3>
              <button
                type="button"
                onClick={addColumn}
                className="inline-flex items-center gap-1 rounded-full bg-[#0071E3]/10 px-3 py-1 text-[12px] font-medium text-[#0071E3] hover:bg-[#0071E3]/15"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Column
              </button>
            </div>

            <div className="space-y-2.5">
              {cols.map((col, idx) => (
                <div
                  key={`${col.key}-${idx}`}
                  className="space-y-2 rounded-2xl border border-black/[0.07] bg-[#F5F5F7]/60 p-3"
                >
                  <div className="flex items-center gap-2">
                    <input
                      value={col.label}
                      onChange={(e) =>
                        setCols((prev) =>
                          prev.map((c, i) =>
                            i === idx ? { ...c, label: e.target.value } : c
                          )
                        )
                      }
                      placeholder="Label"
                      className="flex-1 rounded-lg border border-black/[0.08] bg-white px-2.5 py-1.5 text-[13px] font-medium outline-none focus:border-[#0071E3]"
                    />
                    <select
                      value={col.type}
                      onChange={(e) =>
                        setCols((prev) =>
                          prev.map((c, i) =>
                            i === idx
                              ? { ...c, type: e.target.value as ColumnType }
                              : c
                          )
                        )
                      }
                      className="rounded-lg border border-black/[0.08] bg-white px-2 py-1.5 text-[12px] outline-none focus:border-[#0071E3]"
                    >
                      <option value="text">Text</option>
                      <option value="number">Number</option>
                      <option value="date">Date</option>
                      <option value="select">Select</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => moveColumn(idx, -1)}
                      disabled={idx === 0}
                      className="rounded-lg p-1 text-[#6E6E73] hover:bg-white disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveColumn(idx, 1)}
                      disabled={idx === cols.length - 1}
                      className="rounded-lg p-1 text-[#6E6E73] hover:bg-white disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setCols((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded-lg p-1 text-[#86868B] hover:text-[#FF3B30]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <div className="flex items-center gap-2">
                      <span className="text-[#86868B]">Key:</span>
                      <input
                        value={col.key}
                        onChange={(e) =>
                          setCols((prev) =>
                            prev.map((c, i) =>
                              i === idx ? { ...c, key: e.target.value } : c
                            )
                          )
                        }
                        className="w-32 rounded border border-black/[0.08] bg-white px-2 py-0.5 font-mono text-[11px] outline-none focus:border-[#0071E3]"
                      />
                    </div>
                    <label className="flex cursor-pointer items-center gap-1.5 text-[#6E6E73]">
                      <input
                        type="checkbox"
                        checked={col.mandatory}
                        onChange={(e) =>
                          setCols((prev) =>
                            prev.map((c, i) =>
                              i === idx
                                ? { ...c, mandatory: e.target.checked }
                                : c
                            )
                          )
                        }
                        className="accent-[#0071E3]"
                      />
                      <span>Mandatory spec</span>
                    </label>
                  </div>

                  {col.type === 'select' && (
                    <input
                      value={(col.options || []).join(', ')}
                      onChange={(e) =>
                        setCols((prev) =>
                          prev.map((c, i) =>
                            i === idx
                              ? {
                                  ...c,
                                  options: e.target.value
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                }
                              : c
                          )
                        )
                      }
                      placeholder="Dropdown options (comma-separated)"
                      className="w-full rounded-lg border border-black/[0.08] bg-white px-2.5 py-1 text-[12px] outline-none focus:border-[#0071E3]"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Glossary Section */}
          <div>
            <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-[#6E6E73]">
              Shop Glossary (Wispr + Gemini Context)
            </h3>
            <div className="flex gap-2">
              <input
                value={newTerm}
                onChange={(e) => setNewTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') addGlossaryTerm()
                }}
                placeholder="Add brand, size, or unit (e.g. panna, taka, Sainik 710)"
                className="flex-1 rounded-full border border-black/[0.1] bg-[#F5F5F7]/70 px-3.5 py-1.5 text-[13px] outline-none focus:border-[#0071E3] focus:bg-white"
              />
              <button
                type="button"
                onClick={addGlossaryTerm}
                className="rounded-full bg-[#1D1D1F] px-4 py-1.5 text-[12px] font-medium text-white hover:bg-black/85"
              >
                Add
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {glossary.map((term) => (
                <span
                  key={term}
                  className="inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-[#F5F5F7] px-3 py-1 text-[12px] text-[#1D1D1F]"
                >
                  <span>{term}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setGlossary((prev) => prev.filter((t) => t !== term))
                    }
                    className="text-[#86868B] hover:text-[#FF3B30]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 border-t border-black/[0.06] bg-[#F5F5F7]/50 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-4 py-2 text-[13px] font-medium text-[#6E6E73] hover:bg-black/5"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveAll}
            className="inline-flex items-center gap-2 rounded-full bg-[#0071E3] px-5 py-2 text-[13px] font-medium text-white shadow-pill hover:bg-[#0062C4] disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Save Changes</span>
          </button>
        </div>
      </div>
    </div>
  )
}

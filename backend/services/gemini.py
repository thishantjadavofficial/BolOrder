"""Schema-driven Gemini extraction, Speak Fix JSON diff patching, and key-less sample builder."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta
from typing import Any, Literal
from pydantic import BaseModel, Field

from google import genai
from google.genai import types

from ..config import settings
from ..database import IST


class ExtractedCell(BaseModel):
    column_key: str = Field(
        description="Exact column key from the active shop table schema."
    )
    value_str: str | None = Field(
        default=None,
        description="Extracted value formatted cleanly, or null if not stated in transcript.",
    )
    confidence: Literal["high", "medium", "low"] = Field(
        default="high",
        description="Extraction confidence for this cell: high, medium, or low.",
    )


class ExtractedRow(BaseModel):
    cells: list[ExtractedCell] = Field(default_factory=list)


class ExtractedOrderSchema(BaseModel):
    intent: Literal["Confirmed Order", "Quote / Inquiry", "Unclear"]
    buyer_name: str = ""
    buyer_phone: str = ""
    detected_language: str = Field(
        default="Hinglish",
        description="Primary language mix detected, e.g. Hinglish, Gujlish, Hindi, Gujarati, Indian English.",
    )
    delivery_date: str = Field(
        default="",
        description="ISO YYYY-MM-DD resolved against current IST date, or empty string if unmentioned.",
    )
    payment_terms: str = Field(
        default="",
        description="Payment terms if mentioned, e.g. Cash, 30 days credit, Advance, PDC.",
    )
    notes: str = ""
    items: list[ExtractedRow] = Field(default_factory=list)


class PatchCell(BaseModel):
    column_key: str
    value_str: str | None = None


class PatchRowOperation(BaseModel):
    row_index: int = Field(
        description="0-based index of existing row to update/remove, or -1 when adding a new row."
    )
    action: Literal["update", "add", "remove"] = "update"
    cells: list[PatchCell] = Field(default_factory=list)


class OrderPatchSchema(BaseModel):
    buyer_name: str | None = None
    buyer_phone: str | None = None
    delivery_date: str | None = None
    payment_terms: str | None = None
    intent: Literal["Confirmed Order", "Quote / Inquiry", "Unclear"] | None = None
    notes: str | None = None
    row_operations: list[PatchRowOperation] = Field(default_factory=list)
    summary: str = Field(description="Short 1-sentence summary of what changed.")


def _coerce_cell_value(raw: str | None, col_type: str) -> Any:
    if raw is None:
        return None
    text = str(raw).strip()
    if text == "" or text.lower() in {"null", "none", "n/a", "unknown"}:
        return None
    if col_type == "number":
        cleaned = text.replace(",", "").replace("₹", "").strip()
        try:
            num = float(cleaned)
            return int(num) if num.is_integer() else round(num, 4)
        except ValueError:
            return text
    return text


def _build_schema_prompt_block(columns: list[dict[str, Any]]) -> str:
    lines = []
    for c in columns:
        opts = f", options={c.get('options')}" if c.get("options") else ""
        mand = "MANDATORY" if c.get("mandatory") else "optional"
        lines.append(
            f"- key: `{c['key']}` | label: \"{c['label']}\" | type: {c.get('type', 'text')} | {mand}{opts}"
        )
    return "\n".join(lines)


async def extract_order_from_transcript(
    transcript: str,
    columns: list[dict[str, Any]],
    glossary: list[str],
    input_mode: str,
) -> dict[str, Any]:
    if not settings.gemini_api_key:
        return {
            "key_missing": True,
            "missing_keys": ["GEMINI_API_KEY"],
            "message": "Gemini API key not set — add GEMINI_API_KEY in .env to enable AI order extraction",
        }

    now_ist = datetime.now(IST)
    col_map = {c["key"]: c for c in columns}

    system_instruction = (
        "You are BolOrder's B2B trade order parser for Indian wholesalers, distributors, and local workshops. "
        "You receive multilingual Indian speech transcripts (Hinglish, Gujlish, Hindi, Gujarati, Indian English) "
        "and map line items strictly into the shop's active SQLite table schema.\n\n"
        "CRITICAL RULES:\n"
        "1. Map every item field ONLY to exact `column_key` values from the Active Schema. Never invent column keys.\n"
        "2. Normalize Indian numbers & fractions: 'sava' = 1.25 (sava sau = 125), 'dedh' = 1.5 (dedh sau = 150, dedh hazar = 1500), "
        "'dhai' = 2.5 (dhai hazar = 2500), 'paune' = minus 0.25 (paune do = 1.75), 'hazar' = 1000, 'lakh' = 100000.\n"
        "3. Resolve mid-sentence edits (e.g. '50 sheets—nahi 40 kar do' -> 40).\n"
        "4. NEVER invent or guess missing mandatory specs (thickness, size, shade, dimensions, GSM). "
        "If a spec is missing or ambiguous, omit it or set `value_str` to null with `confidence: 'low'` so it highlights in amber.\n"
        "5. Optional rate/price columns may be null if unmentioned.\n"
        "6. Resolve relative delivery dates ('kal', 'parso', 'Saturday') to YYYY-MM-DD using Current IST DateTime.\n"
        "7. Extract `detected_language`, `payment_terms`, and classify `intent` as 'Confirmed Order', 'Quote / Inquiry', or 'Unclear'."
    )

    user_prompt = (
        f"Current IST DateTime: {now_ist.strftime('%Y-%m-%d %H:%M IST (%A)')}\n"
        f"Input Mode: {input_mode}\n"
        f"Shop Glossary / Trade Terms: {json.dumps(glossary, ensure_ascii=False)}\n\n"
        f"Active Table Columns:\n{_build_schema_prompt_block(columns)}\n\n"
        f"Transcript:\n\"\"\"{transcript}\"\"\""
    )

    try:
        client = genai.Client(api_key=settings.gemini_api_key)
        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=user_prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                response_schema=ExtractedOrderSchema,
                temperature=0.1,
            ),
        )
        parsed = ExtractedOrderSchema.model_validate_json(response.text)
    except Exception as exc:
        return {
            "key_missing": False,
            "error": f"Gemini extraction failed: {exc}",
        }

    formatted_rows: list[dict[str, Any]] = []
    for idx, row in enumerate(parsed.items):
        cells: dict[str, Any] = {}
        confidence: dict[str, str] = {}
        for cell in row.cells:
            if cell.column_key not in col_map:
                continue
            col_type = col_map[cell.column_key].get("type", "text")
            coerced = _coerce_cell_value(cell.value_str, col_type)
            if coerced is not None:
                cells[cell.column_key] = coerced
                confidence[cell.column_key] = cell.confidence
        formatted_rows.append(
            {
                "id": f"row_{idx + 1}_{uuid.uuid4().hex[:4]}",
                "cells": cells,
                "confidence": confidence,
            }
        )

    return {
        "key_missing": False,
        "extracted": {
            "intent": parsed.intent,
            "buyer_name": parsed.buyer_name.strip(),
            "buyer_phone": parsed.buyer_phone.strip(),
            "detected_language": parsed.detected_language.strip() or "Hinglish",
            "delivery_date": parsed.delivery_date.strip(),
            "payment_terms": parsed.payment_terms.strip(),
            "notes": parsed.notes.strip(),
            "rows": formatted_rows,
        },
    }


async def patch_order_with_instruction(
    order: dict[str, Any],
    instruction: str,
    columns: list[dict[str, Any]],
    glossary: list[str],
) -> dict[str, Any]:
    if not settings.gemini_api_key:
        return {
            "key_missing": True,
            "missing_keys": ["GEMINI_API_KEY"],
            "message": "Gemini API key not set — add GEMINI_API_KEY in .env to enable Speak Fix AI patching",
        }

    now_ist = datetime.now(IST)
    col_map = {c["key"]: c for c in columns}

    system_instruction = (
        "You are BolOrder's Speak Fix JSON diff patcher. "
        "Given an existing order and a short spoken/typed correction from the shop owner, "
        "output ONLY the fields or row operations that need to change while preserving all others. "
        "Normalize Indian numbers (sava=1.25, dedh=1.5, dhai=2.5, hazar=1000) and resolve relative dates to YYYY-MM-DD."
    )

    compact_order = {
        "buyer_name": order.get("buyer_name", ""),
        "buyer_phone": order.get("buyer_phone", ""),
        "delivery_date": order.get("delivery_date", ""),
        "payment_terms": order.get("payment_terms", ""),
        "intent": order.get("intent", "Confirmed Order"),
        "notes": order.get("notes", ""),
        "rows": [
            {"row_index": i, "cells": r.get("cells", {})}
            for i, r in enumerate(order.get("rows", []))
        ],
    }

    user_prompt = (
        f"Current IST DateTime: {now_ist.strftime('%Y-%m-%d %H:%M IST (%A)')}\n"
        f"Shop Glossary: {json.dumps(glossary, ensure_ascii=False)}\n"
        f"Active Schema Columns:\n{_build_schema_prompt_block(columns)}\n\n"
        f"Current Order JSON:\n{json.dumps(compact_order, ensure_ascii=False, indent=2)}\n\n"
        f"Owner Correction Instruction:\n\"\"\"{instruction}\"\"\""
    )

    try:
        client = genai.Client(api_key=settings.gemini_api_key)
        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=user_prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                response_schema=OrderPatchSchema,
                temperature=0.05,
            ),
        )
        patch = OrderPatchSchema.model_validate_json(response.text)
    except Exception as exc:
        return {
            "key_missing": False,
            "error": f"Gemini patch failed: {exc}",
        }

    changes: list[dict[str, Any]] = []
    updated_fields: dict[str, Any] = {}

    for top_key in ("buyer_name", "buyer_phone", "delivery_date", "payment_terms", "intent", "notes"):
        new_val = getattr(patch, top_key)
        if new_val is not None and new_val != order.get(top_key):
            changes.append(
                {
                    "row_index": None,
                    "field": top_key,
                    "label": top_key.replace("_", " ").title(),
                    "before": order.get(top_key, ""),
                    "after": new_val,
                }
            )
            updated_fields[top_key] = new_val

    rows = [
        {
            "id": r.get("id") or f"row_{i + 1}_{uuid.uuid4().hex[:4]}",
            "cells": dict(r.get("cells") or {}),
            "confidence": dict(r.get("confidence") or {}),
        }
        for i, r in enumerate(order.get("rows", []))
    ]

    removals = sorted(
        [
            op.row_index
            for op in patch.row_operations
            if op.action == "remove" and 0 <= op.row_index < len(rows)
        ],
        reverse=True,
    )
    for r_idx in removals:
        removed = rows.pop(r_idx)
        changes.append(
            {
                "row_index": r_idx,
                "field": "_row",
                "label": f"Row {r_idx + 1}",
                "before": removed.get("cells"),
                "after": None,
            }
        )

    for op in patch.row_operations:
        if op.action == "remove":
            continue
        if op.action == "add" or op.row_index < 0 or op.row_index >= len(rows):
            new_cells: dict[str, Any] = {}
            new_conf: dict[str, str] = {}
            for c in op.cells:
                if c.column_key in col_map:
                    val = _coerce_cell_value(c.value_str, col_map[c.column_key].get("type", "text"))
                    if val is not None:
                        new_cells[c.column_key] = val
                        new_conf[c.column_key] = "high"
            if new_cells:
                rows.append(
                    {
                        "id": f"row_{len(rows) + 1}_{uuid.uuid4().hex[:4]}",
                        "cells": new_cells,
                        "confidence": new_conf,
                    }
                )
                changes.append(
                    {
                        "row_index": len(rows) - 1,
                        "field": "_row",
                        "label": f"Row {len(rows)} (Added)",
                        "before": None,
                        "after": new_cells,
                    }
                )
        else:
            target = rows[op.row_index]
            for c in op.cells:
                if c.column_key not in col_map:
                    continue
                col_def = col_map[c.column_key]
                new_val = _coerce_cell_value(c.value_str, col_def.get("type", "text"))
                old_val = target["cells"].get(c.column_key)
                if new_val != old_val:
                    if new_val is None:
                        target["cells"].pop(c.column_key, None)
                    else:
                        target["cells"][c.column_key] = new_val
                    target["confidence"][c.column_key] = "high"
                    changes.append(
                        {
                            "row_index": op.row_index,
                            "field": c.column_key,
                            "label": col_def.get("label", c.column_key),
                            "before": old_val,
                            "after": new_val,
                        }
                    )

    updated_fields["rows"] = rows
    return {
        "key_missing": False,
        "updated_fields": updated_fields,
        "changes": changes,
        "summary": patch.summary or f"Applied correction: {instruction}",
    }


def build_sample_order_for_workspace(
    clip_id: str, columns: list[dict[str, Any]]
) -> dict[str, Any]:
    """Deterministic key-less sample Hinglish order mapped to active columns."""
    now_ist = datetime.now(IST)
    tomorrow = (now_ist + timedelta(days=1)).strftime("%Y-%m-%d")

    def map_row(preferred: dict[str, Any]) -> tuple[dict[str, Any], dict[str, str]]:
        cells: dict[str, Any] = {}
        conf: dict[str, str] = {}
        for col in columns:
            k = col["key"]
            if k in preferred:
                if preferred[k] not in (None, ""):
                    cells[k] = preferred[k]
                    conf[k] = "high"
                else:
                    conf[k] = "low"
                continue
            lbl = col["label"].lower()
            if any(w in lbl for w in ("item", "product", "fabric", "box", "name", "sku")):
                cells[k] = preferred.get("_item", "Sample Trade Item")
                conf[k] = "high"
            elif any(w in lbl for w in ("qty", "quantity")):
                cells[k] = preferred.get("_qty", 40)
                conf[k] = "high"
            elif "unit" in lbl:
                cells[k] = preferred.get("_unit", "Sheets")
                conf[k] = "high"
            elif any(w in lbl for w in ("rate", "price")):
                cells[k] = preferred.get("_rate")
                if cells[k] is None:
                    cells.pop(k, None)
                else:
                    conf[k] = "medium"
            elif any(w in lbl for w in ("size", "dim", "width", "pack")):
                cells[k] = preferred.get("_size", "8x4")
                conf[k] = "high"
        return cells, conf

    if clip_id == "mehta_packaging":
        r1_cells, r1_conf = map_row(
            {
                "box_type": "5-Ply Corrugated Master Carton",
                "dimensions": "18x12x10 inch",
                "gsm_ply": "",
                "print_spec": "2-Color Logo",
                "item_name": "5-Ply Corrugated Master Carton",
                "thickness_mm": "",
                "size_ft": "18x12x10 in",
                "grade": "Standard",
                "quantity": 1500,
                "unit": "Boxes",
                "rate": 42,
                "_item": "5-Ply Corrugated Master Carton",
                "_qty": 1500,
                "_unit": "Boxes",
                "_size": "18x12x10 in",
                "_rate": 42,
            }
        )
        return {
            "input_mode": "call_upload",
            "intent": "Confirmed Order",
            "status": "Draft",
            "buyer_name": "Mehta Exports & Packaging",
            "buyer_phone": "+91 98204 77219",
            "detected_language": "Gujlish / Hinglish",
            "delivery_date": tomorrow,
            "payment_terms": "50% advance, balance on delivery",
            "transcript": (
                "Mehta Exports se bol raha hoon. Dedh hazar 5-ply corrugated boxes chahiye "
                "18 by 12 by 10 inch 2-color logo ke saath. Rate 42 chalega, GSM abhi confirm nahi hai."
            ),
            "notes": "Sample Hinglish Order (zero-key mode) — normalized 'dedh hazar' -> 1500.",
            "rows": [
                {
                    "id": f"row_sample_{uuid.uuid4().hex[:4]}",
                    "cells": r1_cells,
                    "confidence": r1_conf,
                }
            ],
        }

    # Default: Patel Hardware Hinglish Recap (with 50 -> 40 cleanup & missing thickness_mm)
    r1_cells, r1_conf = map_row(
        {
            "item_name": "Century Ply Sainik 710",
            "thickness_mm": "19mm",
            "size_ft": "8x4",
            "grade": "BWR",
            "quantity": 40,
            "unit": "Sheets",
            "rate": 115,
            "_item": "Century Ply Sainik 710",
            "_qty": 40,
            "_unit": "Sheets",
            "_size": "8x4",
            "_rate": 115,
        }
    )
    r2_cells, r2_conf = map_row(
        {
            "item_name": "Greenply BWP Marine",
            "thickness_mm": "",
            "size_ft": "7x4",
            "grade": "BWP Marine",
            "quantity": 15,
            "unit": "Sheets",
            "rate": None,
            "_item": "Greenply BWP Marine",
            "_qty": 15,
            "_unit": "Sheets",
            "_size": "7x4",
            "_rate": None,
        }
    )
    return {
        "input_mode": "recap",
        "intent": "Confirmed Order",
        "status": "Draft",
        "buyer_name": "Patel Hardware & Timber",
        "buyer_phone": "+91 98981 55210",
        "detected_language": "Hinglish",
        "delivery_date": tomorrow,
        "payment_terms": "15 days credit",
        "transcript": (
            "Patel Hardware ko kal delivery bhejni hai. 50 sheets—nahi 40 sheets "
            "Century Ply Sainik 710 19mm 8x4 BWR rate 115, aur 15 sheets Greenply BWP Marine 7x4 bhi likh lo."
        ),
        "notes": "Sample Hinglish Order (zero-key mode) — edit amber cell or test TTS & Work Slip.",
        "rows": [
            {"id": f"row_s1_{uuid.uuid4().hex[:4]}", "cells": r1_cells, "confidence": r1_conf},
            {"id": f"row_s2_{uuid.uuid4().hex[:4]}", "cells": r2_cells, "confidence": r2_conf},
        ],
    }

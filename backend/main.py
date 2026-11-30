"""FastAPI application for BolOrder: SQLite order engine + SPA hosting on port 3000."""

from __future__ import annotations

import csv
import io
import json
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, Response
from fastapi.staticfiles import StaticFiles

from .config import settings
from .database import (
    apply_starter_template,
    create_order,
    delete_order,
    get_order,
    get_workspace,
    init_db,
    list_orders,
    now_ist_iso,
    save_columns,
    update_order,
    update_workspace,
)
from .models import (
    ApplyTemplateRequest,
    ColumnsUpdateRequest,
    CreateOrderRequest,
    ExtractOrderRequest,
    PatchOrderRequest,
    SampleOrderRequest,
    TranscribeRequest,
    UpdateOrderRequest,
    WorkspaceUpdateRequest,
)
from .seed import seed_demo_orders_if_empty
from .services.gemini import (
    build_sample_order_for_workspace,
    extract_order_from_transcript,
    patch_order_with_instruction,
)
from .services.wispr import transcribe_audio
from .templates import STARTER_TEMPLATES


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    seed_demo_orders_if_empty()
    yield


app = FastAPI(
    title="BolOrder API",
    description="Voice-first B2B order capture & verification for Indian wholesalers",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/status")
async def api_status() -> dict[str, Any]:
    ws = get_workspace()
    orders = list_orders()
    return {
        "status": "ok",
        "app": "BolOrder",
        "template_id": ws["template_id"],
        "onboarding_completed": ws["onboarding_completed"],
        "order_count": len(orders),
        "integrations": settings.integration_status(),
    }


@app.get("/api/templates")
async def api_templates() -> dict[str, Any]:
    return {"templates": list(STARTER_TEMPLATES.values())}


@app.get("/api/workspace")
async def api_get_workspace() -> dict[str, Any]:
    return get_workspace()


@app.put("/api/workspace")
async def api_update_workspace(body: WorkspaceUpdateRequest) -> dict[str, Any]:
    updates: dict[str, Any] = {}
    if body.shop_name is not None:
        updates["shop_name"] = body.shop_name.strip() or "BolOrder Shop"
    if body.owner_name is not None:
        updates["owner_name"] = body.owner_name.strip()
    if body.template_id is not None:
        updates["template_id"] = body.template_id
    if body.onboarding_completed is not None:
        updates["onboarding_completed"] = 1 if body.onboarding_completed else 0
    if body.glossary is not None:
        cleaned = [t.strip() for t in body.glossary if t and t.strip()]
        updates["glossary_json"] = json.dumps(cleaned, ensure_ascii=False)
    return update_workspace(updates)


@app.post("/api/workspace/apply-template")
async def api_apply_template(body: ApplyTemplateRequest) -> dict[str, Any]:
    try:
        return apply_starter_template(
            template_id=body.template_id,
            shop_name=body.shop_name,
            owner_name=body.owner_name,
            complete_onboarding=body.complete_onboarding,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.put("/api/workspace/columns")
async def api_update_columns(body: ColumnsUpdateRequest) -> dict[str, Any]:
    ws = save_columns(body.columns)
    for order in list_orders():
        if order["status"] == "Draft":
            update_order(order["id"], {"rows": order["rows"]})
    return ws


@app.post("/api/voice/transcribe")
async def api_voice_transcribe(body: TranscribeRequest) -> dict[str, Any]:
    ws = get_workspace()
    return await transcribe_audio(
        audio_base64=body.audio_base64,
        dictionary_context=ws.get("glossary", []),
        language_hints=body.language_hints,
    )


@app.post("/api/orders/extract")
async def api_extract_order(body: ExtractOrderRequest) -> dict[str, Any]:
    if not body.transcript.strip():
        raise HTTPException(status_code=400, detail="Transcript cannot be empty.")

    ws = get_workspace()
    columns = ws["columns"]
    if not columns:
        raise HTTPException(
            status_code=400,
            detail="No table columns configured. Add at least one column first.",
        )

    res = await extract_order_from_transcript(
        transcript=body.transcript.strip(),
        columns=columns,
        glossary=ws.get("glossary", []),
        input_mode=body.input_mode,
    )
    if res.get("key_missing") or res.get("error"):
        return res

    extracted = res["extracted"]
    if not body.save_draft:
        return {"key_missing": False, "extracted": extracted}

    order = create_order(
        {
            "input_mode": body.input_mode,
            "intent": extracted["intent"],
            "status": "Draft",
            "buyer_name": extracted["buyer_name"],
            "buyer_phone": extracted["buyer_phone"],
            "detected_language": extracted["detected_language"],
            "delivery_date": extracted["delivery_date"],
            "payment_terms": extracted["payment_terms"],
            "transcript": body.transcript.strip(),
            "notes": extracted["notes"],
            "rows": extracted["rows"],
            "edit_trail": [
                {
                    "timestamp": now_ist_iso(),
                    "source": "ai_extract",
                    "summary": (
                        f"Extracted {len(extracted['rows'])} row(s) from "
                        f"{body.input_mode.replace('_', ' ')} into BolOrder table."
                    ),
                    "changes": [],
                }
            ],
        }
    )
    return {"key_missing": False, "order": order}


@app.post("/api/orders/sample")
async def api_create_sample_order(body: SampleOrderRequest) -> dict[str, Any]:
    """Create a deterministic sample Hinglish order without requiring API keys."""
    ws = get_workspace()
    sample = build_sample_order_for_workspace(body.clip_id, ws["columns"])
    sample["edit_trail"] = [
        {
            "timestamp": now_ist_iso(),
            "source": "sample_demo",
            "summary": "Loaded Sample Hinglish Order (no API key required) mapped to active shop columns.",
            "changes": [],
        }
    ]
    order = create_order(sample)
    return {"order": order}


@app.post("/api/orders/patch")
async def api_patch_order(body: PatchOrderRequest) -> dict[str, Any]:
    existing = get_order(body.order_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Order not found")
    if not body.instruction.strip():
        raise HTTPException(status_code=400, detail="Correction instruction cannot be empty")

    ws = get_workspace()
    res = await patch_order_with_instruction(
        order=existing,
        instruction=body.instruction.strip(),
        columns=ws["columns"],
        glossary=ws.get("glossary", []),
    )
    if res.get("key_missing") or res.get("error"):
        return res

    trail = list(existing.get("edit_trail") or [])
    trail.append(
        {
            "timestamp": now_ist_iso(),
            "source": body.source,
            "summary": res["summary"],
            "changes": res["changes"],
        }
    )

    updates = dict(res["updated_fields"])
    updates["edit_trail"] = trail
    updated = update_order(body.order_id, updates)
    return {"key_missing": False, "order": updated, "changes": res["changes"]}


@app.get("/api/orders")
async def api_list_orders() -> dict[str, Any]:
    return {"orders": list_orders()}


@app.post("/api/orders")
async def api_create_order(body: CreateOrderRequest) -> dict[str, Any]:
    order = create_order(
        {
            "input_mode": body.input_mode,
            "intent": body.intent,
            "status": "Draft",
            "buyer_name": body.buyer_name,
            "buyer_phone": body.buyer_phone,
            "detected_language": body.detected_language,
            "delivery_date": body.delivery_date,
            "payment_terms": body.payment_terms,
            "transcript": body.transcript,
            "notes": body.notes,
            "rows": [r.model_dump() for r in body.rows],
            "edit_trail": [
                {
                    "timestamp": now_ist_iso(),
                    "source": "manual",
                    "summary": "Created order manually at shop counter.",
                    "changes": [],
                }
            ],
        }
    )
    return {"order": order}


@app.get("/api/orders/export/csv")
async def api_export_csv(order_id: str | None = Query(default=None)) -> Response:
    ws = get_workspace()
    cols = ws["columns"]
    orders = [get_order(order_id)] if order_id else list_orders()
    orders = [o for o in orders if o is not None]

    buf = io.StringIO()
    writer = csv.writer(buf)
    header = [
        "Order ID",
        "Status",
        "Intent",
        "Buyer",
        "Phone",
        "Language",
        "Delivery Date",
        "Payment Terms",
        "Input Mode",
        *[c["label"] for c in cols],
        "Notes",
        "Created At",
    ]
    writer.writerow(header)
    for o in orders:
        rows = o.get("rows") or [{}]
        for r in rows:
            cells = r.get("cells") or {}
            writer.writerow(
                [
                    o["id"],
                    o["status"],
                    o["intent"],
                    o["buyer_name"],
                    o["buyer_phone"],
                    o.get("detected_language", ""),
                    o["delivery_date"],
                    o.get("payment_terms", ""),
                    o["input_mode"],
                    *[cells.get(c["key"], "") for c in cols],
                    o["notes"],
                    o["created_at"],
                ]
            )

    filename = f"bolorder_{order_id or 'orders'}.csv"
    return Response(
        content="\ufeff" + buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/orders/{order_id}")
async def api_get_order(order_id: str) -> dict[str, Any]:
    order = get_order(order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    return {"order": order}


@app.put("/api/orders/{order_id}")
async def api_update_order(order_id: str, body: UpdateOrderRequest) -> dict[str, Any]:
    existing = get_order(order_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Order not found")

    ws = get_workspace()
    col_labels = {c["key"]: c["label"] for c in ws["columns"]}
    updates: dict[str, Any] = {}
    changes: list[dict[str, Any]] = []

    for field in (
        "buyer_name",
        "buyer_phone",
        "detected_language",
        "delivery_date",
        "payment_terms",
        "intent",
        "notes",
        "transcript",
    ):
        val = getattr(body, field)
        if val is not None and val != existing.get(field):
            changes.append(
                {
                    "row_index": None,
                    "field": field,
                    "label": field.replace("_", " ").title(),
                    "before": existing.get(field),
                    "after": val,
                }
            )
            updates[field] = val

    if body.rows is not None:
        new_rows = [r.model_dump() for r in body.rows]
        old_rows = existing.get("rows", [])
        max_len = max(len(old_rows), len(new_rows))
        for idx in range(max_len):
            old_cells = old_rows[idx]["cells"] if idx < len(old_rows) else {}
            new_cells = new_rows[idx]["cells"] if idx < len(new_rows) else {}
            for k in set(old_cells.keys()) | set(new_cells.keys()):
                if old_cells.get(k) != new_cells.get(k):
                    changes.append(
                        {
                            "row_index": idx,
                            "field": k,
                            "label": col_labels.get(k, k),
                            "before": old_cells.get(k),
                            "after": new_cells.get(k),
                        }
                    )
        updates["rows"] = new_rows

    if changes:
        trail = list(existing.get("edit_trail") or [])
        trail.append(
            {
                "timestamp": now_ist_iso(),
                "source": "manual",
                "summary": body.edit_summary or f"Updated {len(changes)} field(s) inline.",
                "changes": changes,
            }
        )
        updates["edit_trail"] = trail

    updated = update_order(order_id, updates)
    return {"order": updated}


@app.delete("/api/orders/{order_id}")
async def api_delete_order(order_id: str) -> dict[str, Any]:
    if not delete_order(order_id):
        raise HTTPException(status_code=404, detail="Order not found")
    return {"deleted": True, "id": order_id}


@app.post("/api/orders/{order_id}/approve")
async def api_approve_order(order_id: str) -> dict[str, Any]:
    existing = get_order(order_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Order not found")

    trail = list(existing.get("edit_trail") or [])
    trail.append(
        {
            "timestamp": now_ist_iso(),
            "source": "manual",
            "summary": "Approved and saved as Verified in BolOrder table.",
            "changes": [],
        }
    )
    verified = update_order(
        order_id,
        {
            "status": "Verified",
            "edit_trail": trail,
        },
    )
    if not verified:
        raise HTTPException(status_code=404, detail="Order not found")
    return {"order": verified}


# --- Static React SPA Hosting ---
_static_dir = settings.static_dir
_assets_dir = _static_dir / "assets"
if _assets_dir.exists():
    app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="assets")


@app.get("/{full_path:path}")
async def serve_spa(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found")

    index_file = _static_dir / "index.html"
    if not index_file.exists():
        return HTMLResponse(
            content=(
                "<html><body style='font-family:-apple-system,sans-serif;padding:40px'>"
                "<h2>BolOrder Frontend Not Built Yet</h2>"
                "<p>Run <code>npm run build</code> inside <code>/frontend</code>.</p>"
                "</body></html>"
            ),
            status_code=200,
        )

    if full_path:
        candidate = (_static_dir / full_path).resolve()
        if candidate.is_file() and str(candidate).startswith(str(_static_dir.resolve())):
            return FileResponse(str(candidate))

    return FileResponse(str(index_file))

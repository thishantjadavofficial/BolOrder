"""SQLite persistence layer for BolOrder.

Stores workspace configuration, customizable column definitions, shop glossary,
flexible JSON-celled order rows, and field-level edit trails.
"""

from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone, timedelta
from typing import Any, Iterator

from .config import settings
from .models import ColumnDefinition
from .templates import STARTER_TEMPLATES

IST = timezone(timedelta(hours=5, minutes=30))


def now_ist_iso() -> str:
    return datetime.now(IST).isoformat(timespec="seconds")


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(str(settings.db_path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS workspace_settings (
                id TEXT PRIMARY KEY,
                shop_name TEXT NOT NULL DEFAULT 'Shree Ganesh Ply & Hardware',
                owner_name TEXT NOT NULL DEFAULT '',
                template_id TEXT NOT NULL DEFAULT 'hardware_plywood',
                onboarding_completed INTEGER NOT NULL DEFAULT 0,
                glossary_json TEXT NOT NULL DEFAULT '[]',
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS columns (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL,
                col_key TEXT NOT NULL,
                label TEXT NOT NULL,
                col_type TEXT NOT NULL DEFAULT 'text',
                mandatory INTEGER NOT NULL DEFAULT 0,
                options_json TEXT NOT NULL DEFAULT '[]',
                sort_order INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS orders (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL,
                input_mode TEXT NOT NULL DEFAULT 'recap',
                intent TEXT NOT NULL DEFAULT 'Confirmed Order',
                status TEXT NOT NULL DEFAULT 'Draft',
                buyer_name TEXT NOT NULL DEFAULT '',
                buyer_phone TEXT NOT NULL DEFAULT '',
                detected_language TEXT NOT NULL DEFAULT '',
                delivery_date TEXT NOT NULL DEFAULT '',
                payment_terms TEXT NOT NULL DEFAULT '',
                transcript TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                rows_json TEXT NOT NULL DEFAULT '[]',
                edit_trail_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            """
        )


def ensure_default_workspace() -> None:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT id FROM workspace_settings WHERE id = 'default'"
        ).fetchone()
        if row is not None:
            return

        tpl = STARTER_TEMPLATES["hardware_plywood"]
        now = now_ist_iso()
        conn.execute(
            """
            INSERT INTO workspace_settings (
                id, shop_name, owner_name, template_id,
                onboarding_completed, glossary_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "default",
                "Shree Ganesh Ply & Hardware",
                "Rajeshbhai",
                "hardware_plywood",
                0,
                json.dumps(tpl["glossary"], ensure_ascii=False),
                now,
            ),
        )
        _replace_columns(conn, tpl["columns"])


def _replace_columns(conn: sqlite3.Connection, cols: list[dict[str, Any]]) -> None:
    conn.execute("DELETE FROM columns WHERE workspace_id = 'default'")
    for idx, col in enumerate(cols):
        col_id = col.get("id") or f"col_{uuid.uuid4().hex[:8]}"
        conn.execute(
            """
            INSERT INTO columns (id, workspace_id, col_key, label, col_type, mandatory, options_json, sort_order)
            VALUES (?, 'default', ?, ?, ?, ?, ?, ?)
            """,
            (
                col_id,
                col["key"],
                col["label"],
                col.get("type", "text"),
                1 if col.get("mandatory") else 0,
                json.dumps(col.get("options", []), ensure_ascii=False),
                idx,
            ),
        )


def get_workspace() -> dict[str, Any]:
    ensure_default_workspace()
    with get_conn() as conn:
        ws = conn.execute(
            "SELECT * FROM workspace_settings WHERE id = 'default'"
        ).fetchone()
        cols = conn.execute(
            "SELECT * FROM columns WHERE workspace_id = 'default' ORDER BY sort_order ASC"
        ).fetchall()

        columns = [
            {
                "id": c["id"],
                "key": c["col_key"],
                "label": c["label"],
                "type": c["col_type"],
                "mandatory": bool(c["mandatory"]),
                "options": json.loads(c["options_json"] or "[]"),
                "sort_order": c["sort_order"],
            }
            for c in cols
        ]

        return {
            "id": ws["id"],
            "shop_name": ws["shop_name"],
            "owner_name": ws["owner_name"],
            "template_id": ws["template_id"],
            "onboarding_completed": bool(ws["onboarding_completed"]),
            "glossary": json.loads(ws["glossary_json"] or "[]"),
            "columns": columns,
            "updated_at": ws["updated_at"],
        }


def update_workspace(updates: dict[str, Any]) -> dict[str, Any]:
    ensure_default_workspace()
    allowed = {
        "shop_name",
        "owner_name",
        "template_id",
        "onboarding_completed",
        "glossary_json",
    }
    fields: list[str] = []
    values: list[Any] = []
    for key, val in updates.items():
        if key in allowed:
            fields.append(f"{key} = ?")
            values.append(val)
    if fields:
        fields.append("updated_at = ?")
        values.append(now_ist_iso())
        values.append("default")
        with get_conn() as conn:
            conn.execute(
                f"UPDATE workspace_settings SET {', '.join(fields)} WHERE id = ?",
                values,
            )
    return get_workspace()


def save_columns(columns: list[ColumnDefinition]) -> dict[str, Any]:
    ensure_default_workspace()
    serialized = [
        {
            "id": c.id,
            "key": c.key,
            "label": c.label,
            "type": c.type,
            "mandatory": c.mandatory,
            "options": c.options,
        }
        for c in columns
    ]
    with get_conn() as conn:
        _replace_columns(conn, serialized)
        conn.execute(
            "UPDATE workspace_settings SET updated_at = ? WHERE id = 'default'",
            (now_ist_iso(),),
        )
    return get_workspace()


def apply_starter_template(
    template_id: str,
    shop_name: str | None = None,
    owner_name: str | None = None,
    complete_onboarding: bool = True,
) -> dict[str, Any]:
    tpl = STARTER_TEMPLATES.get(template_id)
    if not tpl:
        raise ValueError(f"Unknown template_id: {template_id}")

    ensure_default_workspace()
    with get_conn() as conn:
        _replace_columns(conn, tpl["columns"])
        updates: dict[str, Any] = {
            "template_id": template_id,
            "glossary_json": json.dumps(tpl["glossary"], ensure_ascii=False),
        }
        if shop_name is not None and shop_name.strip():
            updates["shop_name"] = shop_name.strip()
        if owner_name is not None:
            updates["owner_name"] = owner_name.strip()
        if complete_onboarding:
            updates["onboarding_completed"] = 1

    return update_workspace(updates)


def _normalize_confidence_dict(raw_conf: dict[str, Any] | None) -> dict[str, str]:
    normalized: dict[str, str] = {}
    for k, v in (raw_conf or {}).items():
        if v in {"high", "medium", "low"}:
            normalized[k] = v
        elif isinstance(v, (int, float)):
            if v >= 0.85:
                normalized[k] = "high"
            elif v >= 0.65:
                normalized[k] = "medium"
            else:
                normalized[k] = "low"
        else:
            normalized[k] = "medium"
    return normalized


def compute_missing_mandatory(
    rows: list[dict[str, Any]], columns: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    mandatory_keys = [c["key"] for c in columns if c.get("mandatory")]
    updated_rows: list[dict[str, Any]] = []
    for idx, row in enumerate(rows):
        cells = dict(row.get("cells") or {})
        missing: list[str] = []
        for mk in mandatory_keys:
            val = cells.get(mk)
            if val is None or (isinstance(val, str) and not val.strip()):
                missing.append(mk)
        updated_rows.append(
            {
                "id": row.get("id") or f"row_{idx + 1}_{uuid.uuid4().hex[:4]}",
                "cells": cells,
                "confidence": _normalize_confidence_dict(row.get("confidence")),
                "missing_mandatory_fields": missing,
            }
        )
    return updated_rows


def _row_to_order(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "input_mode": row["input_mode"],
        "intent": row["intent"],
        "status": row["status"],
        "buyer_name": row["buyer_name"],
        "buyer_phone": row["buyer_phone"],
        "detected_language": row["detected_language"],
        "delivery_date": row["delivery_date"],
        "payment_terms": row["payment_terms"],
        "transcript": row["transcript"],
        "notes": row["notes"],
        "rows": json.loads(row["rows_json"] or "[]"),
        "edit_trail": json.loads(row["edit_trail_json"] or "[]"),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def list_orders() -> list[dict[str, Any]]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM orders WHERE workspace_id = 'default' ORDER BY created_at DESC"
        ).fetchall()
    return [_row_to_order(r) for r in rows]


def get_order(order_id: str) -> dict[str, Any] | None:
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM orders WHERE id = ?", (order_id,)
        ).fetchone()
    return _row_to_order(row) if row else None


def next_order_id(conn: sqlite3.Connection) -> str:
    count_row = conn.execute("SELECT COUNT(*) AS cnt FROM orders").fetchone()
    base_num = 1041 + (count_row["cnt"] if count_row else 0)
    candidate = f"ORD-{base_num}"
    while conn.execute("SELECT 1 FROM orders WHERE id = ?", (candidate,)).fetchone():
        base_num += 1
        candidate = f"ORD-{base_num}"
    return candidate


def create_order(
    payload: dict[str, Any], recompute_missing: bool = True
) -> dict[str, Any]:
    ws = get_workspace()
    cols = ws["columns"]
    raw_rows = payload.get("rows", [])
    normalized_rows = (
        compute_missing_mandatory(raw_rows, cols)
        if recompute_missing
        else raw_rows
    )
    now = payload.get("created_at") or now_ist_iso()

    with get_conn() as conn:
        order_id = payload.get("id") or next_order_id(conn)
        conn.execute(
            """
            INSERT INTO orders (
                id, workspace_id, input_mode, intent, status,
                buyer_name, buyer_phone, detected_language, delivery_date, payment_terms,
                transcript, notes, rows_json, edit_trail_json, created_at, updated_at
            ) VALUES (?, 'default', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                order_id,
                payload.get("input_mode", "recap"),
                payload.get("intent", "Confirmed Order"),
                payload.get("status", "Draft"),
                payload.get("buyer_name", ""),
                payload.get("buyer_phone", ""),
                payload.get("detected_language", ""),
                payload.get("delivery_date", ""),
                payload.get("payment_terms", ""),
                payload.get("transcript", ""),
                payload.get("notes", ""),
                json.dumps(normalized_rows, ensure_ascii=False),
                json.dumps(payload.get("edit_trail", []), ensure_ascii=False),
                now,
                payload.get("updated_at") or now,
            ),
        )
    return get_order(order_id)  # type: ignore[return-value]


def update_order(order_id: str, updates: dict[str, Any]) -> dict[str, Any] | None:
    existing = get_order(order_id)
    if not existing:
        return None
    ws = get_workspace()
    cols = ws["columns"]

    if "rows" in updates and updates["rows"] is not None:
        updates["rows_json"] = json.dumps(
            compute_missing_mandatory(updates.pop("rows"), cols),
            ensure_ascii=False,
        )
    if "edit_trail" in updates and updates["edit_trail"] is not None:
        updates["edit_trail_json"] = json.dumps(
            updates.pop("edit_trail"), ensure_ascii=False
        )

    allowed = {
        "input_mode",
        "intent",
        "status",
        "buyer_name",
        "buyer_phone",
        "detected_language",
        "delivery_date",
        "payment_terms",
        "transcript",
        "notes",
        "rows_json",
        "edit_trail_json",
    }
    fields: list[str] = []
    values: list[Any] = []
    for k, v in updates.items():
        if k in allowed:
            fields.append(f"{k} = ?")
            values.append(v)

    if fields:
        fields.append("updated_at = ?")
        values.append(now_ist_iso())
        values.append(order_id)
        with get_conn() as conn:
            conn.execute(
                f"UPDATE orders SET {', '.join(fields)} WHERE id = ?", values
            )
    return get_order(order_id)


def delete_order(order_id: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM orders WHERE id = ?", (order_id,))
        return cur.rowcount > 0

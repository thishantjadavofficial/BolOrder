"""Initial demo data seeder for zero-key first launch."""

from __future__ import annotations

from datetime import datetime, timedelta
from .database import get_conn, ensure_default_workspace, create_order, IST


def seed_demo_orders_if_empty() -> None:
    ensure_default_workspace()
    with get_conn() as conn:
        row = conn.execute("SELECT COUNT(*) AS cnt FROM orders").fetchone()
        if row and row["cnt"] > 0:
            return

    now = datetime.now(IST)
    tomorrow = (now + timedelta(days=1)).strftime("%Y-%m-%d")
    day_after = (now + timedelta(days=2)).strftime("%Y-%m-%d")

    # 1. Patel Traders (Hardware/Plywood) — Hinglish order with 50 -> 40 cleanup and missing thickness_mm
    create_order(
        {
            "id": "ORD-1041",
            "input_mode": "recap",
            "intent": "Confirmed Order",
            "status": "Draft",
            "buyer_name": "Patel Traders",
            "buyer_phone": "+91 98250 44120",
            "detected_language": "Hinglish",
            "delivery_date": tomorrow,
            "payment_terms": "30 days credit",
            "transcript": (
                "Patel Traders ka kal subah ka order likh lo. "
                "50 sheets—nahi 40 sheets Century Ply Sainik 710 8x4 BWR 19mm bhejna hai, "
                "rate 112 per sq ft, 30 days credit. Aur 25 sheets Greenply Commercial 8x4 bhi daal do, "
                "uski thickness baad mein confirm karni hai."
            ),
            "notes": "Deliver before 11:00 AM at Narol Godown Gate 2.",
            "rows": [
                {
                    "id": "row_1041_1",
                    "cells": {
                        "item_name": "Century Ply Sainik 710",
                        "thickness_mm": "19mm",
                        "size_ft": "8x4",
                        "grade": "BWR",
                        "quantity": 40,
                        "unit": "Sheets",
                        "rate": 112,
                    },
                    "confidence": {
                        "item_name": "high",
                        "thickness_mm": "high",
                        "size_ft": "high",
                        "grade": "high",
                        "quantity": "high",
                        "unit": "high",
                        "rate": "high",
                    },
                },
                {
                    "id": "row_1041_2",
                    "cells": {
                        "item_name": "Greenply Commercial",
                        "thickness_mm": "",
                        "size_ft": "8x4",
                        "grade": "Commercial",
                        "quantity": 25,
                        "unit": "Sheets",
                        "rate": None,
                    },
                    "confidence": {
                        "item_name": "high",
                        "thickness_mm": "low",
                        "size_ft": "high",
                        "grade": "medium",
                        "quantity": "high",
                        "unit": "high",
                    },
                },
            ],
            "edit_trail": [
                {
                    "timestamp": (now - timedelta(minutes=18)).isoformat(timespec="seconds"),
                    "source": "ai_extract",
                    "summary": "Extracted 2 line items from 60s voice recap; cleaned self-correction 50 -> 40 sheets; flagged missing Thickness (mm) on row 2.",
                    "changes": [],
                }
            ],
            "created_at": (now - timedelta(minutes=18)).isoformat(timespec="seconds"),
            "updated_at": (now - timedelta(minutes=18)).isoformat(timespec="seconds"),
        }
    )

    # 2. Shree Laxmi Fabrics (Textile) — Verified multi-item order with complete edit trail & Work Slip
    create_order(
        {
            "id": "ORD-1042",
            "input_mode": "call_upload",
            "intent": "Confirmed Order",
            "status": "Verified",
            "buyer_name": "Shree Laxmi Fabrics",
            "buyer_phone": "+91 98791 31088",
            "detected_language": "Hinglish / Gujlish",
            "delivery_date": day_after,
            "payment_terms": "15 days PDC",
            "transcript": (
                "Haan Rajeshbhai, Shree Laxmi Fabrics se bol raha hoon. "
                "Dedh sau meter 60s Cambric Cotton Ivory shade 58 inch panna aur "
                "sava sau meter 40s Poplin Navy Blue 44 inch panna parso transport se bhej dena, "
                "15 days PDC rahega."
            ),
            "notes": "Dispatch via VRL Transport, share LR copy on WhatsApp.",
            "rows": [
                {
                    "id": "row_1042_1",
                    "cells": {
                        "item_name": "60s Cambric Cotton (Ivory)",
                        "thickness_mm": "120 GSM",
                        "size_ft": "58 in Panna",
                        "grade": "Standard",
                        "quantity": 150,
                        "unit": "Bundles",
                        "rate": 145,
                    },
                    "confidence": {
                        "item_name": "high",
                        "thickness_mm": "high",
                        "size_ft": "high",
                        "grade": "medium",
                        "quantity": "high",
                        "unit": "high",
                        "rate": "high",
                    },
                    "missing_mandatory_fields": [],
                },
                {
                    "id": "row_1042_2",
                    "cells": {
                        "item_name": "40s Poplin Cotton (Navy Blue)",
                        "thickness_mm": "110 GSM",
                        "size_ft": "44 in Panna",
                        "grade": "Standard",
                        "quantity": 125,
                        "unit": "Bundles",
                        "rate": 118,
                    },
                    "confidence": {
                        "item_name": "high",
                        "thickness_mm": "high",
                        "size_ft": "high",
                        "grade": "medium",
                        "quantity": "high",
                        "unit": "high",
                        "rate": "high",
                    },
                    "missing_mandatory_fields": [],
                },
            ],
            "edit_trail": [
                {
                    "timestamp": (now - timedelta(hours=2, minutes=10)).isoformat(timespec="seconds"),
                    "source": "ai_extract",
                    "summary": "Extracted 2 textile items from uploaded call; normalized 'dedh sau' -> 150 and 'sava sau' -> 125.",
                    "changes": [],
                },
                {
                    "timestamp": (now - timedelta(hours=1, minutes=55)).isoformat(timespec="seconds"),
                    "source": "voice_patch",
                    "summary": "Speak Fix: confirmed Navy Blue Poplin rate at ₹118 and marked Verified.",
                    "changes": [
                        {
                            "row_index": 1,
                            "field": "rate",
                            "label": "Rate (₹)",
                            "before": 115,
                            "after": 118,
                        }
                    ],
                },
            ],
            "created_at": (now - timedelta(hours=2, minutes=10)).isoformat(timespec="seconds"),
            "updated_at": (now - timedelta(hours=1, minutes=55)).isoformat(timespec="seconds"),
        },
        recompute_missing=False,
    )

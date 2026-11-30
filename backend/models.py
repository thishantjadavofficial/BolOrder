"""Pydantic v2 models for BolOrder API requests and responses."""

from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


ColumnType = Literal["text", "number", "date", "select"]
InputMode = Literal["recap", "call_upload", "paste", "manual"]
OrderIntent = Literal["Confirmed Order", "Quote / Inquiry", "Unclear"]
OrderStatus = Literal["Draft", "Verified"]
ConfidenceLevel = Literal["high", "medium", "low"]


class ColumnDefinition(BaseModel):
    id: str | None = None
    key: str
    label: str
    type: ColumnType = "text"
    mandatory: bool = False
    options: list[str] = Field(default_factory=list)
    sort_order: int = 0


class OrderRow(BaseModel):
    id: str
    cells: dict[str, Any] = Field(default_factory=dict)
    confidence: dict[str, ConfidenceLevel] = Field(default_factory=dict)
    missing_mandatory_fields: list[str] = Field(default_factory=list)


class EditTrailEntry(BaseModel):
    timestamp: str
    source: str
    summary: str
    changes: list[dict[str, Any]] = Field(default_factory=list)


class OrderRecord(BaseModel):
    id: str
    input_mode: InputMode
    intent: OrderIntent
    status: OrderStatus
    buyer_name: str = ""
    buyer_phone: str = ""
    detected_language: str = ""
    delivery_date: str = ""
    payment_terms: str = ""
    transcript: str = ""
    notes: str = ""
    rows: list[OrderRow] = Field(default_factory=list)
    edit_trail: list[EditTrailEntry] = Field(default_factory=list)
    created_at: str
    updated_at: str


class WorkspaceUpdateRequest(BaseModel):
    shop_name: str | None = None
    owner_name: str | None = None
    template_id: str | None = None
    onboarding_completed: bool | None = None
    glossary: list[str] | None = None


class ColumnsUpdateRequest(BaseModel):
    columns: list[ColumnDefinition]


class ApplyTemplateRequest(BaseModel):
    template_id: str
    shop_name: str | None = None
    owner_name: str | None = None
    complete_onboarding: bool = True


class TranscribeRequest(BaseModel):
    audio_base64: str
    input_mode: InputMode = "recap"
    language_hints: list[str] = Field(default_factory=lambda: ["en", "hi", "gu"])


class ExtractOrderRequest(BaseModel):
    transcript: str
    input_mode: InputMode = "recap"
    save_draft: bool = True


class PatchOrderRequest(BaseModel):
    order_id: str
    instruction: str
    source: Literal["voice_patch", "text_patch"] = "voice_patch"


class CreateOrderRequest(BaseModel):
    buyer_name: str = ""
    buyer_phone: str = ""
    detected_language: str = ""
    delivery_date: str = ""
    payment_terms: str = ""
    intent: OrderIntent = "Confirmed Order"
    input_mode: InputMode = "manual"
    transcript: str = ""
    notes: str = ""
    rows: list[OrderRow] = Field(default_factory=list)


class UpdateOrderRequest(BaseModel):
    buyer_name: str | None = None
    buyer_phone: str | None = None
    detected_language: str | None = None
    delivery_date: str | None = None
    payment_terms: str | None = None
    intent: OrderIntent | None = None
    notes: str | None = None
    transcript: str | None = None
    rows: list[OrderRow] | None = None
    edit_summary: str | None = None


class SampleOrderRequest(BaseModel):
    clip_id: str = "patel_plywood"

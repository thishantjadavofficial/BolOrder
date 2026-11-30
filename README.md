# BolOrder — Voice-First B2B,B2C Order Counter

BolOrder is a voice-first B2B,B2C order capture, verification, and Staff Work Slip web application for Indian wholesalers, distributors, and local workshops. Orders live natively in BolOrder's customizable SQLite order table—zero external CRM dependencies and zero login walls.

## Quick Start

### Option 1: One-Command Docker Boot
1. *(Optional)* Copy `.env.example` to `.env` and add `WISPR_API_KEY` and `GEMINI_API_KEY`. BolOrder boots cleanly even **without** `.env` or any API keys.
2. Build and start on port `3000`:
   ```bash
   docker compose up --build
   ```
3. Open [http://localhost:3000](http://localhost:3000).

### Testing Without API Keys (Zero-Key Demo Flow)
BolOrder boots and renders the full interactive UI with **zero API keys** configured:
- On first boot, two realistic Indian B2B orders are pre-seeded in SQLite (**Patel Traders** with a flagged missing thickness spec in amber, and **Shree Laxmi Fabrics** as a verified textile order).
- Clicking **60s Voice Recap**, **Upload Call**, **Paste Text**, **Sample Hinglish Clips**, or **Speak Fix** without `.env` keys returns a clean `"key not set"` inline banner with a **"Try Sample Hinglish Order (No API Key Needed)"** button.
- Reviewers can load sample Hinglish orders, fix amber missing specs inline, test **Read Aloud (TTS)**, click **Approve & Save**, open the printable **Staff Work Slip** (rates hidden), customize columns & glossary, and export **CSV**.

### Option 2: Local Build & Run
1. **Build Frontend:**
   ```bash
   cd frontend
   npm install
   npm run build
   ```
2. **Start FastAPI Server on Port 3000:**
   ```bash
   cd ..
   pip install -r backend/requirements.txt
   uvicorn backend.main:app --host 0.0.0.0 --port 3000
   ```
3. Open [http://localhost:3000](http://localhost:3000).

---

## Key Capabilities

- **Customizable Order Table & Glossary (SQLite):** Pick from 5 starter templates (*Hardware / Plywood*, *Textile*, *Printing / Packaging*, *FMCG / Kirana*, or *Blank Custom Table*), add/rename/reorder/delete columns (`text | number | date | select`, `mandatory`), and maintain a Shop Glossary (`Century Ply`, `panna`, `taka`, `sheets`, `sava`, `dedh`). Row cells are stored as flexible JSON so schema edits never break historical orders.
- **Dual Voice Inputs + Browser Audio Normalization (No FFmpeg):**
  - **60-Second Voice Recap** with live audio waveform, countdown timer, and hard 60s auto-stop.
  - **Call Recording Upload** (MP3, M4A, WAV, OGG, WebM, OPUS up to 5 min / 15 MB) with original playback.
  - Both normalize client-side via Web Audio API (`OfflineAudioContext`) into **16kHz, 16-bit, mono PCM WAV**.
- **Wispr Flow + Schema-Driven Gemini Extraction:**
  - `POST /api/voice/transcribe` sends normalized WAV + active shop glossary (`dictionary_context`) to Wispr Flow to strip fillers and resolve mid-sentence corrections.
  - `POST /api/orders/extract` uses `google-genai` (`gemini-3.5-flash-lite` default) to normalize Indian numbers (*sava*, *dedh*, *dhai*, *hazar*), detect language, extract `buyer_name`, `delivery_date`, `payment_terms`, `intent`, per-cell `confidence` (`high | medium | low`), and `missing_mandatory_fields` without inventing missing specs.
- **Read Aloud (TTS), Speak Fix & Staff Work Slip:**
  - Synchronized Web Speech API readback bar, one-tap **Speak Fix** voice diff patcher with full `edit_trail`, **Approve & Save**, **Saved Orders & CSV Export**, and printable **Staff Work Slip** hiding rates and margins.

---

## Environment Variables

All keys are optional for zero-key UI boot and sample-order walkthroughs. See [`.env.example`](.env.example).

| Variable | Purpose | Default |
|---|---|---|
| `WISPR_API_KEY` | Wispr Flow API bearer token | *(empty)* |
| `WISPR_API_URL` | Wispr Flow transcription endpoint | `https://platform-api.wisprflow.ai/api/v1/dash/api` |
| `GEMINI_API_KEY` | Google Gemini API key | *(empty)* |
| `GEMINI_MODEL` | Gemini model name | `gemini-3.5-flash-lite` |
| `PORT` | HTTP server port | `3000` |
| `BOLORDER_DB_PATH` | SQLite database path | `./data/bolorder.db` |

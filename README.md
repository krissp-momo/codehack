# MCP Agentic Gateway — Prototype

**Tic Tech Toe '26 · PS-6 · Team: Coders**

An AI-powered Agentic MCP Gateway prototype that orchestrates multiple APIs to automate business workflows.

🔗 **Live Demo:** [https://codehack-flame.vercel.app](https://codehack-flame.vercel.app)

## Features
- 🤖 **Agentic Chat (`/`)** — natural language workflow planning & real-time SSE streaming
- ✉️ **Email Extractor (`/dashboard`)** — paste email body → AI/heuristic extraction mapped to Google Sheet headers → human-in-the-loop verification & sync
- 🎙️ **Transcript Extractor** — paste Otter.ai transcript → extract client data → verify & sync
- 🎤 **Voice Input** — Hindi & English (Web Speech API)
- 📅 **Calendar & Notes** — schedule online/offline meetings with reminders and notes
- 📊 **Cost Dashboard** — live token usage, cost tracking, and Outbox Buffer retries
- 🛡️ **Outbox Buffer** — resilient buffering + fallback connector switching

## Stack
- **Full-Stack Web & API Routes**: Next.js 16 (App Router, TypeScript, Tailwind CSS)
- **Optional Standalone Python Backend**: FastAPI (`backend/`)

## Run Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) (or `/dashboard` for the standalone tools & cost dashboard).

*(Optional: to use the standalone Python FastAPI server instead of Next.js API routes, run `uvicorn main:app --reload --port 8000` inside `backend/` and set `NEXT_PUBLIC_API_URL=http://localhost:8000`.)*

## Environment Variables (Optional)
- `OPENAI_API_KEY` — enables live `gpt-4o-mini` planning & extraction (falls back to deterministic extraction when unset)
- `GOOGLE_SHEETS_WEBHOOK_URL` — forwards verified records to a live Google Sheets Apps Script / webhook endpoint

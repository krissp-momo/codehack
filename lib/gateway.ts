export const SHEET_HEADERS = [
  "Client Name",
  "Mobile Number",
  "Email",
  "Date",
  "Meeting Type",
  "Remarks",
  "Action Items",
  "Follow-up Date",
  "Status",
] as const;

export type ExtractedFields = Record<string, string | null>;

export interface PlanStep {
  id: string;
  tool: string;
  description: string;
  params: Record<string, unknown>;
}

export interface AgentPlan {
  intent_summary: string;
  steps: PlanStep[];
  needs_data: string | null;
  data_question: string | null;
}

export interface OutboxItem {
  id: number;
  service: string;
  payload: Record<string, unknown>;
  status: "pending" | "done" | "failed";
  retries: number;
  created: string;
}

export interface CalendarEvent {
  id: number;
  title: string;
  description: string;
  start_time: string;
  end_time: string;
  meeting_type: string;
  attendees: string[];
  reminder_minutes: number;
  created_at: string;
  status: string;
}

export interface NoteItem {
  id: number;
  title: string;
  content: string;
  created_at: string;
}

const COST_PER_1K_INPUT = 0.00015;
const COST_PER_1K_OUTPUT = 0.0006;

// Persist in globalThis across hot reloads / warm serverless invocations
const globalStore = globalThis as typeof globalThis & {
  __mcpStore?: {
    totalInputTokens: number;
    totalOutputTokens: number;
    totalCost: number;
    outbox: OutboxItem[];
    outboxSeq: number;
    events: CalendarEvent[];
    eventSeq: number;
    notes: NoteItem[];
    noteSeq: number;
    sheetsLog: Record<string, unknown>[];
  };
};

function getStore() {
  if (!globalStore.__mcpStore) {
    globalStore.__mcpStore = {
      totalInputTokens: 0,
      totalOutputTokens: 0,
      totalCost: 0,
      outbox: [],
      outboxSeq: 1,
      events: [],
      eventSeq: 1,
      notes: [],
      noteSeq: 1,
      sheetsLog: [],
    };
  }
  return globalStore.__mcpStore;
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function estimateCost(prompt: string) {
  const inputTokens = estimateTokens(prompt);
  const outputTokens = inputTokens * 2;
  const cost =
    (inputTokens / 1000) * COST_PER_1K_INPUT +
    (outputTokens / 1000) * COST_PER_1K_OUTPUT;
  return {
    estimated_input_tokens: inputTokens,
    estimated_output_tokens: outputTokens,
    estimated_cost_usd: Number(cost.toFixed(6)),
  };
}

export function recordUsage(inputTokens: number, outputTokens: number) {
  const store = getStore();
  store.totalInputTokens += inputTokens;
  store.totalOutputTokens += outputTokens;
  store.totalCost +=
    (inputTokens / 1000) * COST_PER_1K_INPUT +
    (outputTokens / 1000) * COST_PER_1K_OUTPUT;
}

export function getCostDashboard() {
  const store = getStore();
  return {
    total_input_tokens: store.totalInputTokens,
    total_output_tokens: store.totalOutputTokens,
    total_cost_usd: Number(store.totalCost.toFixed(6)),
  };
}

function heuristicExtract(rawText: string): ExtractedFields {
  const emailMatch = rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const phoneMatch = rawText.match(/(?:\+?\d{1,3}[-.\s]?)?\b\d{10}\b/);
  const explicitName =
    rawText.match(/(?:Client Name|Name)\s*:\s*([^,\n]+)/i) ??
    rawText.match(/(?:I am|I'm|call with|met with|from)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/);
  const explicitStatus = rawText.match(/Status\s*:\s*([^\n,]+)/i);
  const dateMatch = rawText.match(
    /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|today|tomorrow|next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/i
  );
  const followUpMatch = rawText.match(
    /(?:follow[- ]?up(?:\s+date)?(?:\s+on|\s*:)?\s*)([^.,\n]+)/i
  );

  const lower = rawText.toLowerCase();
  const meetingType = /online|zoom|meet|teams|virtual|video/.test(lower)
    ? "Online"
    : /offline|in[- ]person|office|visit/.test(lower)
      ? "Offline"
      : /call|meeting|discussion/.test(lower)
        ? "Call / Meeting"
        : null;

  const actionMatch = rawText.match(
    /(?:action items?|follow[- ]?up|schedule|send|review|share|prepare)\s*[:\-]?\s*([^.\n]+)/i
  );

  const cleanSnippet = rawText.replace(/\s+/g, " ").trim();
  const remarks =
    cleanSnippet.length > 140 ? `${cleanSnippet.slice(0, 137)}...` : cleanSnippet;

  return {
    "Client Name": explicitName ? explicitName[1].trim() : null,
    "Mobile Number": phoneMatch ? phoneMatch[0].trim() : null,
    Email: emailMatch ? emailMatch[0].trim() : null,
    Date: dateMatch ? dateMatch[0].trim() : new Date().toISOString().slice(0, 10),
    "Meeting Type": meetingType,
    Remarks: remarks || null,
    "Action Items": actionMatch ? actionMatch[0].trim() : null,
    "Follow-up Date": followUpMatch ? followUpMatch[1].trim() : null,
    Status: explicitStatus ? explicitStatus[1].trim() : "Pending Follow-up",
  };
}

export async function extractFromText(rawText: string): Promise<ExtractedFields> {
  const apiKey = process.env.OPENAI_API_KEY ?? "";
  if (apiKey && !apiKey.startsWith("sk-your")) {
    try {
      const prompt = `You are a data extraction assistant. Extract these fields from the text and return ONLY valid JSON (null if missing):\n${JSON.stringify(SHEET_HEADERS)}`;
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: prompt },
            { role: "user", content: rawText },
          ],
        }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.usage) {
          recordUsage(json.usage.prompt_tokens ?? 0, json.usage.completion_tokens ?? 0);
        }
        const parsed = JSON.parse(json.choices?.[0]?.message?.content ?? "{}");
        return parsed;
      }
    } catch {
      // Fall through to deterministic extractor
    }
  }

  const inputTok = estimateTokens(rawText);
  const extracted = heuristicExtract(rawText);
  const outputTok = estimateTokens(JSON.stringify(extracted));
  recordUsage(inputTok, outputTok);
  return extracted;
}

export async function buildPlan(message: string): Promise<AgentPlan> {
  const apiKey = process.env.OPENAI_API_KEY ?? "";
  if (apiKey && !apiKey.startsWith("sk-your")) {
    try {
      const systemPrompt = `You are an AI agent orchestrator. Decompose the user's request into steps using tools: extract_email, extract_transcript, push_to_sheets, schedule_meeting, add_note, send_comms. Return ONLY JSON: {"intent_summary": string, "steps": [{"id": "step_1", "tool": string, "description": string, "params": object}], "needs_data": null, "data_question": null}`;
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: message },
          ],
        }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.usage) {
          recordUsage(json.usage.prompt_tokens ?? 0, json.usage.completion_tokens ?? 0);
        }
        const plan = JSON.parse(json.choices?.[0]?.message?.content ?? "{}");
        if (Array.isArray(plan.steps) && plan.steps.length > 0) {
          return plan;
        }
      }
    } catch {
      // Fall through to keyword planner
    }
  }

  const msg = message.toLowerCase();
  const steps: PlanStep[] = [];

  if (["transcript", "meeting", "call", "discussion", "talked", "spoke"].some((w) => msg.includes(w))) {
    steps.push({
      id: "step_1",
      tool: "extract_transcript",
      description: "Extract client details from the transcript",
      params: { text: message },
    });
    steps.push({
      id: "step_2",
      tool: "push_to_sheets",
      description: "Log extracted data to Google Sheets tracker",
      params: { source: "transcript" },
    });
  } else if (["email", "mail", "message from", "sent by"].some((w) => msg.includes(w))) {
    steps.push({
      id: "step_1",
      tool: "extract_email",
      description: "Extract structured data from the email",
      params: { text: message },
    });
    steps.push({
      id: "step_2",
      tool: "push_to_sheets",
      description: "Log extracted data to Google Sheets tracker",
      params: { source: "email" },
    });
  }

  if (["schedule", "meeting", "call", "appointment", "book", "set up"].some((w) => msg.includes(w))) {
    steps.push({
      id: `step_${steps.length + 1}`,
      tool: "schedule_meeting",
      description: "Schedule the meeting and set a reminder",
      params: {
        title: "Client Follow-up",
        meeting_type: ["online", "zoom", "google meet", "teams", "virtual"].some((w) =>
          msg.includes(w)
        )
          ? "online"
          : "offline",
        reminder_minutes: 15,
      },
    });
  }

  if (["note", "notes", "jot", "remember", "save"].some((w) => msg.includes(w))) {
    steps.push({
      id: `step_${steps.length + 1}`,
      tool: "add_note",
      description: "Save a note with the key information",
      params: { content: message },
    });
  }

  if (["log", "sheet", "tracker", "record", "add to"].some((w) => msg.includes(w)) && steps.length === 0) {
    steps.push({
      id: "step_1",
      tool: "push_to_sheets",
      description: "Log the information to Google Sheets",
      params: { data: heuristicExtract(message) },
    });
  }

  if (steps.length === 0) {
    steps.push({
      id: "step_1",
      tool: "add_note",
      description: "Save your message as a note",
      params: { content: message },
    });
  }

  const intentMap: Record<string, string> = {
    extract_transcript: "Process transcript and log to Sheets",
    extract_email: "Process email and log to Sheets",
    schedule_meeting: "Schedule meeting",
    add_note: "Save note",
    push_to_sheets: "Log to Google Sheets",
  };

  recordUsage(estimateTokens(message), steps.length * 18);

  return {
    intent_summary: steps.map((s) => intentMap[s.tool] ?? s.tool).join(" + "),
    steps,
    needs_data: null,
    data_question: null,
  };
}

export async function pushToSheetStore(payload: Record<string, unknown>) {
  const store = getStore();
  const webhookUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL;
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      store.sheetsLog.push(payload);
      return { ok: true, mode: "live_webhook" as const };
    } catch {
      const id = store.outboxSeq++;
      store.outbox.push({
        id,
        service: "google_sheets",
        payload,
        status: "pending",
        retries: 0,
        created: new Date().toISOString(),
      });
      return { ok: false, outboxId: id };
    }
  }
  store.sheetsLog.push(payload);
  return { ok: true, mode: "simulated" as const };
}

export function getPendingOutbox() {
  return getStore().outbox.filter((i) => i.status === "pending");
}

export async function retryPendingOutbox() {
  const store = getStore();
  const pending = store.outbox.filter((i) => i.status === "pending");
  const results: { id: number; status: string }[] = [];
  for (const item of pending) {
    const res = await pushToSheetStore(item.payload);
    if (res.ok) {
      item.status = "done";
      results.push({ id: item.id, status: "retried_ok" });
    } else {
      item.retries += 1;
      results.push({ id: item.id, status: "still_failed" });
    }
  }
  return results;
}

export function addCalendarEvent(input: {
  title: string;
  description?: string;
  start_time: string;
  end_time: string;
  meeting_type?: string;
  attendees?: string[];
  reminder_minutes?: number;
}) {
  const store = getStore();
  const event: CalendarEvent = {
    id: store.eventSeq++,
    title: input.title,
    description: input.description ?? "",
    start_time: input.start_time,
    end_time: input.end_time,
    meeting_type: input.meeting_type ?? "online",
    attendees: input.attendees ?? [],
    reminder_minutes: input.reminder_minutes ?? 15,
    created_at: new Date().toISOString(),
    status: "scheduled",
  };
  store.events.unshift(event);
  return event;
}

export function listCalendarEvents() {
  return getStore().events;
}

export function addNoteItem(input: { title: string; content: string }) {
  const store = getStore();
  const note: NoteItem = {
    id: store.noteSeq++,
    title: input.title,
    content: input.content,
    created_at: new Date().toISOString(),
  };
  store.notes.unshift(note);
  return note;
}

export function listNoteItems() {
  return getStore().notes;
}

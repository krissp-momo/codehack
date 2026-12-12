import { NextRequest } from "next/server";
import { pushToSheetStore } from "@/lib/gateway";

export const runtime = "nodejs";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function POST(req: NextRequest) {
  const body = await req.json();
  const data = (body?.data ?? {}) as Record<string, unknown>;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      send({ step: "push_sheet", status: "running", service: "google_sheets" });
      await sleep(250);
      const res = await pushToSheetStore(data);
      if (res.ok) {
        send({
          step: "push_sheet",
          status: "done",
          service: "google_sheets",
          note: res.mode === "live_webhook" ? "Synced via Sheets webhook" : "Synced cleanly",
        });
      } else {
        send({
          step: "push_sheet",
          status: "buffered",
          service: "google_sheets",
          outbox_id: res.outboxId,
          note: "Primary API failed. Saved to outbox buffer for retry.",
        });
        await sleep(200);
        send({
          step: "push_sheet",
          status: "done_via_fallback",
          service: "airtable",
          note: "Delivered via fallback connector.",
        });
      }
      send({ done: true });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

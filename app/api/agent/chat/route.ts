import { NextRequest } from "next/server";
import {
  addCalendarEvent,
  addNoteItem,
  buildPlan,
  extractFromText,
  pushToSheetStore,
} from "@/lib/gateway";

export const runtime = "nodejs";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function POST(req: NextRequest) {
  let message = "";
  try {
    const body = await req.json();
    message = String(body?.message ?? "").trim();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      try {
        send({ type: "thinking", text: "Understanding your request..." });
        await sleep(300);

        const plan = await buildPlan(message);
        send({ type: "plan", intent: plan.intent_summary, steps: plan.steps });

        if (plan.needs_data) {
          send({
            type: "question",
            field: plan.needs_data,
            question: plan.data_question,
          });
          controller.close();
          return;
        }

        let extractedData: Record<string, string | null> | null = null;

        for (const step of plan.steps) {
          await sleep(250);
          send({
            type: "step_start",
            id: step.id,
            description: step.description,
            tool: step.tool,
          });

          if (step.tool === "extract_email" || step.tool === "extract_transcript") {
            const raw = String(step.params?.text ?? message);
            extractedData = await extractFromText(raw);
            send({
              type: "step_result",
              id: step.id,
              status: "needs_verification",
              data: extractedData,
              message: "Review the extracted data before pushing to Sheets.",
            });
          } else if (step.tool === "push_to_sheets") {
            const payload =
              extractedData ??
              ((step.params?.data as Record<string, unknown> | undefined) ?? {
                Remarks: message,
              });
            send({
              type: "dag_event",
              id: step.id,
              step: step.id,
              status: "running",
              service: "google_sheets",
            });
            const res = await pushToSheetStore(payload);
            if (res.ok) {
              send({
                type: "dag_event",
                id: step.id,
                step: step.id,
                status: "done",
                service: "google_sheets",
              });
            } else {
              send({
                type: "dag_event",
                id: step.id,
                step: step.id,
                status: "buffered",
                service: "google_sheets",
                outbox_id: res.outboxId,
                note: "Primary API failed. Saved to outbox buffer for retry.",
              });
            }
          } else if (step.tool === "schedule_meeting") {
            const meetingType = String(step.params?.meeting_type ?? "online");
            const reminder = Number(step.params?.reminder_minutes ?? 15);
            const now = new Date();
            const end = new Date(now.getTime() + 30 * 60 * 1000);
            addCalendarEvent({
              title: String(step.params?.title ?? "Client Follow-up"),
              description: message,
              start_time: now.toISOString().slice(0, 16),
              end_time: end.toISOString().slice(0, 16),
              meeting_type: meetingType,
              reminder_minutes: reminder,
            });
            send({
              type: "step_result",
              id: step.id,
              status: "done",
              message: `Meeting scheduled (${meetingType}), reminder set for ${reminder} mins before.`,
            });
          } else if (step.tool === "add_note") {
            addNoteItem({
              title: "Agent Note",
              content: String(step.params?.content ?? message),
            });
            send({
              type: "step_result",
              id: step.id,
              status: "done",
              message: "Note saved successfully.",
            });
          } else {
            send({
              type: "step_result",
              id: step.id,
              status: "done",
              message: "Step completed.",
            });
          }
        }

        send({ type: "done", text: "✅ Workflow orchestrated successfully." });
      } catch (err) {
        send({
          type: "done",
          text: `⚠ Error executing workflow: ${err instanceof Error ? err.message : "Unknown error"}`,
        });
      } finally {
        controller.close();
      }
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

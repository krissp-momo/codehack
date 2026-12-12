import { NextRequest, NextResponse } from "next/server";
import { addCalendarEvent } from "@/lib/gateway";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const event = addCalendarEvent({
    title: String(body?.title ?? "Meeting"),
    description: String(body?.description ?? ""),
    start_time: String(body?.start_time ?? ""),
    end_time: String(body?.end_time ?? ""),
    meeting_type: String(body?.meeting_type ?? "online"),
    attendees: Array.isArray(body?.attendees) ? body.attendees : [],
    reminder_minutes: Number(body?.reminder_minutes ?? 15),
  });
  return NextResponse.json({ success: true, event });
}

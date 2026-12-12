import { NextResponse } from "next/server";
import { listCalendarEvents } from "@/lib/gateway";

export async function GET() {
  return NextResponse.json({ events: listCalendarEvents() });
}

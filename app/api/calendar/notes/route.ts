import { NextRequest, NextResponse } from "next/server";
import { addNoteItem, listNoteItems } from "@/lib/gateway";

export async function GET() {
  return NextResponse.json({ notes: listNoteItems() });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const note = addNoteItem({
    title: String(body?.title ?? "Untitled"),
    content: String(body?.content ?? ""),
  });
  return NextResponse.json({ success: true, note });
}

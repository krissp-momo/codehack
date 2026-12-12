import { NextRequest, NextResponse } from "next/server";
import { estimateCost, extractFromText } from "@/lib/gateway";

export async function POST(req: NextRequest) {
  const {
    transcript = "",
    meeting_title = "",
    participants = [],
  } = await req.json();
  if (!String(transcript).trim()) {
    return NextResponse.json(
      { detail: "Transcript is required" },
      { status: 400 }
    );
  }
  let header = "";
  if (meeting_title) header += `Meeting: ${meeting_title}\n`;
  if (Array.isArray(participants) && participants.length > 0) {
    header += `Participants: ${participants.join(", ")}\n`;
  }
  const combined = `${header}\n${transcript}`;
  const costEstimate = estimateCost(combined);
  const extracted = await extractFromText(combined);

  return NextResponse.json({
    extracted,
    cost_estimate: costEstimate,
    source: "otter_transcript",
  });
}

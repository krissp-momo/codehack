import { NextRequest, NextResponse } from "next/server";
import { estimateCost, extractFromText } from "@/lib/gateway";

export async function POST(req: NextRequest) {
  const { subject = "", body = "", sender = "" } = await req.json();
  if (!String(body).trim()) {
    return NextResponse.json({ detail: "Email body is required" }, { status: 400 });
  }
  const combined = `Subject: ${subject}\nFrom: ${sender}\n\n${body}`;
  const costEstimate = estimateCost(combined);
  const extracted = await extractFromText(combined);

  return NextResponse.json({
    extracted,
    cost_estimate: costEstimate,
    source: "email",
  });
}

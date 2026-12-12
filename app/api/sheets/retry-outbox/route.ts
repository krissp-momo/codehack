import { NextResponse } from "next/server";
import { retryPendingOutbox } from "@/lib/gateway";

export async function POST() {
  const results = await retryPendingOutbox();
  return NextResponse.json({ results });
}

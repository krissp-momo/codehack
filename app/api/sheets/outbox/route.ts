import { NextResponse } from "next/server";
import { getPendingOutbox } from "@/lib/gateway";

export async function GET() {
  return NextResponse.json(getPendingOutbox());
}

import { NextResponse } from "next/server";
import { getCostDashboard } from "@/lib/gateway";

export async function GET() {
  return NextResponse.json(getCostDashboard());
}

import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { listWebhookLogs } from "@/lib/adminDb";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const logs = await listWebhookLogs(100);
    return NextResponse.json({ logs });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load webhooks" },
      { status: 500 }
    );
  }
}
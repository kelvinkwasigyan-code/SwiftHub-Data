import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { revokeAdminSession } from "@/lib/adminDb";
import { logAuditEvent } from "@/lib/db";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = (await req.json()) as { sessionId?: string };
    if (!body.sessionId) {
      return NextResponse.json({ error: "Missing sessionId" }, { status: 400 });
    }
    await revokeAdminSession(body.sessionId);
    await logAuditEvent({
      actor: "ADMIN",
      action: "ADMIN_SESSION_REVOKED",
      details: `Revoked session ${body.sessionId}`,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to revoke session" },
      { status: 500 }
    );
  }
}
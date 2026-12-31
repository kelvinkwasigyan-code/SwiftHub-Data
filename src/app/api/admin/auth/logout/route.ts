import { NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE, getAdminSessionIdFromRequest } from "@/lib/adminAuth";
import { revokeAdminSession } from "@/lib/adminDb";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const env = getEnv();
  const sessionId = getAdminSessionIdFromRequest(req, env);
  if (sessionId) {
    await revokeAdminSession(sessionId);
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(ADMIN_SESSION_COOKIE);
  return res;
}
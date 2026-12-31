import { NextResponse } from "next/server";
import { getAdminSessionIdFromRequest, isAdminAuthorized } from "@/lib/adminAuth";
import {
  getAdminSession,
  getAdminSetting,
  listAdminSessions,
} from "@/lib/adminDb";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const sessionId = getAdminSessionIdFromRequest(req, env);
    if (sessionId && sessionId !== "ASES-LOCAL") {
      try {
        const dbSession = await getAdminSession(sessionId);
        if (!dbSession) {
          return NextResponse.json({ error: "Session revoked" }, { status: 401 });
        }
      } catch {
        // ignore if admin_sessions table is not yet migrated
      }
    }

    const [profile, twoFa, sessions] = await Promise.all([
      getAdminSetting<{ displayName: string; avatarInitial: string }>("admin_profile"),
      getAdminSetting<{ enabled: boolean }>("admin_2fa"),
      listAdminSessions(),
    ]);

    return NextResponse.json({
      profile: profile || { displayName: "Simon Agbove", avatarInitial: "S" },
      twoFaEnabled: Boolean(twoFa?.enabled),
      currentSessionId: sessionId,
      sessions,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load admin profile" },
      { status: 500 }
    );
  }
}
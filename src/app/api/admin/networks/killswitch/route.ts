import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getSupabase, logAuditEvent } from "@/lib/db";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as {
      network: string; // MTN | TELECEL | AIRTELTIGO | ALL
      isLocked: boolean;
      message?: string;
    };

    const targets =
      body.network === "ALL"
        ? ["MTN", "TELECEL", "AIRTELTIGO"]
        : [body.network.toUpperCase()];

    const supabase = getSupabase();
    const now = new Date().toISOString();
    const msg =
      body.message?.trim() ||
      (body.isLocked
        ? "Temporarily paused for carrier maintenance. Please check back shortly."
        : null);

    for (const net of targets) {
      await supabase.from("network_locks").upsert({
        network: net,
        is_locked: Boolean(body.isLocked),
        consecutive_failures: body.isLocked ? 2 : 0,
        maintenance_message: body.isLocked ? msg : null,
        updated_at: now,
      });
    }

    await logAuditEvent({
      actor: "ADMIN",
      action: body.isLocked ? "KILLSWITCH_LOCKED" : "KILLSWITCH_UNLOCKED",
      details: `${targets.join(", ")}: ${msg || "Restored"}`,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Killswitch update failed" },
      { status: 500 }
    );
  }
}
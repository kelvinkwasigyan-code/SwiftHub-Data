import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { logAuditEvent } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { broadcastWebPush, notifyAdminsWebPush } from "@/lib/push";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as {
      mode?: "test" | "broadcast";
      title?: string;
      message?: string;
      url?: string;
    };

    const mode = body.mode === "broadcast" ? "broadcast" : "test";
    const title = (body.title || "").trim() || "Swift Hub Data";
    const message =
      (body.message || "").trim() ||
      (mode === "test"
        ? "Web Push notifications are active on this device."
        : "");

    if (mode === "broadcast") {
      if (!message) {
        return NextResponse.json(
          { error: "Please enter a message to broadcast." },
          { status: 400 }
        );
      }

      const result = await broadcastWebPush({
        title,
        body: message,
        url: body.url || "/",
      });

      await logAuditEvent({
        actor: "ADMIN",
        action: "WEB_PUSH_BROADCAST",
        details: `${title} (${result.sent}/${result.total} sent, ${result.failed} failed)`,
      }).catch(() => {});

      return NextResponse.json({
        ok: true,
        ...result,
      });
    }

    const result = await notifyAdminsWebPush({
      title,
      body: message,
      url: "/shd-ops-portal",
    });

    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to send Web Push." },
      { status: 500 }
    );
  }
}
import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getSessionFromCookies } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import {
  removeScopedPushSubscription,
  saveScopedPushSubscription,
} from "@/lib/push";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
      scope?: "customer" | "agent" | "admin";
    };

    if (!body.endpoint || !body.keys?.p256dh || !body.keys?.auth) {
      return NextResponse.json(
        { error: "Invalid push subscription payload." },
        { status: 400 }
      );
    }

    const scope =
      body.scope === "admin" || body.scope === "agent" ? body.scope : "customer";

    if (scope === "admin") {
      const env = getEnv();
      if (!isAdminAuthorized(req, env)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    const session = await getSessionFromCookies().catch(() => null);
    if (scope === "agent" && !session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await saveScopedPushSubscription({
      scope,
      userId: session?.userId ?? null,
      endpoint: body.endpoint,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
    });

    return NextResponse.json({ ok: true, scope });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save subscription." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { endpoint?: string };
    if (!body.endpoint) {
      return NextResponse.json({ error: "Missing endpoint." }, { status: 400 });
    }
    await removeScopedPushSubscription(body.endpoint);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to remove subscription." },
      { status: 500 }
    );
  }
}
import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import {
  listUserPushSubscriptions,
  logAuditEvent,
  processPayoutRequest,
} from "@/lib/db";
import { getEnv } from "@/lib/env";
import { sendWebPushToSubscriptions } from "@/lib/push";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const body = (await req.json()) as {
      decision?: "APPROVED" | "REJECTED";
      adminNote?: string;
    };

    if (body.decision !== "APPROVED" && body.decision !== "REJECTED") {
      return NextResponse.json({ error: "Invalid decision" }, { status: 400 });
    }

    const payout = await processPayoutRequest(id, body.decision, body.adminNote);
    await logAuditEvent({
      actor: "ADMIN",
      action: `PAYOUT_${body.decision}`,
      details: `Payout ${payout.id} (GHS ${(payout.amount_pesewas / 100).toFixed(2)})`,
    });

    const subs = await listUserPushSubscriptions(payout.user_id);
    await sendWebPushToSubscriptions(subs, {
      title: `Withdrawal ${body.decision === "APPROVED" ? "Approved" : "Rejected"}`,
      body: `Your payout request ${payout.id} (GHS ${(payout.amount_pesewas / 100).toFixed(2)}) was ${body.decision.toLowerCase()}.`,
    });

    return NextResponse.json({ ok: true, payout });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process payout" },
      { status: 400 }
    );
  }
}
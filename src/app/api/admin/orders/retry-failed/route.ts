import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getSupabase, logAuditEvent, type OrderRow } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { fulfillOrder } from "@/lib/fulfillment";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("orders")
      .select("*")
      .eq("status", "FAILED_DELIVERY")
      .order("created_at", { ascending: true })
      .limit(50);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const rows = (data || []) as OrderRow[];
    let retriedCount = 0;
    let failedCount = 0;
    let skippedRefunded = 0;
    let skippedHasSupplierId = 0;
    const results: Array<{ id: string; outcome: string; reason?: string }> = [];

    for (const order of rows) {
      // Money-loss guard 1: Never retry refunded orders
      if (order.wallet_refunded || order.agent_refunded) {
        skippedRefunded += 1;
        results.push({ id: order.id, outcome: "skipped_refunded" });
        continue;
      }

      // Money-loss guard 2: Never blind-retry orders that already have a Bundle Server ID
      if (order.supplier_order_id) {
        skippedHasSupplierId += 1;
        results.push({ id: order.id, outcome: "skipped_has_supplier_id" });
        continue;
      }

      try {
        await fulfillOrder(env, order);
        retriedCount += 1;
        results.push({ id: order.id, outcome: "retried" });
      } catch (err) {
        failedCount += 1;
        results.push({
          id: order.id,
          outcome: "error",
          reason: err instanceof Error ? err.message : "Retry failed",
        });
      }
    }

    await logAuditEvent({
      actor: "ADMIN",
      action: "RETRY_FAILED_ORDERS",
      details: `Bulk retry: ${retriedCount} retried, ${failedCount} errored, ${skippedRefunded} skipped (refunded), ${skippedHasSupplierId} skipped (already has Bundle Server ID)`,
    });

    return NextResponse.json({
      ok: true,
      totalScanned: rows.length,
      retriedCount,
      failedCount,
      skippedRefunded,
      skippedHasSupplierId,
      results,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Bulk retry failed" },
      { status: 500 }
    );
  }
}
import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getWalletBalance } from "@/lib/bundleServer";
import { logAuditEvent } from "@/lib/db";
import { getEnv, getFulfillmentMode } from "@/lib/env";
import { getStoreSettings } from "@/lib/storeSettings";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const mode = getFulfillmentMode(env);
    const { settings } = await getStoreSettings();
    const warnAt = settings.fulfillment.stockWarningThresholdGhs;
    const critAt = settings.fulfillment.stockCriticalThresholdGhs;

    if (!env.BUNDLE_SERVER_API_KEY) {
      await logAuditEvent({
        actor: "ADMIN",
        action: "FULFILLMENT_CONNECTION_TESTED",
        details: `Mode=${mode} (BUNDLE_SERVER_API_KEY not configured)`,
      });
      return NextResponse.json({
        ok: true,
        connected: false,
        mode,
        balanceGhs: null,
        currency: "GHS",
        latencyMs: 0,
        health: "SIMULATED",
        message: `Running in ${mode} mode. Add BUNDLE_SERVER_API_KEY in .env.local to test live Bundle Server wholesale balance.`,
      });
    }

    const started = Date.now();
    const res = await getWalletBalance(env);
    const latencyMs = Date.now() - started;

    if (!res.ok) {
      await logAuditEvent({
        actor: "ADMIN",
        action: "FULFILLMENT_CONNECTION_TESTED",
        details: `FAILED status=${res.status} latency=${latencyMs}ms`,
      });
      return NextResponse.json(
        {
          ok: false,
          connected: false,
          mode,
          latencyMs,
          health: "ERROR",
          error: `Bundle Server returned HTTP ${res.status}`,
        },
        { status: 502 }
      );
    }

    const rawBal =
      res.data?.data?.stock_balance_ghs ??
      res.data?.data?.balance ??
      res.data?.balance ??
      res.data?.wallet_balance ??
      0;
    const balanceGhs = Number(rawBal) || 0;
    const currency = res.data?.data?.currency || res.data?.currency || "GHS";
    const health =
      balanceGhs <= critAt ? "CRITICAL" : balanceGhs <= warnAt ? "WARNING" : "HEALTHY";

    await logAuditEvent({
      actor: "ADMIN",
      action: "FULFILLMENT_CONNECTION_TESTED",
      details: `OK balance=${currency} ${balanceGhs.toFixed(2)} health=${health} latency=${latencyMs}ms`,
    });

    return NextResponse.json({
      ok: true,
      connected: true,
      mode,
      balanceGhs,
      currency,
      latencyMs,
      health,
      message: `Connected in ${latencyMs}ms · Balance: ${currency} ${balanceGhs.toFixed(2)} (${health})`,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        connected: false,
        error: err instanceof Error ? err.message : "Connection test failed",
      },
      { status: 500 }
    );
  }
}

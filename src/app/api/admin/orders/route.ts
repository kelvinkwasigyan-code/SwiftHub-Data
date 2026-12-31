import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getWalletBalance } from "@/lib/bundleServer";
import { getNetworkLocks, getOrderStats, listOrders } from "@/lib/db";
import { getEnv, getFulfillmentMode } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const mode = getFulfillmentMode(env);
    const [stats, orders, networkLocks] = await Promise.all([
      getOrderStats(),
      listOrders(150),
      getNetworkLocks(),
    ]);

    let wallet: { balance: number | null; currency: string; mode: string } = {
      balance: null,
      currency: "GHS",
      mode,
    };

    if (mode === "API" && env.BUNDLE_SERVER_API_KEY) {
      try {
        const w = await getWalletBalance(env);
        if (w.ok) {
          const bal =
            w.data.data?.stock_balance_ghs ??
            w.data.balance ??
            w.data.wallet_balance ??
            w.data.data?.balance ??
            null;
          wallet = {
            balance: bal !== null ? Number(bal) : null,
            currency: w.data.data?.currency || w.data.currency || "GHS",
            mode,
          };
        }
      } catch {
        // Leave balance null on transient error
      }
    }

    return NextResponse.json({
      mode,
      wallet,
      stats,
      orders,
      networkLocks,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load admin data" },
      { status: 500 }
    );
  }
}
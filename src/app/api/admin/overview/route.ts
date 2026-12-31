import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getWalletBalance, listWholesaleBundles, pollOrderStatus } from "@/lib/bundleServer";
import { DATA_PACKAGES } from "@/lib/catalog";
import {
  getNetworkLocks,
  getSupabase,
  listAllAgents,
  listAllPayouts,
  listOrders,
} from "@/lib/db";
import { getEnv, getFulfillmentMode } from "@/lib/env";
import { getWholesaleCostGhs } from "@/lib/pricing";
import { listAllCustomerWallets } from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const url = new URL(req.url);
    const timeframe = (url.searchParams.get("timeframe") || "all").toLowerCase();

    let dbWarning: string | null = null;
    const safeQuery = async <T,>(fn: () => Promise<T>, fallback: T): Promise<T> => {
      try {
        return await fn();
      } catch (e) {
        if (!dbWarning && e instanceof Error) dbWarning = e.message;
        return fallback;
      }
    };

    const mode = getFulfillmentMode(env);
    const [orders, customerWallets, agents, payouts, networkLocks] =
      await Promise.all([
        safeQuery(() => listOrders(2000), []),
        safeQuery(() => listAllCustomerWallets(), []),
        safeQuery(() => listAllAgents(), []),
        safeQuery(() => listAllPayouts(), []),
        safeQuery(() => getNetworkLocks(), []),
      ]);

    let supplierBalance: number | null = null;
    let providerConnected = false;
    let providerLatencyMs: number | null = null;
    const providerBundleCounts: Record<"MTN" | "TELECEL" | "AIRTELTIGO", number> = {
      MTN: 0,
      TELECEL: 0,
      AIRTELTIGO: 0,
    };

    if (env.BUNDLE_SERVER_API_KEY) {
      const started = Date.now();
      try {
        const [w, b] = await Promise.all([
          mode === "API" ? getWalletBalance(env) : Promise.resolve(null),
          listWholesaleBundles(env),
        ]);
        providerLatencyMs = Date.now() - started;
        if (w && w.ok && w.data) {
          const raw =
            w.data.data?.stock_balance_ghs ??
            w.data.data?.balance ??
            w.data.balance ??
            w.data.wallet_balance ??
            0;
          supplierBalance = Number(raw);
        }
        if (b.ok && b.data) {
          providerConnected = true;
          const rawBundles = b.data.bundles || b.data.data || [];
          for (const item of rawBundles) {
            const netRaw = String(
              item.network_name ||
                item.network ||
                item.carrier ||
                item.provider ||
                item.operator ||
                item.code ||
                item.bundle_code ||
                item.name ||
                ""
            ).toUpperCase();
            if (netRaw.includes("MTN") || netRaw.includes("YELLO")) {
              providerBundleCounts.MTN++;
            } else if (netRaw.includes("TELECEL") || netRaw.includes("VODA")) {
              providerBundleCounts.TELECEL++;
            } else if (netRaw.includes("AT") || netRaw.includes("AIRTEL")) {
              providerBundleCounts.AIRTELTIGO++;
            }
          }
        }

        // Sync up to 3 recent in-flight orders directly from Bundle Server
        if (mode === "API") {
          const inFlight = orders
            .filter(
              (o) =>
                o.status === "PROCESSING_SUPPLIER" ||
                o.status === "PAID_PROCESSING"
            )
            .slice(0, 3);
          if (inFlight.length > 0) {
            const supabase = getSupabase();
            await Promise.allSettled(
              inFlight.map(async (ord) => {
                const polled = await pollOrderStatus(env, ord.id);
                const st = String(
                  polled.data?.data?.status || polled.data?.status || ""
                ).toLowerCase();
                if (st === "delivered" || st === "completed" || st === "success") {
                  const nowIso = new Date().toISOString();
                  ord.status = "DELIVERED";
                  ord.updated_at = nowIso;
                  await supabase
                    .from("orders")
                    .update({ status: "DELIVERED", updated_at: nowIso })
                    .eq("id", ord.id);
                }
              })
            );
          }
        }
      } catch {
        providerConnected = false;
      }
    }

    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();

    let cutoff = 0;
    if (timeframe === "today") {
      cutoff = startOfToday;
    } else if (timeframe === "7d") {
      cutoff = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    } else if (timeframe === "30d") {
      cutoff = now.getTime() - 30 * 24 * 60 * 60 * 1000;
    }

    const tfOrders = cutoff
      ? orders.filter((o) => new Date(o.created_at).getTime() >= cutoff)
      : orders;

    const paidStatuses = new Set([
      "PAID_PROCESSING",
      "PROCESSING_SUPPLIER",
      "AWAITING_DISPATCH",
      "DELIVERED",
    ]);

    const pkgMap = new Map(DATA_PACKAGES.map((p) => [p.bundleCode, p]));

    let grossRevenuePesewas = 0;
    let deliveredCount = 0;
    let processingCount = 0;
    let awaitingCount = 0;

    let storefrontRevenuePesewas = 0;
    let storefrontProfitPesewas = 0;
    let storefrontOrderCount = 0;

    let agentRevenuePesewas = 0;
    let agentAdminProfitPesewas = 0;
    let agentEarnedMarginPesewas = 0;
    let agentOrderCount = 0;

    let tfGbSold = 0;

    for (const o of tfOrders) {
      if (!paidStatuses.has(o.status)) continue;
      const rev = Number(o.subtotal_pesewas || o.amount_pesewas || 0);
      grossRevenuePesewas += rev;

      const wholesaleGhs = o.bundle_code ? getWholesaleCostGhs(o.bundle_code) : 0;
      const wholesalePesewas = Math.round(wholesaleGhs * 100) * Math.max(1, o.quantity || 1);

      if (o.status === "DELIVERED") deliveredCount++;
      if (o.status === "PAID_PROCESSING" || o.status === "PROCESSING_SUPPLIER") {
        processingCount++;
      }
      if (o.status === "AWAITING_DISPATCH") awaitingCount++;

      const pkg = o.bundle_code ? pkgMap.get(o.bundle_code) : undefined;
      if (pkg) tfGbSold += pkg.gb;

      const isAgentOrder = Boolean(o.agent_id || o.price_tier === "AGENT");
      if (isAgentOrder) {
        agentOrderCount++;
        agentRevenuePesewas += rev;
        const margin = Number(o.agent_profit_pesewas || 0);
        agentEarnedMarginPesewas += margin;
        agentAdminProfitPesewas += Math.max(0, rev - margin - wholesalePesewas);
      } else {
        storefrontOrderCount++;
        storefrontRevenuePesewas += rev;
        storefrontProfitPesewas += Math.max(0, rev - wholesalePesewas);
      }
    }

    // Today's strip (always since 12:00 AM)
    const todayOrders = orders.filter(
      (o) => new Date(o.created_at).getTime() >= startOfToday && paidStatuses.has(o.status)
    );
    const todayDelivered = todayOrders.filter((o) => o.status === "DELIVERED").length;
    const todayProcessing = todayOrders.filter((o) => o.status !== "DELIVERED").length;

    const todayGbByNetwork: Record<string, number> = {
      MTN: 0,
      TELECEL: 0,
      AIRTELTIGO: 0,
    };
    let todayGbTotal = 0;
    for (const o of todayOrders) {
      const pkg = o.bundle_code ? pkgMap.get(o.bundle_code) : undefined;
      if (pkg) {
        todayGbTotal += pkg.gb;
        todayGbByNetwork[pkg.network] = (todayGbByNetwork[pkg.network] || 0) + pkg.gb;
      }
    }

    const totalCustomerBalancePesewas = customerWallets.reduce(
      (sum, w) => sum + Number(w.balance_pesewas || 0),
      0
    );

    const paystackPayments = orders
      .filter((o) => o.payment_method === "PAYSTACK" && o.status !== "PENDING_PAYMENT")
      .slice(0, 60)
      .map((o) => ({
        id: o.id,
        reference: o.payment_reference || o.id,
        customer_email: o.customer_email,
        package_name: o.package_name,
        amount_pesewas: o.amount_pesewas,
        status: o.status,
        created_at: o.created_at,
      }));

    const deliveryTrackerNetworks = (
      [
        { network: "MTN", label: "MTN" },
        { network: "TELECEL", label: "Telecel" },
        { network: "AIRTELTIGO", label: "AT" },
      ] as const
    ).map((cfg) => {
      const netOrders = orders.filter(
        (o) => (o.network || "").toUpperCase() === cfg.network
      );
      const netDelivered = netOrders.filter((o) => o.status === "DELIVERED");
      const netProcessing = netOrders.filter(
        (o) => o.status === "PAID_PROCESSING" || o.status === "PROCESSING_SUPPLIER"
      );
      const durationsSec: number[] = [];
      for (const o of netDelivered.slice(0, 10)) {
        const rec = o as unknown as Record<string, string | null | undefined>;
        const endIso = rec.delivered_at || o.updated_at;
        const startIso = rec.paid_at || o.created_at;
        if (endIso && startIso) {
          const diffSec = Math.round(
            (new Date(endIso).getTime() - new Date(startIso).getTime()) / 1000
          );
          if (diffSec > 0 && diffSec < 60 * 60 * 12) {
            durationsSec.push(diffSec);
          }
        }
      }
      const avgDeliverySeconds =
        durationsSec.length > 0
          ? Math.max(
              1,
              Math.round(
                durationsSec.reduce((a, b) => a + b, 0) / durationsSec.length
              )
            )
          : null;
      const lastDeliverySeconds = durationsSec.length > 0 ? durationsSec[0] : null;
      const avgDeliveryMinutes =
        avgDeliverySeconds !== null ? Math.max(1, Math.round(avgDeliverySeconds / 60)) : null;

      const isLocked = networkLocks.some(
        (l) => l.network === cfg.network && l.is_locked
      );
      const bundlesCount = providerBundleCounts[cfg.network];
      const providerOnline = !isLocked && (mode !== "API" || providerConnected);
      const status: "Online" | "Slow" | "Offline" = !providerOnline
        ? "Offline"
        : avgDeliverySeconds !== null && avgDeliverySeconds > 300
          ? "Slow"
          : "Online";

      return {
        network: cfg.network,
        label: cfg.label,
        isLocked,
        providerOnline,
        status,
        providerBundlesCount: bundlesCount,
        processingCount: netProcessing.length,
        deliveredCount: netDelivered.length,
        avgDeliveryMinutes,
        avgDeliverySeconds,
        lastDeliverySeconds,
      };
    });

    return NextResponse.json({
      timeframe,
      mode,
      dbWarning,
      kpis: {
        grossRevenuePesewas,
        netProfitPesewas: Math.max(
          0,
          storefrontProfitPesewas + agentAdminProfitPesewas
        ),
        wholesaleLiquidity: {
          balance: supplierBalance,
          currency: "GHS",
          mode,
        },
        customerWallets: {
          totalBalancePesewas: totalCustomerBalancePesewas,
          activeCount: customerWallets.length,
        },
        orders: {
          deliveredCount,
          processingCount,
          awaitingCount,
          totalCount: tfOrders.length,
        },
      },
      today: {
        deliveredCount: todayDelivered,
        processingCount: todayProcessing,
        gbTotal: todayGbTotal,
        gbByNetwork: todayGbByNetwork,
        tfGbTotal: tfGbSold,
      },
      channels: {
        storefront: {
          profitPesewas: storefrontProfitPesewas,
          revenuePesewas: storefrontRevenuePesewas,
          orderCount: storefrontOrderCount,
        },
        agents: {
          adminProfitPesewas: agentAdminProfitPesewas,
          agentEarnedMarginPesewas,
          revenuePesewas: agentRevenuePesewas,
          orderCount: agentOrderCount,
        },
      },
      badges: {
        totalOrders: orders.length,
        awaitingOrders: orders.filter((o) => o.status === "AWAITING_DISPATCH").length,
        walletsCount: customerWallets.length,
        agentsCount: agents.length,
        pendingPayouts: payouts.filter((p) => p.status === "PENDING").length,
      },
      networkLocks,
      deliveryTracker: {
        providerConnected,
        providerLatencyMs,
        paystackConfigured: Boolean(env.PAYSTACK_SECRET_KEY),
        networks: deliveryTrackerNetworks,
      },
      paystackPayments,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load overview" },
      { status: 500 }
    );
  }
}
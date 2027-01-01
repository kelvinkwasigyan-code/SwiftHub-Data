import { NextResponse } from "next/server";
import { getAdminSetting } from "@/lib/adminDb";
import { getSessionFromCookies } from "@/lib/auth";
import {
  AFA_CONFIG,
  AIRTIME_CONFIG,
  DATA_PACKAGES,
  MARKUP_GHS,
  SIMULATED_CHECKERS,
  SIMULATED_SUBSCRIPTIONS,
  type CheckerProduct,
  type SubscriptionProduct,
} from "@/lib/catalog";
import { getNetworkLocks, getUserById } from "@/lib/db";
import { getEnv, getFulfillmentMode, getPaystackFeePercent } from "@/lib/env";
import { listCheckers, listSubscriptions } from "@/lib/bundleServer";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const env = getEnv();
    const mode = getFulfillmentMode(env);
    const session = await getSessionFromCookies();
    const user = session ? await getUserById(session.userId) : null;

    let checkers: CheckerProduct[] = SIMULATED_CHECKERS;
    let subscriptions: SubscriptionProduct[] = SIMULATED_SUBSCRIPTIONS;

    if (mode === "API" && env.BUNDLE_SERVER_API_KEY) {
      try {
        const chkRes = await listCheckers(env);
        const rawCheckers = chkRes.data.checkers || chkRes.data.data || [];
        if (chkRes.ok && Array.isArray(rawCheckers) && rawCheckers.length > 0) {
          checkers = rawCheckers.map((item) => {
            const code = String(item.code || item.checker_type || item.id || "WAEC");
            const wholesale = Number(item.price ?? item.wholesale_price ?? 15);
            const retail = Number((wholesale + MARKUP_GHS.CHECKER).toFixed(2));
            return {
              code,
              name: String(item.name || `${code} Result Checker`),
              description: String(
                item.description || "Instant Serial Number & PIN delivered on screen."
              ),
              priceGhs: retail,
              agentPriceGhs: Number((retail * 0.92).toFixed(2)),
            };
          });
        }
      } catch {
        // Fallback to simulated checkers catalog
      }

      try {
        const subRes = await listSubscriptions(env);
        const rawSubs =
          subRes.data.subscriptions || subRes.data.products || subRes.data.data || [];
        if (subRes.ok && Array.isArray(rawSubs) && rawSubs.length > 0) {
          subscriptions = rawSubs.map((item) => {
            const id = String(item.id || item.product_id || "");
            const wholesale = Number(item.price ?? item.wholesale_price ?? 25);
            const retail = Number((wholesale + MARKUP_GHS.SUBSCRIPTION).toFixed(2));
            const name = String(item.name || item.title || "TV Subscription");
            const provider = name.toLowerCase().includes("gotv")
              ? "GOtv"
              : name.toLowerCase().includes("startimes")
              ? "StarTimes"
              : "DStv";
            return {
              id,
              provider,
              name,
              duration: String(item.duration || "30 Days"),
              description: String(
                item.description || "Instant TV subscription renewal."
              ),
              priceGhs: retail,
              agentPriceGhs: Number((retail * 0.95).toFixed(2)),
            };
          });
        }
      } catch {
        // Fallback to simulated subscriptions catalog
      }
    }

    const [networkLocks, pricingOverrides] = await Promise.all([
      getNetworkLocks(),
      getAdminSetting<{
        retail?: Record<string, number>;
        agent?: Record<string, number>;
      }>("pricing_overrides"),
    ]);

    const dataPackages = DATA_PACKAGES.map((pkg) => ({
      ...pkg,
      priceGhs:
        pricingOverrides?.retail?.[pkg.bundleCode] !== undefined
          ? Number(pricingOverrides.retail[pkg.bundleCode])
          : pkg.priceGhs,
      agentPriceGhs:
        pricingOverrides?.agent?.[pkg.bundleCode] !== undefined
          ? Number(pricingOverrides.agent[pkg.bundleCode])
          : pkg.agentPriceGhs,
    }));

    return NextResponse.json({
      mode,
      paystackFeePercent: getPaystackFeePercent(env),
      supportHours: env.SUPPORT_HOURS || "Daily: 7:00 AM – 10:00 PM GMT",
      priceTier: user ? "AGENT" : "RETAIL",
      networkLocks,
      user: user
        ? {
            id: user.id,
            email: user.email,
            full_name: user.full_name,
            role: user.role,
            wallet_balance_pesewas: user.wallet_balance_pesewas,
            referral_code: user.referral_code,
          }
        : null,
      dataPackages,
      checkers,
      subscriptions,
      afa: AFA_CONFIG,
      airtime: AIRTIME_CONFIG,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load catalog" },
      { status: 500 }
    );
  }
}
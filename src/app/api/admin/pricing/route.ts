import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getAdminSetting, setAdminSetting } from "@/lib/adminDb";
import { listWholesaleBundles } from "@/lib/bundleServer";
import { DATA_PACKAGES } from "@/lib/catalog";
import { logAuditEvent } from "@/lib/db";
import { getEnv, getFulfillmentMode } from "@/lib/env";
import { assertPriceAboveWholesale, getWholesaleCostGhs } from "@/lib/pricing";
import { sendBelowCostBlockedTelegramAlert } from "@/lib/telegram";

export const dynamic = "force-dynamic";

interface PricingOverrides {
  retail: Record<string, number>;
  agent: Record<string, number>;
}

type WholesaleSource = "provider" | "cached" | "fallback";

async function resolveProviderWholesale(env: ReturnType<typeof getEnv>): Promise<{
  livePrices: Record<string, number>;
  cachedPrices: Record<string, number>;
  apiTier: string | null;
  liveCount: number;
}> {
  const cachedPrices =
    (await getAdminSetting<Record<string, number>>("provider_wholesale_cache")) || {};
  const livePrices: Record<string, number> = {};
  let apiTier: string | null = null;

  if (getFulfillmentMode(env) === "API" && env.BUNDLE_SERVER_API_KEY) {
    try {
      const res = await listWholesaleBundles(env);
      if (res.ok) {
        const items = res.data.bundles || res.data.data || [];
        for (const item of items) {
          const code = String(item.bundle_code || "").trim();
          const rawPrice = Number(
            item.wholesale_price_ghs ?? item.standard_price_ghs ?? item.price_ghs ?? 0
          );
          if (!apiTier && typeof item.api_tier === "string") {
            apiTier = item.api_tier;
          }
          if (code && item.is_priced !== false && Number.isFinite(rawPrice) && rawPrice > 0) {
            livePrices[code] = Number(rawPrice.toFixed(2));
          }
        }
        if (Object.keys(livePrices).length > 0) {
          const mergedCache = { ...cachedPrices, ...livePrices };
          await setAdminSetting("provider_wholesale_cache", mergedCache).catch(() => {});
        }
      }
    } catch {
      // Fall back to cached or default table if supplier API is unreachable
    }
  }

  return {
    livePrices,
    cachedPrices,
    apiTier,
    liveCount: Object.keys(livePrices).length,
  };
}

export async function GET(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const [saved, provider] = await Promise.all([
      getAdminSetting<PricingOverrides>("pricing_overrides"),
      resolveProviderWholesale(env),
    ]);

    const rows = DATA_PACKAGES.map((pkg) => {
      let wholesaleGhs = getWholesaleCostGhs(pkg.bundleCode);
      let wholesaleSource: WholesaleSource = "fallback";

      if (provider.livePrices[pkg.bundleCode] !== undefined) {
        wholesaleGhs = provider.livePrices[pkg.bundleCode];
        wholesaleSource = "provider";
      } else if (provider.cachedPrices[pkg.bundleCode] !== undefined) {
        wholesaleGhs = provider.cachedPrices[pkg.bundleCode];
        wholesaleSource = "cached";
      }

      return {
        bundleCode: pkg.bundleCode,
        network: pkg.network,
        name: pkg.name,
        wholesaleGhs,
        wholesaleSource,
        retailGhs: saved?.retail?.[pkg.bundleCode] ?? pkg.priceGhs,
        agentGhs: saved?.agent?.[pkg.bundleCode] ?? pkg.agentPriceGhs,
      };
    });

    return NextResponse.json({
      packages: rows,
      liveProviderCount: provider.liveCount,
      apiTier: provider.apiTier,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load pricing" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as {
      retail?: Record<string, number>;
      agent?: Record<string, number>;
    };

    const provider = await resolveProviderWholesale(env);
    const retail: Record<string, number> = {};
    const agent: Record<string, number> = {};

    for (const pkg of DATA_PACKAGES) {
      const wholesale =
        provider.livePrices[pkg.bundleCode] ??
        provider.cachedPrices[pkg.bundleCode] ??
        getWholesaleCostGhs(pkg.bundleCode);
      const r = Number(body.retail?.[pkg.bundleCode] ?? pkg.priceGhs);
      const a = Number(body.agent?.[pkg.bundleCode] ?? pkg.agentPriceGhs);
      try {
        assertPriceAboveWholesale(r, wholesale, `${pkg.name} Retail`);
        assertPriceAboveWholesale(a, wholesale, `${pkg.name} Agent`);
      } catch (err) {
        await sendBelowCostBlockedTelegramAlert({
          context: `${pkg.name} (${pkg.bundleCode})`,
          attemptedGhs: Math.min(r, a),
          wholesaleGhs: wholesale,
        }).catch(() => {});
        throw err;
      }
      retail[pkg.bundleCode] = Number(r.toFixed(2));
      agent[pkg.bundleCode] = Number(a.toFixed(2));
    }

    await setAdminSetting("pricing_overrides", { retail, agent });
    await logAuditEvent({
      actor: "ADMIN",
      action: "PRICING_UPDATED",
      details: `Updated retail & agent base prices for ${DATA_PACKAGES.length} packages`,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save pricing" },
      { status: 400 }
    );
  }
}
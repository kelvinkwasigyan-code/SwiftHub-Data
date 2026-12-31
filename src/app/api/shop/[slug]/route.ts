import { NextResponse } from "next/server";
import { DATA_PACKAGES } from "@/lib/catalog";
import { getNetworkLocks, getUserByStoreSlug } from "@/lib/db";
import { getEnv, getPaystackFeePercent } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const agent = await getUserByStoreSlug(slug);
    if (!agent || agent.is_suspended) {
      return NextResponse.json({ error: "Storefront not found." }, { status: 404 });
    }
    if (!agent.storefront_unlocked) {
      return NextResponse.json(
        { error: "This agent storefront is not activated yet.", locked: true },
        { status: 403 }
      );
    }

    let dealerMap: Record<string, number> = {};
    let sellingMap: Record<string, number> = {};
    try {
      if (agent.custom_dealer_prices_json) {
        dealerMap = JSON.parse(agent.custom_dealer_prices_json) as Record<string, number>;
      }
      if (agent.custom_selling_prices_json) {
        sellingMap = JSON.parse(agent.custom_selling_prices_json) as Record<string, number>;
      }
    } catch {
      // ignore invalid json
    }

    const packages = DATA_PACKAGES.map((pkg) => {
      const base =
        typeof dealerMap[pkg.bundleCode] === "number" && dealerMap[pkg.bundleCode] > 0
          ? dealerMap[pkg.bundleCode]
          : pkg.agentPriceGhs;
      const customSell = sellingMap[pkg.bundleCode];
      const sellingPrice =
        typeof customSell === "number" && customSell >= base
          ? customSell
          : pkg.priceGhs;

      return {
        code: pkg.code,
        bundleCode: pkg.bundleCode,
        network: pkg.network,
        label: pkg.label,
        name: pkg.name,
        volume: pkg.volume,
        validity: pkg.validity,
        priceGhs: sellingPrice,
      };
    });

    const networkLocks = await getNetworkLocks();
    return NextResponse.json({
      store: {
        slug: agent.store_slug,
        name: agent.store_name || `${agent.full_name} Data`,
        logoUrl: agent.store_logo_url,
        accentColor: agent.store_accent_color || "#FFCC00",
        whatsappPhone: agent.phone,
      },
      paystackFeePercent: getPaystackFeePercent(getEnv()),
      networkLocks,
      packages,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load storefront" },
      { status: 500 }
    );
  }
}
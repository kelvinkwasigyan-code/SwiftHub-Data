import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getAdminSetting, setAdminSetting } from "@/lib/adminDb";
import { DATA_PACKAGES } from "@/lib/catalog";
import { logAuditEvent } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { assertPriceAboveWholesale, getWholesaleCostGhs } from "@/lib/pricing";

export const dynamic = "force-dynamic";

interface PricingOverrides {
  retail: Record<string, number>;
  agent: Record<string, number>;
}

export async function GET(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const saved = await getAdminSetting<PricingOverrides>("pricing_overrides");
    const rows = DATA_PACKAGES.map((pkg) => ({
      bundleCode: pkg.bundleCode,
      network: pkg.network,
      name: pkg.name,
      wholesaleGhs: getWholesaleCostGhs(pkg.bundleCode),
      retailGhs: saved?.retail?.[pkg.bundleCode] ?? pkg.priceGhs,
      agentGhs: saved?.agent?.[pkg.bundleCode] ?? pkg.agentPriceGhs,
    }));

    return NextResponse.json({ packages: rows });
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

    const retail: Record<string, number> = {};
    const agent: Record<string, number> = {};

    for (const pkg of DATA_PACKAGES) {
      const wholesale = getWholesaleCostGhs(pkg.bundleCode);
      const r = Number(body.retail?.[pkg.bundleCode] ?? pkg.priceGhs);
      const a = Number(body.agent?.[pkg.bundleCode] ?? pkg.agentPriceGhs);
      assertPriceAboveWholesale(r, wholesale, `${pkg.name} Retail`);
      assertPriceAboveWholesale(a, wholesale, `${pkg.name} Agent`);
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
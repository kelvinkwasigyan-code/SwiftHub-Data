import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { listWholesaleBundles } from "@/lib/bundleServer";
import { getEnv, getFulfillmentMode } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const mode = getFulfillmentMode(env);
    if (mode !== "API" || !env.BUNDLE_SERVER_API_KEY) {
      return NextResponse.json({
        mode,
        bundles: [],
        note: "Live supplier catalog is only fetched when FULFILLMENT_MODE=API and BUNDLE_SERVER_API_KEY is set.",
      });
    }

    const res = await listWholesaleBundles(env);
    if (!res.ok) {
      return NextResponse.json(
        { error: `Bundle Server returned HTTP ${res.status}`, bundles: [] },
        { status: res.status }
      );
    }

    const bundles = res.data.bundles || res.data.data || [];
    return NextResponse.json({ mode, bundles });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load supplier bundles" },
      { status: 500 }
    );
  }
}
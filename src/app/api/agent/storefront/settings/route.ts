import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import { DATA_PACKAGES, normalizeGhanaPhone } from "@/lib/catalog";
import { getUserById, sanitizeStoreLogo, updateUserFields } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await getUserById(session.userId);
    if (!user) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    const body = (await req.json()) as {
      store_name?: string;
      store_logo_url?: string;
      store_accent_color?: string;
      phone?: string;
      customSellingPrices?: Record<string, number>;
    };

    const updates: Record<string, unknown> = {};
    if (body.store_name?.trim()) {
      updates.store_name = body.store_name.trim().slice(0, 60);
    }
    if (body.store_logo_url !== undefined) {
      updates.store_logo_url = sanitizeStoreLogo(body.store_logo_url);
    }
    if (body.store_accent_color && /^#[0-9A-Fa-f]{6}$/.test(body.store_accent_color)) {
      updates.store_accent_color = body.store_accent_color;
    }
    if (body.phone?.trim()) {
      const normalized = normalizeGhanaPhone(body.phone);
      if (!normalized) {
        return NextResponse.json(
          { error: "Enter a valid 10-digit Ghana WhatsApp number." },
          { status: 400 }
        );
      }
      updates.phone = normalized;
    }

    if (body.customSellingPrices) {
      let dealerMap: Record<string, number> = {};
      if (user.custom_dealer_prices_json) {
        try {
          dealerMap = JSON.parse(user.custom_dealer_prices_json) as Record<string, number>;
        } catch {
          dealerMap = {};
        }
      }

      const validated: Record<string, number> = {};
      for (const [bundleCode, rawPrice] of Object.entries(body.customSellingPrices)) {
        const pkg = DATA_PACKAGES.find((p) => p.bundleCode === bundleCode);
        if (!pkg) continue;
        const basePrice =
          typeof dealerMap[bundleCode] === "number" && dealerMap[bundleCode] > 0
            ? dealerMap[bundleCode]
            : pkg.agentPriceGhs;

        const price = Number(rawPrice);
        if (!Number.isFinite(price) || price < basePrice) {
          return NextResponse.json(
            {
              error: `Selling price for ${pkg.name} (GHS ${price.toFixed(2)}) cannot be below your Agent Base Price (GHS ${basePrice.toFixed(2)}).`,
            },
            { status: 400 }
          );
        }
        validated[bundleCode] = Number(price.toFixed(2));
      }
      updates.custom_selling_prices_json = JSON.stringify(validated);
    }

    const updated = await updateUserFields(user.id, updates);
    return NextResponse.json({
      ok: true,
      store_name: updated.store_name,
      store_logo_url: updated.store_logo_url,
      store_accent_color: updated.store_accent_color,
      phone: updated.phone,
      custom_selling_prices_json: updated.custom_selling_prices_json,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save settings" },
      { status: 500 }
    );
  }
}
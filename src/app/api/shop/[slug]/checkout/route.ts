import { NextResponse } from "next/server";
import { alertAdmin } from "@/lib/alerts";
import {
  findDataPackage,
  normalizeGhanaPhone,
  toPesewas,
} from "@/lib/catalog";
import {
  createOrder,
  generateOrderId,
  getNetworkLock,
  getOrderByIdempotencyKey,
  getUserByStoreSlug,
} from "@/lib/db";
import { getAppUrl, getEnv, getPaystackFeePercent } from "@/lib/env";
import { initializePaystackTransaction } from "@/lib/paystack";
import { calculateCheckoutBreakdown } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const agent = await getUserByStoreSlug(slug);
    if (!agent || agent.is_suspended || !agent.storefront_unlocked) {
      return NextResponse.json(
        { error: "Storefront is unavailable." },
        { status: 404 }
      );
    }

    const body = (await req.json()) as {
      bundleCode?: string;
      recipientPhone?: string;
      customerEmail?: string;
      idempotencyKey?: string;
    };

    const idempotencyKey = (
      req.headers.get("idempotency-key") ||
      body.idempotencyKey ||
      ""
    ).trim();

    if (idempotencyKey) {
      const existing = await getOrderByIdempotencyKey(idempotencyKey);
      if (existing) {
        return NextResponse.json({
          orderId: existing.id,
          reference: existing.id,
          idempotentReplay: true,
        });
      }
    }

    const pkg = findDataPackage(body.bundleCode || "");
    if (!pkg) {
      return NextResponse.json({ error: "Package not found." }, { status: 400 });
    }

    const phone = normalizeGhanaPhone(body.recipientPhone || "");
    if (!phone) {
      return NextResponse.json(
        { error: "Enter a valid 10-digit Ghana recipient phone number." },
        { status: 400 }
      );
    }

    const email = (body.customerEmail || "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Enter a valid email address for your receipt." },
        { status: 400 }
      );
    }

    const lock = await getNetworkLock(pkg.network);
    if (lock?.is_locked) {
      return NextResponse.json(
        {
          error:
            lock.maintenance_message ||
            `${pkg.network} is temporarily locked for maintenance.`,
        },
        { status: 503 }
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
      // ignore
    }

    const agentBaseGhs =
      typeof dealerMap[pkg.bundleCode] === "number" && dealerMap[pkg.bundleCode] > 0
        ? dealerMap[pkg.bundleCode]
        : pkg.agentPriceGhs;
    const customSell = sellingMap[pkg.bundleCode];
    const sellingGhs =
      typeof customSell === "number" && customSell >= agentBaseGhs
        ? customSell
        : pkg.priceGhs;

    const subtotalPesewas = toPesewas(sellingGhs);
    const basePesewas = toPesewas(agentBaseGhs);
    const agentProfitPesewas = Math.max(0, subtotalPesewas - basePesewas);

    const env = getEnv();
    if (!env.PAYSTACK_SECRET_KEY) {
      return NextResponse.json(
        { error: "PAYSTACK_SECRET_KEY is not configured." },
        { status: 500 }
      );
    }

    const breakdown = calculateCheckoutBreakdown(
      subtotalPesewas,
      getPaystackFeePercent(env),
      "PAYSTACK"
    );

    const orderId = generateOrderId();
    await createOrder({
      id: orderId,
      agent_id: agent.id,
      store_slug: agent.store_slug,
      agent_profit_pesewas: agentProfitPesewas,
      price_tier: "RETAIL",
      service_type: "DATA",
      network: pkg.network,
      bundle_code: pkg.bundleCode,
      package_name: `${pkg.name} (90-Day)`,
      quantity: 1,
      recipient_phone: phone,
      customer_email: email,
      subtotal_pesewas: breakdown.subtotalPesewas,
      fee_pesewas: breakdown.feePesewas,
      amount_pesewas: breakdown.totalPesewas,
      payment_method: "PAYSTACK",
      idempotency_key: idempotencyKey || orderId,
      supplier_provider: "BUNDLESERVER",
    });

    const appUrl = getAppUrl(env);
    const paystack = await initializePaystackTransaction(env.PAYSTACK_SECRET_KEY, {
      email,
      amountPesewas: breakdown.totalPesewas,
      reference: orderId,
      callbackUrl: `${appUrl}/shop/${encodeURIComponent(slug)}?reference=${encodeURIComponent(orderId)}`,
      metadata: {
        order_id: orderId,
        store_slug: slug,
        agent_id: agent.id,
      },
    });

    await alertAdmin(
      env,
      "New Storefront Checkout",
      `Store /shop/${slug}: ${pkg.name} for ${phone} (GHS ${sellingGhs.toFixed(2)})`
    );

    return NextResponse.json({
      orderId,
      authorization_url: paystack.data?.authorization_url,
      breakdown,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Storefront checkout failed" },
      { status: 500 }
    );
  }
}
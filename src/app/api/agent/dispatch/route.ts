import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import {
  findDataPackage,
  normalizeGhanaPhone,
  toPesewas,
  type NetworkCode,
} from "@/lib/catalog";
import {
  claimOrderForProcessing,
  createOrder,
  debitUserWalletAtomic,
  generateOrderId,
  getNetworkLock,
  getOrderByIdempotencyKey,
  getUserById,
} from "@/lib/db";
import { getEnv } from "@/lib/env";
import { fulfillOrder } from "@/lib/fulfillment";
import { checkRateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = checkRateLimit(`agent-dispatch:${session.userId}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Rate limit exceeded. Please slow down." },
        { status: 429 }
      );
    }

    const user = await getUserById(session.userId);
    if (!user || user.is_suspended) {
      return NextResponse.json({ error: "Account unavailable." }, { status: 403 });
    }

    const body = (await req.json()) as {
      network?: NetworkCode;
      bundleCode?: string;
      recipientPhone?: string;
      customerName?: string;
      idempotencyKey?: string;
    };

    const idempotencyKey = (
      req.headers.get("idempotency-key") ||
      body.idempotencyKey ||
      ""
    ).trim();

    if (idempotencyKey) {
      const existing = await getOrderByIdempotencyKey(idempotencyKey);
      if (existing && existing.user_id === user.id) {
        return NextResponse.json({
          orderId: existing.id,
          status: existing.status,
          idempotentReplay: true,
        });
      }
    }

    const pkg = findDataPackage(body.bundleCode || "");
    if (!pkg) {
      return NextResponse.json({ error: "Selected package not found." }, { status: 400 });
    }

    const phone = normalizeGhanaPhone(body.recipientPhone || "");
    if (!phone) {
      return NextResponse.json(
        { error: "Enter a valid 10-digit Ghana recipient phone number." },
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

    // Apply per-agent custom dealer price if configured, otherwise standard agentPriceGhs
    let dealerPriceGhs = pkg.agentPriceGhs;
    if (user.custom_dealer_prices_json) {
      try {
        const customMap = JSON.parse(user.custom_dealer_prices_json) as Record<string, number>;
        if (typeof customMap[pkg.bundleCode] === "number" && customMap[pkg.bundleCode] > 0) {
          dealerPriceGhs = customMap[pkg.bundleCode];
        }
      } catch {
        // ignore invalid json
      }
    }

    const costPesewas = toPesewas(dealerPriceGhs);
    const orderId = generateOrderId();

    // Debit Stock Wallet atomically BEFORE calling upstream supplier
    const debited = await debitUserWalletAtomic(
      user.id,
      costPesewas,
      orderId,
      `Single dispatch ${orderId}: ${pkg.name} to ${phone}`
    );
    if (!debited) {
      return NextResponse.json(
        { error: "Insufficient Stock Wallet balance. Please deposit funds first." },
        { status: 402 }
      );
    }

    const order = await createOrder({
      id: orderId,
      user_id: user.id,
      price_tier: "AGENT",
      service_type: "DATA",
      network: pkg.network,
      bundle_code: pkg.bundleCode,
      package_name: body.customerName?.trim()
        ? `${pkg.name} (${body.customerName.trim()})`
        : pkg.name,
      quantity: 1,
      recipient_phone: phone,
      customer_email: user.email,
      subtotal_pesewas: costPesewas,
      fee_pesewas: 0,
      amount_pesewas: costPesewas,
      payment_method: "WALLET",
      idempotency_key: idempotencyKey || orderId,
      supplier_provider: "BUNDLESERVER",
    });

    const claimed = await claimOrderForProcessing(orderId, `WALLET-${orderId}`);
    if (claimed) {
      await fulfillOrder(getEnv(), order);
    }

    return NextResponse.json({
      ok: true,
      orderId,
      costPesewas,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Dispatch failed" },
      { status: 500 }
    );
  }
}
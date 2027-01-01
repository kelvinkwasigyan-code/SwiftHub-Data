import { NextResponse } from "next/server";
import { getAdminSetting } from "@/lib/adminDb";
import { getSessionFromCookies } from "@/lib/auth";
import {
  AFA_CONFIG,
  AIRTIME_CONFIG,
  MARKUP_GHS,
  SIMULATED_CHECKERS,
  SIMULATED_SUBSCRIPTIONS,
  findDataPackage,
  normalizeGhanaPhone,
  toPesewas,
  type NetworkCode,
  type PriceTier,
  type ServiceType,
} from "@/lib/catalog";
import { listCheckers, listSubscriptions } from "@/lib/bundleServer";
import {
  claimOrderForProcessing,
  createOrder,
  debitUserWalletAtomic,
  generateOrderId,
  getNetworkLock,
  getOrderByIdempotencyKey,
  getUserById,
} from "@/lib/db";
import {
  getAppUrl,
  getEnv,
  getFulfillmentMode,
  getPaystackFeePercent,
} from "@/lib/env";
import { fulfillOrder } from "@/lib/fulfillment";
import { initializePaystackTransaction } from "@/lib/paystack";
import { calculateCheckoutBreakdown } from "@/lib/pricing";

export const dynamic = "force-dynamic";

interface CheckoutBody {
  serviceType: ServiceType;
  bundleCode?: string;
  network?: NetworkCode;
  recipientPhone?: string;
  customerName?: string;
  customerEmail?: string;
  quantity?: number;
  airtimeAmountGhs?: number;
  smartcardNumber?: string;
  paymentMethod?: "PAYSTACK" | "WALLET";
  referralCode?: string;
  idempotencyKey?: string;
  afaDetails?: {
    full_name?: string;
    id_number?: string;
    dob?: string;
    region?: string;
    town?: string;
    occupation?: string;
  };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as CheckoutBody;
    const env = getEnv();
    const mode = getFulfillmentMode(env);

    const idempotencyKey = (
      req.headers.get("idempotency-key") ||
      body.idempotencyKey ||
      ""
    ).trim();

    if (idempotencyKey) {
      const existingOrder = await getOrderByIdempotencyKey(idempotencyKey);
      if (existingOrder) {
        return NextResponse.json({
          orderId: existingOrder.id,
          reference: existingOrder.id,
          idempotentReplay: true,
          paidWithWallet: existingOrder.payment_method === "WALLET",
          subtotalPesewas: existingOrder.subtotal_pesewas,
          feePesewas: existingOrder.fee_pesewas,
          amountPesewas: existingOrder.amount_pesewas,
        });
      }
    }

    const lockTarget = body.network || body.serviceType;
    if (lockTarget) {
      const lock = await getNetworkLock(lockTarget);
      if (lock?.is_locked) {
        return NextResponse.json(
          {
            error:
              lock.maintenance_message ||
              `${lockTarget} is temporarily locked for maintenance. Please try again later.`,
          },
          { status: 503 }
        );
      }
    }

    const session = await getSessionFromCookies();
    const user = session ? await getUserById(session.userId) : null;
    const priceTier: PriceTier = user ? "AGENT" : "RETAIL";
    const paymentMethod: "PAYSTACK" | "WALLET" =
      body.paymentMethod === "WALLET" ? "WALLET" : "PAYSTACK";

    if (paymentMethod === "WALLET" && !user) {
      return NextResponse.json(
        { error: "Please sign in as an Agent to pay from your wallet." },
        { status: 401 }
      );
    }

    const rawName = (body.customerName || user?.full_name || "").trim();
    const rawEmail = (body.customerEmail || user?.email || "").trim().toLowerCase();
    const cleanPhoneSlug = (body.recipientPhone || "").replace(/\D/g, "") || "customer";
    const email =
      rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
        ? rawEmail
        : `${cleanPhoneSlug}@guest.swifthubdata.com`;

    if (!rawName && !rawEmail) {
      return NextResponse.json(
        { error: "Please enter your name to continue." },
        { status: 400 }
      );
    }

    let subtotalPesewas = 0;
    let packageName = "";
    let bundleCode = body.bundleCode || "";
    let network: NetworkCode | null = body.network ?? null;
    let quantity = 1;
    let recipientPhone: string | null = null;
    let afaDetailsJson: string | null = null;

    if (body.serviceType === "DATA") {
      const pkg = findDataPackage(bundleCode);
      if (!pkg) {
        return NextResponse.json(
          { error: "Selected data package not found." },
          { status: 400 }
        );
      }
      const phone = normalizeGhanaPhone(body.recipientPhone || "");
      if (!phone) {
        return NextResponse.json(
          { error: "Enter a valid 10-digit Ghanaian recipient phone number." },
          { status: 400 }
        );
      }
      recipientPhone = phone;
      network = pkg.network;
      bundleCode = pkg.bundleCode;
      packageName = `${pkg.name} (90-Day)`;
      const pricingOverrides = await getAdminSetting<{
        retail?: Record<string, number>;
        agent?: Record<string, number>;
      }>("pricing_overrides");
      const retailPrice =
        pricingOverrides?.retail?.[pkg.bundleCode] !== undefined
          ? Number(pricingOverrides.retail[pkg.bundleCode])
          : pkg.priceGhs;
      const agentPrice =
        pricingOverrides?.agent?.[pkg.bundleCode] !== undefined
          ? Number(pricingOverrides.agent[pkg.bundleCode])
          : pkg.agentPriceGhs;
      const unitPrice = priceTier === "AGENT" ? agentPrice : retailPrice;
      subtotalPesewas = toPesewas(unitPrice);
    } else if (body.serviceType === "AIRTIME") {
      const phone = normalizeGhanaPhone(body.recipientPhone || "");
      if (!phone) {
        return NextResponse.json(
          { error: "Enter a valid 10-digit Ghanaian phone number for airtime." },
          { status: 400 }
        );
      }
      const airtimeGhs = Number(body.airtimeAmountGhs ?? 0);
      if (
        !Number.isFinite(airtimeGhs) ||
        airtimeGhs < AIRTIME_CONFIG.minGhs ||
        airtimeGhs > AIRTIME_CONFIG.maxGhs
      ) {
        return NextResponse.json(
          {
            error: `Airtime amount must be between GHS ${AIRTIME_CONFIG.minGhs} and GHS ${AIRTIME_CONFIG.maxGhs}.`,
          },
          { status: 400 }
        );
      }
      if (!network) {
        return NextResponse.json(
          { error: "Select a telecom network for airtime." },
          { status: 400 }
        );
      }
      recipientPhone = phone;
      bundleCode = `AIRTIME-${network}`;
      packageName = `${network} Airtime (GHS ${airtimeGhs.toFixed(2)})`;
      const effectiveGhs =
        priceTier === "AGENT"
          ? airtimeGhs * (1 - AIRTIME_CONFIG.agentDiscountPercent / 100)
          : airtimeGhs;
      subtotalPesewas = toPesewas(effectiveGhs);
    } else if (body.serviceType === "CHECKER") {
      const qty = Number(body.quantity ?? 1);
      if (!Number.isInteger(qty) || qty < 1 || qty > 10) {
        return NextResponse.json(
          { error: "Checker quantity must be between 1 and 10." },
          { status: 400 }
        );
      }
      quantity = qty;
      if (body.recipientPhone) {
        const phone = normalizeGhanaPhone(body.recipientPhone);
        if (!phone) {
          return NextResponse.json(
            { error: "Enter a valid 10-digit Ghanaian phone number." },
            { status: 400 }
          );
        }
        recipientPhone = phone;
      }

      let checker = SIMULATED_CHECKERS.find((c) => c.code === bundleCode);
      if (mode === "API" && env.BUNDLE_SERVER_API_KEY) {
        try {
          const chkRes = await listCheckers(env);
          const rawCheckers = chkRes.data.checkers || chkRes.data.data || [];
          const found = rawCheckers.find(
            (item) => String(item.code || item.checker_type || item.id) === bundleCode
          );
          if (found) {
            const wholesale = Number(found.price ?? found.wholesale_price ?? 15);
            const retail = Number((wholesale + MARKUP_GHS.CHECKER).toFixed(2));
            checker = {
              code: bundleCode,
              name: String(found.name || `${bundleCode} Result Checker`),
              description: String(found.description || ""),
              priceGhs: retail,
              agentPriceGhs: Number((retail * 0.92).toFixed(2)),
            };
          }
        } catch {
          // Use fallback
        }
      }

      if (!checker) {
        return NextResponse.json(
          { error: "Selected result checker not found." },
          { status: 400 }
        );
      }

      const unitPrice =
        priceTier === "AGENT" ? checker.agentPriceGhs : checker.priceGhs;
      packageName = `${checker.name} (x${quantity})`;
      subtotalPesewas = toPesewas(unitPrice * quantity);
    } else if (body.serviceType === "SUBSCRIPTION") {
      // Flip to false once Bundle Server API key has SUBSCRIPTIONS scope enabled
      const tvOutOfStock = true;
      if (tvOutOfStock) {
        return NextResponse.json(
          { error: "TV subscriptions are temporarily out of stock. Please check back shortly." },
          { status: 400 }
        );
      }
      let sub = SIMULATED_SUBSCRIPTIONS.find((s) => s.id === bundleCode);
      if (mode === "API" && env.BUNDLE_SERVER_API_KEY) {
        try {
          const subRes = await listSubscriptions(env);
          const rawSubs =
            subRes.data.subscriptions || subRes.data.products || subRes.data.data || [];
          const found = rawSubs.find(
            (item) => String(item.id || item.product_id) === bundleCode
          );
          if (found) {
            const wholesale = Number(found.price ?? found.wholesale_price ?? 25);
            const retail = Number((wholesale + MARKUP_GHS.SUBSCRIPTION).toFixed(2));
            sub = {
              id: bundleCode,
              provider: "DStv",
              name: String(found.name || found.title || "TV Subscription"),
              duration: String(found.duration || "30 Days"),
              description: String(found.description || ""),
              priceGhs: retail,
              agentPriceGhs: Number((retail * 0.95).toFixed(2)),
            };
          }
        } catch {
          // Use fallback
        }
      }

      if (!sub) {
        return NextResponse.json(
          { error: "Selected TV subscription product not found." },
          { status: 400 }
        );
      }
      if (body.recipientPhone) {
        const phone = normalizeGhanaPhone(body.recipientPhone);
        if (phone) recipientPhone = phone;
      }
      const smartcard = body.smartcardNumber?.trim();
      packageName = smartcard ? `${sub.name} (IUC: ${smartcard})` : sub.name;
      const unitPrice = priceTier === "AGENT" ? sub.agentPriceGhs : sub.priceGhs;
      subtotalPesewas = toPesewas(unitPrice);
    } else if (body.serviceType === "AFA") {
      const phone = normalizeGhanaPhone(body.recipientPhone || "");
      if (!phone) {
        return NextResponse.json(
          { error: "Enter a valid 10-digit MTN phone number for AFA registration." },
          { status: 400 }
        );
      }
      const d = body.afaDetails;
      if (
        !d?.full_name?.trim() ||
        !d?.id_number?.trim() ||
        !d?.dob?.trim() ||
        !d?.town?.trim() ||
        !d?.occupation?.trim()
      ) {
        return NextResponse.json(
          { error: "All MTN AFA registration fields are required." },
          { status: 400 }
        );
      }

      recipientPhone = phone;
      network = "MTN";
      bundleCode = AFA_CONFIG.bundleCode;
      packageName = AFA_CONFIG.name;
      const unitPrice =
        priceTier === "AGENT" ? AFA_CONFIG.agentPriceGhs : AFA_CONFIG.priceGhs;
      subtotalPesewas = toPesewas(unitPrice);
      afaDetailsJson = JSON.stringify({
        full_name: d.full_name.trim(),
        id_number: d.id_number.trim().toUpperCase(),
        dob: d.dob.trim(),
        region: (d.region || "Ghana").trim(),
        town: d.town.trim(),
        occupation: d.occupation.trim(),
      });
    } else {
      return NextResponse.json({ error: "Invalid serviceType." }, { status: 400 });
    }

    const breakdown = calculateCheckoutBreakdown(
      subtotalPesewas,
      getPaystackFeePercent(env),
      paymentMethod
    );

    const orderId = generateOrderId();
    const order = await createOrder({
      id: orderId,
      user_id: user?.id ?? null,
      price_tier: priceTier,
      service_type: body.serviceType,
      network,
      bundle_code: bundleCode,
      package_name: packageName,
      quantity,
      recipient_phone: recipientPhone,
      customer_email: email,
      subtotal_pesewas: breakdown.subtotalPesewas,
      fee_pesewas: breakdown.feePesewas,
      amount_pesewas: breakdown.totalPesewas,
      payment_method: paymentMethod,
      referral_code: body.referralCode || user?.referral_code || null,
      idempotency_key: idempotencyKey || orderId,
      supplier_provider: "BUNDLESERVER",
      afa_details_json: afaDetailsJson,
    });

    if (paymentMethod === "WALLET" && user) {
      const debited = await debitUserWalletAtomic(
        user.id,
        breakdown.totalPesewas,
        orderId,
        `Order ${orderId}: ${packageName}`
      );
      if (!debited) {
        return NextResponse.json(
          { error: "Insufficient Agent Wallet balance. Please top up or pay with Paystack." },
          { status: 402 }
        );
      }

      const claimed = await claimOrderForProcessing(orderId, `WALLET-${orderId}`);
      if (claimed) {
        await fulfillOrder(env, order);
      }

      return NextResponse.json({
        orderId,
        reference: orderId,
        paidWithWallet: true,
        subtotalPesewas: breakdown.subtotalPesewas,
        feePesewas: 0,
        amountPesewas: breakdown.totalPesewas,
      });
    }

    if (!env.PAYSTACK_SECRET_KEY) {
      return NextResponse.json(
        { error: "PAYSTACK_SECRET_KEY is not configured on the server." },
        { status: 500 }
      );
    }

    const appUrl = getAppUrl(env);
    const paystack = await initializePaystackTransaction(env.PAYSTACK_SECRET_KEY, {
      email,
      amountPesewas: breakdown.totalPesewas,
      reference: orderId,
      callbackUrl: `${appUrl}/?reference=${encodeURIComponent(orderId)}`,
      metadata: {
        order_id: orderId,
        service_type: body.serviceType,
        bundle_code: bundleCode,
        price_tier: priceTier,
      },
    });

    return NextResponse.json({
      orderId,
      reference: orderId,
      authorization_url: paystack.data?.authorization_url,
      access_code: paystack.data?.access_code,
      subtotalPesewas: breakdown.subtotalPesewas,
      feePesewas: breakdown.feePesewas,
      amountPesewas: breakdown.totalPesewas,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Checkout failed" },
      { status: 500 }
    );
  }
}
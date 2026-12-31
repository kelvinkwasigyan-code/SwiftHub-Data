import { NextResponse } from "next/server";
import {
  AFA_CONFIG,
  MARKUP_GHS,
  SIMULATED_CHECKERS,
  SIMULATED_SUBSCRIPTIONS,
  findDataPackage,
  normalizeGhanaPhone,
  toPesewas,
  type NetworkCode,
  type ServiceType,
} from "@/lib/catalog";
import { listCheckers, listSubscriptions } from "@/lib/bundleServer";
import {
  claimOrderForProcessing,
  createOrder,
  generateOrderId,
  getNetworkLock,
  getOrderById,
  getOrderByIdempotencyKey,
} from "@/lib/db";
import { getEnv, getFulfillmentMode } from "@/lib/env";
import { fulfillOrder } from "@/lib/fulfillment";
import { getWalletSessionFromCookies } from "@/lib/walletAuth";
import {
  debitCustomerWalletAtomic,
  getWalletByPhone,
  listCustomerTransactions,
  sanitizeWalletProfile,
} from "@/lib/walletDb";

export const dynamic = "force-dynamic";

interface SpendBody {
  serviceType: ServiceType;
  bundleCode?: string;
  network?: NetworkCode;
  recipientPhone?: string;
  customerEmail?: string;
  quantity?: number;
  smartcardNumber?: string;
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
    const session = await getWalletSessionFromCookies();
    if (!session) {
      return NextResponse.json(
        { error: "Please sign in to your Customer Wallet to pay with wallet." },
        { status: 401 }
      );
    }

    const wallet = await getWalletByPhone(session.phoneNumber);
    if (!wallet) {
      return NextResponse.json({ error: "Wallet not found." }, { status: 404 });
    }

    const body = (await req.json()) as SpendBody;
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
          status: existingOrder.status,
          idempotentReplay: true,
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
              `${lockTarget} is temporarily locked for maintenance.`,
          },
          { status: 503 }
        );
      }
    }

    const email = (body.customerEmail || wallet.email || `${wallet.phone_number}@wallet.swifthubdata.com`)
      .trim()
      .toLowerCase();

    let packageName = "";
    let bundleCode: string | null = null;
    let network: NetworkCode | null = null;
    let recipientPhone: string | null = null;
    let quantity = 1;
    let subtotalPesewas = 0;
    let afaDetailsJson: string | null = null;

    if (body.serviceType === "DATA") {
      if (!body.network || !body.bundleCode) {
        return NextResponse.json({ error: "Select a network and package." }, { status: 400 });
      }
      const pkg = findDataPackage(body.bundleCode);
      if (!pkg || pkg.network !== body.network) {
        return NextResponse.json({ error: "Package not found." }, { status: 404 });
      }
      const normalized = normalizeGhanaPhone(body.recipientPhone || "");
      if (!normalized) {
        return NextResponse.json(
          { error: "Enter a valid 10-digit Ghana recipient phone number." },
          { status: 400 }
        );
      }
      network = pkg.network;
      bundleCode = pkg.bundleCode;
      packageName = `${pkg.network} ${pkg.volume} (${pkg.validity})`;
      recipientPhone = normalized;
      subtotalPesewas = toPesewas(pkg.priceGhs);
    } else if (body.serviceType === "CHECKER") {
      quantity = Math.min(10, Math.max(1, Number(body.quantity || 1)));
      const normalized = normalizeGhanaPhone(body.recipientPhone || wallet.phone_number);
      if (!normalized) {
        return NextResponse.json({ error: "Invalid phone number." }, { status: 400 });
      }
      let unitPriceGhs = 0;
      let checkerName = "";
      if (mode === "API" && env.BUNDLE_SERVER_API_KEY) {
        const res = await listCheckers(env);
        const items = res.data?.checkers || res.data?.data || [];
        const found = items.find(
          (c) => String(c.checker_type || c.code || "") === body.bundleCode
        );
        if (!found) {
          return NextResponse.json({ error: "Checker not found." }, { status: 404 });
        }
        unitPriceGhs = Number(found.price ?? found.unit_price ?? 0) + MARKUP_GHS.CHECKER;
        checkerName = String(found.name || body.bundleCode);
      } else {
        const found = SIMULATED_CHECKERS.find((c) => c.code === body.bundleCode);
        if (!found) {
          return NextResponse.json({ error: "Checker not found." }, { status: 404 });
        }
        unitPriceGhs = found.priceGhs;
        checkerName = found.name;
      }
      bundleCode = body.bundleCode || "WASSCE";
      packageName = `${checkerName} x${quantity}`;
      recipientPhone = normalized;
      subtotalPesewas = toPesewas(unitPriceGhs * quantity);
    } else if (body.serviceType === "SUBSCRIPTION") {
      const normalized = normalizeGhanaPhone(body.recipientPhone || wallet.phone_number);
      if (!normalized) {
        return NextResponse.json({ error: "Invalid phone number." }, { status: 400 });
      }
      let unitPriceGhs = 0;
      let subName = "";
      if (mode === "API" && env.BUNDLE_SERVER_API_KEY) {
        const res = await listSubscriptions(env);
        const items = res.data?.subscriptions || res.data?.products || res.data?.data || [];
        const found = items.find(
          (s) => String(s.product_id || s.id || "") === body.bundleCode
        );
        if (!found) {
          return NextResponse.json({ error: "Subscription not found." }, { status: 404 });
        }
        unitPriceGhs = Number(found.price ?? 0) + MARKUP_GHS.SUBSCRIPTION;
        subName = String(found.name || body.bundleCode);
      } else {
        const found = SIMULATED_SUBSCRIPTIONS.find((s) => s.id === body.bundleCode);
        if (!found) {
          return NextResponse.json({ error: "Subscription not found." }, { status: 404 });
        }
        unitPriceGhs = found.priceGhs;
        subName = found.name;
      }
      bundleCode = body.bundleCode || "";
      packageName = body.smartcardNumber
        ? `${subName} (${body.smartcardNumber})`
        : subName;
      recipientPhone = normalized;
      subtotalPesewas = toPesewas(unitPriceGhs);
    } else if (body.serviceType === "AFA") {
      const normalized = normalizeGhanaPhone(body.recipientPhone || "");
      if (!normalized) {
        return NextResponse.json({ error: "Enter a valid MTN phone number." }, { status: 400 });
      }
      const afa = body.afaDetails;
      if (!afa?.full_name?.trim() || !afa?.id_number?.trim() || !afa?.dob?.trim()) {
        return NextResponse.json(
          { error: "Full name, Ghana Card ID, and date of birth are required." },
          { status: 400 }
        );
      }
      network = "MTN";
      bundleCode = "MTN_AFA_REG";
      packageName = AFA_CONFIG.name;
      recipientPhone = normalized;
      subtotalPesewas = toPesewas(AFA_CONFIG.priceGhs);
      afaDetailsJson = JSON.stringify({
        full_name: afa.full_name.trim(),
        id_number: afa.id_number.trim(),
        dob: afa.dob.trim(),
        region: afa.region?.trim() || "Greater Accra",
        town: afa.town?.trim() || "Accra",
        occupation: afa.occupation?.trim() || "Self Employed",
      });
    } else {
      return NextResponse.json({ error: "Unsupported service type." }, { status: 400 });
    }

    const orderId = generateOrderId("SHD");
    const txRef = generateOrderId("TX");
    const paymentRef = `WALLET-${txRef}`;

    // Atomic debit BEFORE creating/dispatching order
    await debitCustomerWalletAtomic({
      phoneNumber: wallet.phone_number,
      reference: paymentRef,
      amountPesewas: subtotalPesewas,
      description: `1-Tap Wallet purchase: ${packageName} (${orderId})`,
    });

    const order = await createOrder({
      id: orderId,
      price_tier: "RETAIL",
      service_type: body.serviceType,
      network,
      bundle_code: bundleCode,
      package_name: packageName,
      quantity,
      recipient_phone: recipientPhone,
      customer_email: email,
      subtotal_pesewas: subtotalPesewas,
      fee_pesewas: 0,
      amount_pesewas: subtotalPesewas,
      payment_method: "WALLET",
      customer_wallet_phone: wallet.phone_number,
      wallet_tx_ref: txRef,
      referral_code: body.referralCode || null,
      idempotency_key: idempotencyKey || orderId,
      afa_details_json: afaDetailsJson,
    });

    const claimed = await claimOrderForProcessing(order.id, paymentRef);
    if (claimed) {
      await fulfillOrder(env, order);
    }

    const updatedOrder = await getOrderById(order.id);
    const updatedWallet = await getWalletByPhone(wallet.phone_number);
    const transactions = await listCustomerTransactions(wallet.phone_number, 50);

    return NextResponse.json({
      ok: true,
      orderId: order.id,
      reference: order.id,
      status: updatedOrder?.status || "PAID_PROCESSING",
      order: updatedOrder,
      wallet: updatedWallet ? sanitizeWalletProfile(updatedWallet) : null,
      transactions,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Wallet checkout failed";
    const status = message.toLowerCase().includes("insufficient") ? 402 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
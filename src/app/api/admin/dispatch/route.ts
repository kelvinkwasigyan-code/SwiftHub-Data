import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import {
  findDataPackage,
  normalizeGhanaPhone,
  toPesewas,
  type NetworkCode,
} from "@/lib/catalog";
import {
  claimOrderForProcessing,
  createOrder,
  generateOrderId,
  getOrderById,
  logAuditEvent,
} from "@/lib/db";
import { getEnv } from "@/lib/env";
import { fulfillOrder } from "@/lib/fulfillment";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as {
      network?: NetworkCode;
      bundleCode?: string;
      recipientPhone?: string;
      customerName?: string;
    };

    if (!body.network || !body.bundleCode) {
      return NextResponse.json({ error: "Select network and package." }, { status: 400 });
    }

    const pkg = findDataPackage(body.bundleCode);
    if (!pkg || pkg.network !== body.network) {
      return NextResponse.json({ error: "Package not found." }, { status: 404 });
    }

    const phone = normalizeGhanaPhone(body.recipientPhone || "");
    if (!phone) {
      return NextResponse.json(
        { error: "Enter a valid 10-digit Ghana phone number." },
        { status: 400 }
      );
    }

    const orderId = generateOrderId("SHD");
    const subtotalPesewas = toPesewas(pkg.priceGhs);

    const order = await createOrder({
      id: orderId,
      price_tier: "RETAIL",
      service_type: "DATA",
      network: pkg.network,
      bundle_code: pkg.bundleCode,
      package_name: `${pkg.network} ${pkg.volume} (${pkg.validity})`,
      recipient_phone: phone,
      customer_email: "admin-dispatch@swifthubdata.com",
      subtotal_pesewas: subtotalPesewas,
      fee_pesewas: 0,
      amount_pesewas: subtotalPesewas,
      payment_method: "WALLET",
      idempotency_key: orderId,
    });

    await logAuditEvent({
      orderId: order.id,
      actor: "ADMIN",
      action: "ADMIN_MANUAL_DISPATCH",
      details: `Dispatched ${pkg.network} ${pkg.volume} to ${phone} (${
        body.customerName || "Direct"
      })`,
    });

    const claimed = await claimOrderForProcessing(order.id, `ADMIN-${order.id}`);
    if (claimed) {
      await fulfillOrder(env, order);
    }

    const updated = await getOrderById(order.id);
    return NextResponse.json({
      ok: true,
      orderId: order.id,
      status: updated?.status || "PAID_PROCESSING",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Dispatch failed" },
      { status: 500 }
    );
  }
}
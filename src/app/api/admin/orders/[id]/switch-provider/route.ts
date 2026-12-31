import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getOrderById, logAuditEvent, updateOrderStatus } from "@/lib/db";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const order = await getOrderById(id);
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    if (order.wallet_refunded || order.agent_refunded) {
      return NextResponse.json(
        { error: "Order has already been refunded. Switch provider is blocked." },
        { status: 409 }
      );
    }

    if (order.supplier_order_id) {
      return NextResponse.json(
        {
          error:
            "Supplier order ID already exists. Switching providers is blocked to prevent double-spend.",
        },
        { status: 409 }
      );
    }

    const nextProvider =
      order.supplier_provider === "BUNDLESERVER" ? "SECONDARY" : "BUNDLESERVER";

    await updateOrderStatus(order.id, { supplier_provider: nextProvider });
    await logAuditEvent({
      orderId: order.id,
      actor: "ADMIN",
      action: "PROVIDER_SWITCHED",
      details: `Switched supplier_provider to ${nextProvider}`,
    });

    const updated = await getOrderById(id);
    return NextResponse.json({ ok: true, order: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Switch provider failed" },
      { status: 500 }
    );
  }
}
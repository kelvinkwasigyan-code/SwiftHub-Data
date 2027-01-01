import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getOrderById } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { fulfillOrder } from "@/lib/fulfillment";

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
        { error: "Order has already been refunded. Retry is blocked." },
        { status: 409 }
      );
    }

    if (order.status === "DELIVERED") {
      return NextResponse.json(
        { error: "Order is already delivered." },
        { status: 409 }
      );
    }

    if (order.supplier_order_id) {
      return NextResponse.json(
        {
          error: `Order already has Bundle Server ID (${order.supplier_order_id}). Sync live status before retrying to prevent double delivery.`,
        },
        { status: 409 }
      );
    }

    await fulfillOrder(env, order);
    const updated = await getOrderById(id);
    return NextResponse.json({ ok: true, order: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Retry failed" },
      { status: 500 }
    );
  }
}
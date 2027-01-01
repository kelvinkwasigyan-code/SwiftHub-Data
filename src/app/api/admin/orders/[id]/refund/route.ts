import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { pollOrderStatus } from "@/lib/bundleServer";
import {
  getOrderById,
  logAuditEvent,
  refundOrderOnce,
  updateOrderStatus,
} from "@/lib/db";
import { getEnv, getFulfillmentMode } from "@/lib/env";
import { sendManualRefundTelegramAlert } from "@/lib/telegram";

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
        { error: "Refund already processed for this order." },
        { status: 409 }
      );
    }

    if (order.status === "DELIVERED") {
      return NextResponse.json(
        { error: "Cannot refund an already delivered order." },
        { status: 409 }
      );
    }

    // 3. Before processing any manual Admin refund, query the supplier live
    if (
      getFulfillmentMode(env) === "API" &&
      env.BUNDLE_SERVER_API_KEY &&
      (order.supplier_ref || order.supplier_order_id)
    ) {
      try {
        const poll = await pollOrderStatus(env, order.supplier_ref || order.id);
        const supplierStatus = (
          poll.data.data?.status ||
          poll.data.status ||
          ""
        ).toUpperCase();

        if (supplierStatus === "DELIVERED" || supplierStatus === "COMPLETED") {
          await updateOrderStatus(order.id, {
            status: "DELIVERED",
            failure_reason: null,
          });
          await logAuditEvent({
            orderId: order.id,
            actor: "ADMIN",
            action: "REFUND_BLOCKED_ALREADY_DELIVERED",
            details: "Live supplier check showed order is already delivered.",
          });
          return NextResponse.json(
            {
              error:
                "Live supplier check confirmed this order is already DELIVERED. Refund blocked and status updated.",
            },
            { status: 409 }
          );
        }
      } catch {
        // Proceed only if supplier check didn't confirm delivery
      }
    }

    let reason = "Manual admin refund";
    try {
      const body = (await req.json()) as { reason?: string };
      if (body.reason?.trim()) reason = body.reason.trim();
    } catch {
      // Optional body
    }

    const res = await refundOrderOnce(order.id, "ADMIN", reason);
    if (!res.refunded) {
      return NextResponse.json(
        { error: "Refund already processed for this order." },
        { status: 409 }
      );
    }

    const refundedOrder = res.order || order;
    await sendManualRefundTelegramAlert(
      refundedOrder,
      "Admin Portal",
      Number(refundedOrder.subtotal_pesewas || refundedOrder.amount_pesewas || 0) / 100
    ).catch(() => {});

    return NextResponse.json({ ok: true, order: res.order });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Refund failed" },
      { status: 500 }
    );
  }
}
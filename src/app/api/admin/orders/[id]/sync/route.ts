import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { pollOrderStatus } from "@/lib/bundleServer";
import { getOrderById, refundOrderOnce, updateOrderStatus } from "@/lib/db";
import { getEnv, getFulfillmentMode } from "@/lib/env";
import {
  sendAutoRefundTelegramAlert,
  sendDeliveryTelegramAlert,
} from "@/lib/telegram";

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

    if (getFulfillmentMode(env) !== "API" || !env.BUNDLE_SERVER_API_KEY) {
      return NextResponse.json({
        ok: true,
        order,
        note: "Sync skipped because FULFILLMENT_MODE is not API.",
      });
    }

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
      await sendDeliveryTelegramAlert({ ...order, status: "DELIVERED" }).catch(() => {});
    } else if (supplierStatus === "REFUNDED") {
      const reason =
        poll.data.data?.failure_reason ||
        poll.data.message ||
        "Refunded to stock wallet by Bundle Server";
      if (!order.wallet_refunded && !order.agent_refunded) {
        await refundOrderOnce(order.id, "ADMIN_SYNC", reason);
        await sendAutoRefundTelegramAlert(order, reason).catch(() => {});
      } else {
        await updateOrderStatus(order.id, {
          status: "FAILED_DELIVERY",
          failure_reason: reason,
        });
      }
    } else if (supplierStatus === "FAILED") {
      const reason =
        poll.data.data?.failure_reason ||
        poll.data.message ||
        "Supplier reported failure";
      await updateOrderStatus(order.id, {
        status: "FAILED_DELIVERY",
        failure_reason: reason,
      });
    }

    const updated = await getOrderById(id);
    return NextResponse.json({ ok: true, supplierStatus, order: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync failed" },
      { status: 500 }
    );
  }
}
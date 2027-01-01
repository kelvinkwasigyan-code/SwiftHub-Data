import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { pollOrderStatus } from "@/lib/bundleServer";
import { getOrderById, updateOrderStatus } from "@/lib/db";
import { getEnv, getFulfillmentMode } from "@/lib/env";
import { sendDeliveryTelegramAlert } from "@/lib/telegram";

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
    } else if (supplierStatus === "FAILED") {
      await updateOrderStatus(order.id, {
        status: "FAILED_DELIVERY",
        failure_reason:
          poll.data.data?.failure_reason ||
          poll.data.message ||
          "Supplier reported failure",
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
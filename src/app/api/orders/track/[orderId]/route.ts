import { NextResponse } from "next/server";
import { getOrderById, maskPhone, updateOrderStatus } from "@/lib/db";
import { pollOrderStatus } from "@/lib/bundleServer";
import { getEnv, getFulfillmentMode } from "@/lib/env";
import { sendDeliveryTelegramAlert } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const { orderId } = await context.params;
    const url = new URL(req.url);
    const emailParam = (url.searchParams.get("email") || "").trim().toLowerCase();

    const env = getEnv();
    let order = await getOrderById(orderId.trim());
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    if (
      order.status === "PROCESSING_SUPPLIER" &&
      getFulfillmentMode(env) === "API" &&
      env.BUNDLE_SERVER_API_KEY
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
          order = (await getOrderById(order.id)) || order;
          await sendDeliveryTelegramAlert(order).catch(() => {});
        } else if (supplierStatus === "FAILED") {
          await updateOrderStatus(order.id, {
            status: "FAILED_DELIVERY",
            failure_reason:
              poll.data.data?.failure_reason ||
              poll.data.message ||
              "Supplier reported failure",
          });
          order = (await getOrderById(order.id)) || order;
        }
      } catch {
        // Ignore transient poll errors in tracker
      }
    }

    const emailMatches =
      Boolean(emailParam) && emailParam === order.customer_email.toLowerCase();

    let credentials: unknown = null;
    if (emailMatches && order.credentials_json) {
      try {
        credentials = JSON.parse(order.credentials_json);
      } catch {
        credentials = null;
      }
    }

    return NextResponse.json({
      id: order.id,
      service_type: order.service_type,
      network: order.network,
      package_name: order.package_name,
      quantity: order.quantity,
      recipient_phone: maskPhone(order.recipient_phone),
      amount_pesewas: order.amount_pesewas,
      currency: order.currency,
      status: order.status,
      credentials,
      credentialsLocked: Boolean(order.credentials_json) && !emailMatches,
      failure_reason: order.failure_reason,
      created_at: order.created_at,
      updated_at: order.updated_at,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to track order" },
      { status: 500 }
    );
  }
}
import { NextResponse } from "next/server";
import {
  findOrderByAnyRef,
  getOrderById,
  listOrdersByPhone,
  maskPhone,
  updateOrderStatus,
  type OrderRow,
} from "@/lib/db";
import { normalizeGhanaPhone } from "@/lib/catalog";
import { pollOrderStatus } from "@/lib/bundleServer";
import { getEnv, getFulfillmentMode } from "@/lib/env";

export const dynamic = "force-dynamic";

async function syncOrderIfProcessing(order: OrderRow): Promise<OrderRow> {
  const env = getEnv();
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
        return (await getOrderById(order.id)) || order;
      } else if (supplierStatus === "FAILED") {
        await updateOrderStatus(order.id, {
          status: "FAILED_DELIVERY",
          failure_reason:
            poll.data.data?.failure_reason ||
            poll.data.message ||
            "Supplier reported failure",
        });
        return (await getOrderById(order.id)) || order;
      }
    } catch {
      // Ignore transient poll errors in tracker
    }
  }
  return order;
}

function serializeTrackedOrder(order: OrderRow, emailParam: string) {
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

  return {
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
  };
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const mode = (url.searchParams.get("mode") || "reference").trim().toLowerCase();
    const q = (url.searchParams.get("q") || "").trim();
    const emailParam = (url.searchParams.get("email") || "").trim().toLowerCase();

    if (!q) {
      return NextResponse.json(
        { error: "Please enter an order reference or phone number." },
        { status: 400 }
      );
    }

    if (mode === "phone") {
      const normalized = normalizeGhanaPhone(q);
      if (!normalized) {
        return NextResponse.json(
          { error: "Enter a valid 10-digit Ghana phone number (e.g. 0241234567)." },
          { status: 400 }
        );
      }

      const rawOrders = await listOrdersByPhone(normalized, 15);
      if (rawOrders.length === 0) {
        return NextResponse.json(
          { error: "No orders found for this phone number." },
          { status: 404 }
        );
      }

      let syncedCount = 0;
      const syncedOrders: OrderRow[] = [];
      for (const item of rawOrders) {
        if (item.status === "PROCESSING_SUPPLIER" && syncedCount < 3) {
          syncedCount += 1;
          syncedOrders.push(await syncOrderIfProcessing(item));
        } else {
          syncedOrders.push(item);
        }
      }

      return NextResponse.json({
        orders: syncedOrders.map((o) => serializeTrackedOrder(o, "")),
      });
    }

    let order = await getOrderById(q);
    if (!order) {
      order = await findOrderByAnyRef(q);
    }
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    order = await syncOrderIfProcessing(order);
    return NextResponse.json(serializeTrackedOrder(order, emailParam));
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to track order." },
      { status: 500 }
    );
  }
}
import { mapNetworkToSupplier, type NetworkCode } from "./catalog";
import {
  getFulfillmentMode,
  getReferralCommissionPercent,
  type SwiftHubEnv,
} from "./env";
import {
  creditAgentStorefrontProfitOnce,
  listUserPushSubscriptions,
  logAuditEvent,
  recordCarrierOutageFailure,
  recordReferralCommission,
  refundOrderOnce,
  resetNetworkOutageCounter,
  updateOrderStatus,
  type OrderRow,
} from "./db";
import { notifyAdminsWebPush, sendWebPushToSubscriptions } from "./push";
import {
  orderCheckers,
  orderSubscription,
  placeDataOrder,
  registerAfa,
} from "./bundleServer";
import { sendOrderReceiptEmail } from "./email";
import { sendOrderSmsAlert } from "./sms";
import { alertAdmin } from "./alerts";
import {
  sendAutoRefundTelegramAlert,
  sendCarrierLockTelegramAlert,
  sendDeliveryTelegramAlert,
  sendLowBalanceHoldTelegramAlert,
  sendNewOrderTelegramAlert,
  sendTelegramWaitingAlert,
} from "./telegram";

function isCustomerSpecificError(status: number, message: string): boolean {
  const m = message.toLowerCase();
  return (
    status === 400 ||
    status === 402 ||
    m.includes("invalid_phone") ||
    m.includes("number_not_verified") ||
    m.includes("unverified") ||
    m.includes("insufficient")
  );
}

async function handleLowWholesaleBalance(
  env: SwiftHubEnv,
  order: OrderRow,
  internalReason: string
): Promise<void> {
  // Hold as AWAITING_DISPATCH (pending) — no auto-refund, never expose internal balance error
  await updateOrderStatus(order.id, {
    status: "AWAITING_DISPATCH",
    failure_reason: "Order queued for processing",
  });
  await logAuditEvent({
    orderId: order.id,
    actor: "SYSTEM",
    action: "HELD_LOW_WHOLESALE_BALANCE",
    details: internalReason,
  });
  await sendLowBalanceHoldTelegramAlert(order, internalReason);
  await alertAdmin(
    env,
    "Low Supplier Stock Wallet",
    `Order ${order.id} (${order.package_name}) held as pending: ${internalReason}`
  );
}

async function handleOutageOrFailure(
  env: SwiftHubEnv,
  order: OrderRow,
  httpStatus: number,
  reason: string,
  hasSupplierOrderId: boolean
): Promise<void> {
  const networkKey = order.network || order.service_type;

  // Track carrier-wide outages (5xx / network maintenance) excluding customer-specific errors
  if (!isCustomerSpecificError(httpStatus, reason) && httpStatus >= 500) {
    const { justLocked, lock } = await recordCarrierOutageFailure(networkKey, reason);
    if (justLocked) {
      await sendCarrierLockTelegramAlert(
        networkKey,
        lock.maintenance_message || reason
      );
    }
  }

  // Never auto-refund on timeout/5xx when supplier order may exist; only auto-refund confirmed pre-order rejection
  if (!hasSupplierOrderId && httpStatus >= 400 && httpStatus < 500 && httpStatus !== 402) {
    await refundOrderOnce(order.id, "SYSTEM", reason);
    if (order.user_id) {
      const subs = await listUserPushSubscriptions(order.user_id);
      await sendWebPushToSubscriptions(subs, {
        title: "Order Refunded",
        body: `Order ${order.id} could not be fulfilled and was refunded to your Stock Wallet.`,
      });
    }
    await sendAutoRefundTelegramAlert(order, reason);
    return;
  }

  await updateOrderStatus(order.id, {
    status: "FAILED_DELIVERY",
    failure_reason: reason,
  });
  await logAuditEvent({
    orderId: order.id,
    actor: "SYSTEM",
    action: "DISPATCH_FAILED",
    details: reason,
  });
  await sendTelegramWaitingAlert(order, `HTTP ${httpStatus}: ${reason}`);
  await notifyAdminsWebPush({
    title: "Order Dispatch Failed",
    body: `Order ${order.id} (${order.package_name}) failed: ${reason}`,
    url: "/shd-ops-portal",
  }).catch(() => {});
}

function randomDigits(len: number): string {
  let out = "";
  for (let i = 0; i < len; i++) {
    out += Math.floor(Math.random() * 10).toString();
  }
  return out;
}

function randomCode(len: number): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export async function fulfillOrder(
  env: SwiftHubEnv,
  order: OrderRow
): Promise<void> {
  const mode = getFulfillmentMode(env);

  // Fire deduplicated New Order Placed alert to Telegram across all payment paths
  await sendNewOrderTelegramAlert(order).catch(() => {});

  if (mode === "MANUAL") {
    await updateOrderStatus(order.id, {
      status: "AWAITING_DISPATCH",
      failure_reason: null,
    });
    return;
  }

  if (mode === "SIMULATED") {
    let credentialsJson: string | null = null;

    if (order.service_type === "CHECKER") {
      const items = Array.from({ length: Math.max(1, order.quantity) }, () => ({
        serial_number: `SHD${randomDigits(9)}`,
        pin: randomDigits(12),
      }));
      credentialsJson = JSON.stringify({
        type: "CHECKER",
        checker_type: order.bundle_code,
        vouchers: items,
      });
    } else if (order.service_type === "SUBSCRIPTION") {
      credentialsJson = JSON.stringify({
        type: "SUBSCRIPTION",
        product_id: order.bundle_code,
        voucher_code: `SHD-${randomCode(4)}-${randomCode(4)}-${randomCode(4)}`,
      });
    }

    await updateOrderStatus(order.id, {
      status: "DELIVERED",
      supplier_ref: `SIM-${order.id}`,
      supplier_order_id: `SIM-${Date.now()}`,
      credentials_json: credentialsJson,
      failure_reason: null,
    });
    await creditAgentStorefrontProfitOnce(order.id);
    if (order.agent_id || order.user_id) {
      const targetId = (order.agent_id || order.user_id) as string;
      const subs = await listUserPushSubscriptions(targetId);
      await sendWebPushToSubscriptions(subs, {
        title: "Order Delivered",
        body: `Order ${order.id} (${order.package_name}) was delivered.`,
      });
    }
    await recordReferralCommission(order, getReferralCommissionPercent(env));
    await sendOrderSmsAlert(
      env,
      order.recipient_phone,
      `SWIFTHUB DATA: Order ${order.id} (${order.package_name}) has been delivered.`
    );
    await sendOrderReceiptEmail({
      to: order.customer_email,
      orderId: order.id,
      packageName: order.package_name,
      recipientPhone: order.recipient_phone,
      amountGhs: Number(order.amount_pesewas || 0) / 100,
      status: "DELIVERED",
    });
    return;
  }

  try {
    if (order.service_type === "AIRTIME") {
      await updateOrderStatus(order.id, {
        status: "AWAITING_DISPATCH",
        supplier_ref: order.id,
        failure_reason: null,
      });
      await sendOrderSmsAlert(
        env,
        order.recipient_phone,
        `SWIFTHUB DATA: Airtime order ${order.id} (${order.package_name}) received and queued.`
      );
      return;
    }

    if (order.service_type === "DATA") {
      if (!order.network || !order.bundle_code || !order.recipient_phone) {
        await updateOrderStatus(order.id, {
          status: "FAILED_DELIVERY",
          failure_reason: "Missing network, bundle_code, or recipient_phone",
        });
        return;
      }

      const res = await placeDataOrder(env, {
        network: mapNetworkToSupplier(order.network as NetworkCode),
        bundle_code: order.bundle_code,
        recipient_phone: order.recipient_phone,
        reference: order.idempotency_key || order.id,
      });

      if (res.status === 402) {
        await handleLowWholesaleBalance(
          env,
          order,
          res.data.message || "Insufficient supplier stock wallet"
        );
        return;
      }

      const supplierOrderId =
        res.data.order_id || res.data.id || res.data.data?.order_id || res.data.data?.id || null;

      if (!res.ok) {
        await handleOutageOrFailure(
          env,
          order,
          res.status,
          res.data.message || res.data.error || `HTTP ${res.status}`,
          Boolean(supplierOrderId || order.supplier_order_id)
        );
        return;
      }

      const supplierStatus = (res.data.status || res.data.data?.status || "").toUpperCase();
      await resetNetworkOutageCounter(order.network);

      await updateOrderStatus(order.id, {
        status: supplierStatus === "DELIVERED" ? "DELIVERED" : "PROCESSING_SUPPLIER",
        supplier_ref: res.data.reference || order.id,
        supplier_order_id: supplierOrderId,
        failure_reason: null,
      });
      if (supplierStatus === "DELIVERED") {
        await sendDeliveryTelegramAlert({ ...order, status: "DELIVERED" });
      }
      return;
    }

    if (order.service_type === "CHECKER") {
      const qty = Math.max(1, order.quantity);
      const vouchers: Array<{ serial_number: string; pin: string }> = [];
      let lastOrderId: string | null = null;

      for (let i = 0; i < qty; i++) {
        const ref = qty === 1 ? order.id : `${order.id}-${i + 1}`;
        const res = await orderCheckers(env, {
          checker_type: order.bundle_code || "WAEC",
          recipient_phone: order.recipient_phone || "0240000000",
          reference: ref,
        });

        if (res.status === 402) {
          await handleLowWholesaleBalance(
            env,
            order,
            res.data.message || "Insufficient supplier stock wallet"
          );
          return;
        }
        if (!res.ok) {
          await handleOutageOrFailure(
            env,
            order,
            res.status,
            res.data.message || `Checker order failed (${res.status})`,
            Boolean(lastOrderId || order.supplier_order_id)
          );
          return;
        }

        const serial = res.data.serial_number || res.data.data?.serial_number || "";
        const pin = res.data.pin || res.data.data?.pin || "";
        lastOrderId = res.data.order_id || res.data.data?.order_id || lastOrderId;
        vouchers.push({ serial_number: serial, pin });
      }

      await updateOrderStatus(order.id, {
        status: "DELIVERED",
        supplier_ref: order.id,
        supplier_order_id: lastOrderId,
        credentials_json: JSON.stringify({
          type: "CHECKER",
          checker_type: order.bundle_code,
          vouchers,
        }),
        failure_reason: null,
      });
      return;
    }

    if (order.service_type === "SUBSCRIPTION") {
      const res = await orderSubscription(env, {
        product_id: order.bundle_code || "",
        recipient_email: order.customer_email,
        reference: order.id,
      });

      if (res.status === 402) {
        await handleLowWholesaleBalance(
          env,
          order,
          res.data.message || "Insufficient supplier stock wallet"
        );
        return;
      }
      if (!res.ok) {
        await handleOutageOrFailure(
          env,
          order,
          res.status,
          res.data.message || `Subscription order failed (${res.status})`,
          Boolean(order.supplier_order_id)
        );
        return;
      }

      const voucherCode =
        res.data.voucher_code ||
        res.data.pin_code ||
        res.data.data?.voucher_code ||
        res.data.data?.pin_code ||
        "";

      await updateOrderStatus(order.id, {
        status: "DELIVERED",
        supplier_ref: res.data.reference || order.id,
        supplier_order_id: res.data.order_id || res.data.data?.order_id || null,
        credentials_json: JSON.stringify({
          type: "SUBSCRIPTION",
          product_id: order.bundle_code,
          voucher_code: voucherCode,
        }),
        failure_reason: null,
      });
      return;
    }

    if (order.service_type === "AFA") {
      const details = order.afa_details_json
        ? (JSON.parse(order.afa_details_json) as {
            full_name: string;
            id_number: string;
            dob: string;
            region?: string;
            town: string;
            occupation: string;
          })
        : null;

      if (!details || !order.recipient_phone) {
        await updateOrderStatus(order.id, {
          status: "FAILED_DELIVERY",
          failure_reason: "Missing AFA registration details",
        });
        return;
      }

      const res = await registerAfa(env, {
        phone: order.recipient_phone,
        full_name: details.full_name,
        id_number: details.id_number,
        dob: details.dob,
        region: details.region || "Ghana",
        town: details.town,
        occupation: details.occupation,
        reference: order.id,
      });

      if (res.status === 402) {
        await handleLowWholesaleBalance(
          env,
          order,
          res.data.message || "Insufficient supplier stock wallet"
        );
        return;
      }
      if (!res.ok) {
        await handleOutageOrFailure(
          env,
          order,
          res.status,
          res.data.message || `AFA registration failed (${res.status})`,
          Boolean(order.supplier_order_id)
        );
        return;
      }

      await updateOrderStatus(order.id, {
        status: "PROCESSING_SUPPLIER",
        supplier_ref: res.data.reference || order.id,
        supplier_order_id:
          res.data.order_id || res.data.id || res.data.data?.order_id || null,
        failure_reason: null,
      });
    }
  } catch (err) {
    // 5. Timeout / AbortError / ETIMEDOUT / ECONNRESET shield: never auto-refund ambiguous outcomes
    const errMsg = err instanceof Error ? err.message : "Supplier API error";
    const isAmbiguous =
      /abort|timeout|etimedout|econnreset|fetch failed|network/i.test(errMsg) ||
      Boolean(order.supplier_order_id);
    await updateOrderStatus(order.id, {
      status: isAmbiguous ? "PROCESSING_SUPPLIER" : "FAILED_DELIVERY",
      failure_reason: isAmbiguous
        ? `Needs reconciliation (ambiguous response): ${errMsg}`
        : errMsg,
    });
    await logAuditEvent({
      orderId: order.id,
      actor: "SYSTEM",
      action: isAmbiguous ? "DISPATCH_NEEDS_RECONCILIATION" : "DISPATCH_FAILED",
      details: errMsg,
    });
    await sendTelegramWaitingAlert(
      order,
      isAmbiguous ? `Needs reconciliation: ${errMsg}` : errMsg
    );
  }
}
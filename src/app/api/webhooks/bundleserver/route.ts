import { NextResponse } from "next/server";
import { logWebhookEvent } from "@/lib/adminDb";
import { verifyBundleServerWebhookSignature } from "@/lib/bundleServer";
import {
  findOrderByAnyRef,
  logAuditEvent,
  recordReferralCommission,
  refundOrderOnce,
  resetNetworkOutageCounter,
  updateOrderStatus,
} from "@/lib/db";
import {
  getEnv,
  getReferralCommissionPercent,
  runInBackground,
} from "@/lib/env";
import { sendOrderSmsAlert } from "@/lib/sms";
import {
  escapeTelegramHtml,
  formatAccraTime,
  sendAutoRefundTelegramAlert,
  sendCarrierLockTelegramAlert,
  sendDeliveryTelegramAlert,
  sendTelegramAlert,
} from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const env = getEnv();

    const sig =
      req.headers.get("x-bundleserver-signature") ||
      req.headers.get("X-BundleServer-Signature");

    const valid = verifyBundleServerWebhookSignature(
      rawBody,
      sig,
      env.BUNDLE_SERVER_WEBHOOK_SECRET
    );
    if (!valid) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    const payload = JSON.parse(rawBody) as {
      event?: string;
      data?: {
        external_reference?: string;
        reference?: string;
        order_id?: string;
        reason?: string;
        message?: string;
      };
      external_reference?: string;
      reference?: string;
      order_id?: string;
      reason?: string;
      message?: string;
    };

    const event = (payload.event || "").toLowerCase();
    const data = payload.data || payload;
    const refs = [
      data.external_reference,
      data.reference,
      data.order_id,
    ].filter((r): r is string => Boolean(r));

    runInBackground(
      logWebhookEvent({
        source: "bundleserver",
        eventType: event || "unknown",
        matchedRef: refs[0] || null,
        status: "received",
        payloadSummary: data.reason || data.message || null,
      })
    );

    if (event === "network.status_changed") {
      const payloadData = data as {
        network?: string;
        status?: string;
        locked?: boolean;
        message?: string;
        reason?: string;
      };
      const net = payloadData.network || "Carrier";
      const isLocked = payloadData.locked || (payloadData.status || "").toLowerCase() === "maintenance";
      if (isLocked) {
        runInBackground(
          sendCarrierLockTelegramAlert(
            net,
            payloadData.message || payloadData.reason || "Locked upstream by Bundle Server"
          )
        );
      }
    }

    if (refs.length > 0 && (event === "order.delivered" || event === "order.failed")) {
      runInBackground(
        (async () => {
          let order = null;
          for (const ref of refs) {
            order = await findOrderByAnyRef(ref);
            if (order) break;
          }
          if (!order) return;

          // 5. Webhook isolation: accept webhooks only from the supplier assigned to this order
          if (order.supplier_provider !== "BUNDLESERVER") return;

          // 5. Never downgrade an already DELIVERED order
          if (order.status === "DELIVERED") return;

          if (event === "order.delivered") {
            // 7. Terminal state check: delivered webhook on an already-refunded order = CRITICAL MONEY-LOSS ALERT
            if (order.wallet_refunded || order.agent_refunded) {
              const amountGhs =
                Number(order.subtotal_pesewas || order.amount_pesewas || 0) / 100;
              await logAuditEvent({
                orderId: order.id,
                actor: "BUNDLESERVER_WEBHOOK",
                action: "CRITICAL_MONEY_LOSS_DELIVERED_AFTER_REFUND",
                details: `CRITICAL: Delivered webhook received for already-refunded order ${order.id} (GH₵ ${amountGhs.toFixed(2)}, phone ${order.recipient_phone || "-"}, user ${order.user_id || order.agent_id || order.customer_email}). Recover funds manually.`,
              });
              await sendTelegramAlert(
                [
                  `<b>🚨 CRITICAL MONEY-LOSS ALERT</b>`,
                  `A <b>delivered</b> webhook arrived for an <b>already-refunded</b> order!`,
                  `Ref: <code>${escapeTelegramHtml(order.id)}</code>`,
                  `Package: <b>${escapeTelegramHtml(order.package_name)}</b>`,
                  `Phone: <code>${escapeTelegramHtml(order.recipient_phone || "-")}</code>`,
                  `Amount: <b>GH₵ ${amountGhs.toFixed(2)}</b>`,
                  `Recover From: ${escapeTelegramHtml(order.user_id || order.agent_id || order.customer_email)}`,
                  `Time: ${escapeTelegramHtml(formatAccraTime())}`,
                ].join("\n")
              );
              return;
            }
            await updateOrderStatus(order.id, {
              status: "DELIVERED",
              failure_reason: null,
            });
            await resetNetworkOutageCounter(order.network || order.service_type);
            await recordReferralCommission(order, getReferralCommissionPercent(env));
            await sendOrderSmsAlert(
              env,
              order.recipient_phone,
              `SWIFTHUB DATA: Order ${order.id} (${order.package_name}) has been delivered.`
            );
            await sendDeliveryTelegramAlert({ ...order, status: "DELIVERED" });
          } else if (event === "order.failed") {
            if (order.wallet_refunded || order.agent_refunded) return;
            const reason =
              data.reason || data.message || "Supplier reported delivery failure";
            await refundOrderOnce(order.id, "BUNDLESERVER_WEBHOOK", reason);
            await sendAutoRefundTelegramAlert(order, reason);
          }
        })()
      );
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Webhook error" },
      { status: 500 }
    );
  }
}
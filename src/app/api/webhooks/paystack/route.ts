import { NextResponse } from "next/server";
import {
  claimOrderForProcessing,
  completeWalletTopup,
  getOrderById,
} from "@/lib/db";
import { getEnv, runInBackground } from "@/lib/env";
import { fulfillOrder } from "@/lib/fulfillment";
import { logWebhookEvent } from "@/lib/adminDb";
import { verifyPaystackWebhookSignature } from "@/lib/paystack";
import { creditCustomerWalletIdempotent } from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const env = getEnv();

    const valid = verifyPaystackWebhookSignature(
      rawBody,
      req.headers,
      env.PAYSTACK_WEBHOOK_SECRET,
      env.PAYSTACK_SECRET_KEY
    );

    if (!valid) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    const payload = JSON.parse(rawBody) as {
      event?: string;
      data?: {
        reference?: string;
        status?: string;
        amount?: number;
        currency?: string;
        metadata?: Record<string, unknown>;
      };
    };

    if (payload.event === "charge.success" && payload.data?.reference) {
      const { reference, status, amount, currency, metadata } = payload.data;
      runInBackground(
        (async () => {
          await logWebhookEvent({
            source: "paystack",
            eventType: payload.event || "charge.success",
            matchedRef: reference,
            status: status || "unknown",
            payloadSummary: `GHS ${((amount || 0) / 100).toFixed(2)} ${currency || ""}`,
          });
          if (status !== "success" || currency !== "GHS") return;

          if (reference.startsWith("WDEP-")) {
            const phoneNumber = String(metadata?.phone_number || "");
            if (phoneNumber && typeof amount === "number" && amount >= 500) {
              await creditCustomerWalletIdempotent({
                phoneNumber,
                reference,
                amountPesewas: amount,
                type: "deposit",
                description: `Paystack deposit (${reference})`,
              });
            }
            return;
          }

          if (reference.startsWith("TOPUP-")) {
            await completeWalletTopup(reference);
            return;
          }

          const order = await getOrderById(reference);
          if (!order || amount !== order.amount_pesewas) return;

          const claimed = await claimOrderForProcessing(order.id, reference);
          if (claimed) {
            await fulfillOrder(env, order);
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
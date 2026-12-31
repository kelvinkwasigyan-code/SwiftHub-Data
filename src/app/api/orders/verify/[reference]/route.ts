import { NextResponse } from "next/server";
import { claimOrderForProcessing, getOrderById } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { fulfillOrder } from "@/lib/fulfillment";
import { verifyPaystackTransaction } from "@/lib/paystack";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ reference: string }> }
) {
  try {
    const { reference } = await context.params;
    const env = getEnv();

    const order = await getOrderById(reference);
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    if (order.status === "PENDING_PAYMENT") {
      if (!env.PAYSTACK_SECRET_KEY) {
        return NextResponse.json(
          { error: "PAYSTACK_SECRET_KEY is not configured." },
          { status: 500 }
        );
      }

      const verify = await verifyPaystackTransaction(
        env.PAYSTACK_SECRET_KEY,
        reference
      );
      const tx = verify.data;

      if (
        !verify.status ||
        !tx ||
        tx.status !== "success" ||
        tx.currency !== "GHS" ||
        tx.amount !== order.amount_pesewas
      ) {
        return NextResponse.json(
          {
            error: "Payment has not been confirmed yet.",
            status: order.status,
          },
          { status: 402 }
        );
      }

      const claimed = await claimOrderForProcessing(order.id, reference);
      if (claimed) {
        await fulfillOrder(env, order);
      }
    }

    const updated = await getOrderById(reference);
    if (!updated) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    let credentials: unknown = null;
    if (updated.credentials_json) {
      try {
        credentials = JSON.parse(updated.credentials_json);
      } catch {
        credentials = null;
      }
    }

    return NextResponse.json({
      id: updated.id,
      service_type: updated.service_type,
      network: updated.network,
      bundle_code: updated.bundle_code,
      package_name: updated.package_name,
      quantity: updated.quantity,
      recipient_phone: updated.recipient_phone,
      customer_email: updated.customer_email,
      amount_pesewas: updated.amount_pesewas,
      currency: updated.currency,
      status: updated.status,
      credentials,
      failure_reason: updated.failure_reason,
      created_at: updated.created_at,
      paid_at: updated.paid_at,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Verification failed" },
      { status: 500 }
    );
  }
}
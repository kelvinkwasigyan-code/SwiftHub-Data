import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import { toPesewas } from "@/lib/catalog";
import { createWalletTransaction, generateOrderId, getUserById } from "@/lib/db";
import { getAppUrl, getEnv, getPaystackFeePercent } from "@/lib/env";
import { initializePaystackTransaction } from "@/lib/paystack";
import { calculateCheckoutBreakdown } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const user = await getUserById(session.userId);
    if (!user) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    const body = (await req.json()) as { amountGhs?: number };
    const amountGhs = Number(body.amountGhs ?? 0);
    if (!Number.isFinite(amountGhs) || amountGhs < 5 || amountGhs > 5000) {
      return NextResponse.json(
        { error: "Top-up amount must be between GHS 5 and GHS 5,000." },
        { status: 400 }
      );
    }

    const env = getEnv();
    if (!env.PAYSTACK_SECRET_KEY) {
      return NextResponse.json(
        { error: "PAYSTACK_SECRET_KEY is not configured." },
        { status: 500 }
      );
    }

    const subtotalPesewas = toPesewas(amountGhs);
    const breakdown = calculateCheckoutBreakdown(
      subtotalPesewas,
      getPaystackFeePercent(env),
      "PAYSTACK"
    );

    const ref = generateOrderId("TOPUP");
    await createWalletTransaction({
      user_id: user.id,
      type: "TOPUP",
      amount_pesewas: subtotalPesewas,
      reference: ref,
      description: `Wallet top-up (GHS ${amountGhs.toFixed(2)})`,
      status: "PENDING",
    });

    const appUrl = getAppUrl(env);
    const paystack = await initializePaystackTransaction(env.PAYSTACK_SECRET_KEY, {
      email: user.email,
      amountPesewas: breakdown.totalPesewas,
      reference: ref,
      callbackUrl: `${appUrl}/agent?topup_ref=${encodeURIComponent(ref)}`,
      metadata: {
        type: "WALLET_TOPUP",
        user_id: user.id,
        wallet_credit_pesewas: subtotalPesewas,
      },
    });

    return NextResponse.json({
      reference: ref,
      authorization_url: paystack.data?.authorization_url,
      breakdown,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Top-up failed" },
      { status: 500 }
    );
  }
}
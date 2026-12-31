import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import { toPesewas } from "@/lib/catalog";
import { createWalletTransaction, generateOrderId, getUserById } from "@/lib/db";
import { getAgentDepositFeePercent, getAppUrl, getEnv } from "@/lib/env";
import { initializePaystackTransaction } from "@/lib/paystack";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await getUserById(session.userId);
    if (!user || user.is_suspended) {
      return NextResponse.json({ error: "Account unavailable." }, { status: 403 });
    }

    const body = (await req.json()) as { amountGhs?: number };
    const amountGhs = Number(body.amountGhs ?? 0);
    if (!Number.isFinite(amountGhs) || amountGhs < 5 || amountGhs > 10000) {
      return NextResponse.json(
        { error: "Deposit amount must be between GHS 5 and GHS 10,000." },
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

    const basePesewas = toPesewas(amountGhs);
    const feePercent = getAgentDepositFeePercent();
    const feePesewas = Math.round((basePesewas * feePercent) / 100);
    const totalPaystackPesewas = basePesewas + feePesewas;

    const ref = generateOrderId("TOPUP");
    await createWalletTransaction({
      user_id: user.id,
      type: "TOPUP",
      amount_pesewas: basePesewas,
      reference: ref,
      description: `Stock Wallet deposit (GHS ${amountGhs.toFixed(2)})`,
      status: "PENDING",
    });

    const appUrl = getAppUrl(env);
    const paystack = await initializePaystackTransaction(env.PAYSTACK_SECRET_KEY, {
      email: user.email,
      amountPesewas: totalPaystackPesewas,
      reference: ref,
      callbackUrl: `${appUrl}/agent?topup_ref=${encodeURIComponent(ref)}`,
      metadata: {
        type: "WALLET_TOPUP",
        user_id: user.id,
        base_deposit_pesewas: basePesewas,
        fee_pesewas: feePesewas,
      },
    });

    return NextResponse.json({
      reference: ref,
      authorization_url: paystack.data?.authorization_url,
      basePesewas,
      feePesewas,
      totalPaystackPesewas,
      feePercent,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Deposit failed" },
      { status: 500 }
    );
  }
}
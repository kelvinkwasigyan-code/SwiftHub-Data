import { NextResponse } from "next/server";
import { alertAdmin } from "@/lib/alerts";
import { getSessionFromCookies } from "@/lib/auth";
import { completeWalletTopup, getUserById } from "@/lib/db";
import { getAgentDepositFeePercent, getEnv } from "@/lib/env";
import { verifyPaystackTransaction } from "@/lib/paystack";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const url = new URL(req.url);
    const reference = (url.searchParams.get("reference") || "").trim();
    if (!reference) {
      return NextResponse.json({ error: "Missing reference" }, { status: 400 });
    }

    const env = getEnv();
    if (!env.PAYSTACK_SECRET_KEY) {
      return NextResponse.json(
        { error: "PAYSTACK_SECRET_KEY is not configured." },
        { status: 500 }
      );
    }

    const verify = await verifyPaystackTransaction(env.PAYSTACK_SECRET_KEY, reference);
    const tx = verify.data;
    if (!verify.status || !tx || tx.status !== "success" || tx.currency !== "GHS") {
      return NextResponse.json(
        { error: "Deposit payment not confirmed yet." },
        { status: 402 }
      );
    }

    const result = await completeWalletTopup(reference);
    if (result.credited && result.amountPesewas) {
      const expectedTotal =
        result.amountPesewas +
        Math.round((result.amountPesewas * getAgentDepositFeePercent()) / 100);
      await alertAdmin(
        env,
        "Agent Stock Wallet Deposit",
        `Agent ${session.email} deposited GHS ${(result.amountPesewas / 100).toFixed(2)} (Paystack charged GHS ${(expectedTotal / 100).toFixed(2)}, ref ${reference}).`
      );
    }

    const user = await getUserById(session.userId);
    return NextResponse.json({
      ok: true,
      credited: result.credited,
      wallet_balance_pesewas: user?.wallet_balance_pesewas ?? 0,
      self_funded_pesewas: user?.self_funded_pesewas ?? 0,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Deposit verify failed" },
      { status: 500 }
    );
  }
}
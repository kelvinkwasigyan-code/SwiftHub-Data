import { NextResponse } from "next/server";
import { sendWalletDepositEmail } from "@/lib/email";
import { getEnv } from "@/lib/env";
import { verifyPaystackTransaction } from "@/lib/paystack";
import { getWalletSessionFromCookies } from "@/lib/walletAuth";
import {
  creditCustomerWalletIdempotent,
  getWalletByPhone,
  listCustomerTransactions,
  sanitizeWalletProfile,
} from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getWalletSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as { reference?: string };
    const reference = (body.reference || "").trim();
    if (!reference || !reference.startsWith("WDEP-")) {
      return NextResponse.json({ error: "Invalid deposit reference." }, { status: 400 });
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
        { error: "Payment has not been confirmed by Paystack yet." },
        { status: 400 }
      );
    }

    const meta = (tx as { metadata?: Record<string, unknown> }).metadata;
    const metaPhone = String(meta?.phone_number || "");
    if (metaPhone && metaPhone !== session.phoneNumber) {
      return NextResponse.json(
        { error: "This deposit does not belong to the signed-in wallet." },
        { status: 403 }
      );
    }

    const paidPesewas = Number(tx.amount || 0);
    if (!Number.isFinite(paidPesewas) || paidPesewas < 500) {
      return NextResponse.json({ error: "Invalid verified amount." }, { status: 400 });
    }

    const result = await creditCustomerWalletIdempotent({
      phoneNumber: session.phoneNumber,
      reference,
      amountPesewas: paidPesewas,
      type: "deposit",
      description: `Paystack deposit (${reference})`,
    });

    const wallet = await getWalletByPhone(session.phoneNumber);
    const transactions = await listCustomerTransactions(session.phoneNumber, 50);

    if (!result.alreadyProcessed && wallet?.email) {
      await sendWalletDepositEmail({
        to: wallet.email,
        fullName: wallet.full_name,
        amountGhs: paidPesewas / 100,
        newBalanceGhs: result.balancePesewas / 100,
        reference,
      });
    }

    return NextResponse.json({
      ok: true,
      alreadyProcessed: result.alreadyProcessed,
      creditedPesewas: paidPesewas,
      newBalancePesewas: result.balancePesewas,
      wallet: wallet ? sanitizeWalletProfile(wallet) : null,
      transactions,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Verification failed" },
      { status: 500 }
    );
  }
}
import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import { completeWalletTopup, getUserById } from "@/lib/db";
import { getEnv } from "@/lib/env";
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
    if (!verify.status || verify.data?.status !== "success") {
      return NextResponse.json(
        { error: "Top-up payment not confirmed yet." },
        { status: 402 }
      );
    }

    const result = await completeWalletTopup(reference);
    const user = await getUserById(session.userId);
    return NextResponse.json({
      ok: true,
      credited: result.credited,
      wallet_balance_pesewas: user?.wallet_balance_pesewas ?? 0,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Top-up verify failed" },
      { status: 500 }
    );
  }
}
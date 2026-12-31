import { NextResponse } from "next/server";
import { toPesewas } from "@/lib/catalog";
import { generateOrderId } from "@/lib/db";
import { getAppUrl, getEnv } from "@/lib/env";
import { initializePaystackTransaction } from "@/lib/paystack";
import { getWalletSessionFromCookies } from "@/lib/walletAuth";
import { getWalletByPhone } from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getWalletSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Please sign in to your wallet first." }, { status: 401 });
    }

    const wallet = await getWalletByPhone(session.phoneNumber);
    if (!wallet) {
      return NextResponse.json({ error: "Wallet not found." }, { status: 404 });
    }

    const body = (await req.json()) as { amountGhs?: number };
    const amountGhs = Number(body.amountGhs ?? 0);
    if (!Number.isFinite(amountGhs) || amountGhs < 5 || amountGhs > 5000) {
      return NextResponse.json(
        { error: "Deposit amount must be between GHS 5.00 and GHS 5,000.00." },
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

    const reference = generateOrderId("WDEP");
    const amountPesewas = toPesewas(amountGhs);
    const appUrl = getAppUrl(env);

    const init = await initializePaystackTransaction(env.PAYSTACK_SECRET_KEY, {
      email: wallet.email || `${wallet.phone_number}@wallet.swifthubdata.com`,
      amountPesewas,
      reference,
      callbackUrl: `${appUrl}/?wdep_ref=${encodeURIComponent(reference)}`,
      metadata: {
        purpose: "CUSTOMER_WALLET_DEPOSIT",
        phone_number: wallet.phone_number,
        amount_pesewas: amountPesewas,
      },
    });

    if (!init.status || !init.data?.authorization_url) {
      return NextResponse.json(
        { error: init.message || "Failed to initialize Paystack deposit." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      reference,
      authorization_url: init.data.authorization_url,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Deposit failed" },
      { status: 500 }
    );
  }
}
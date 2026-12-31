import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import { toPesewas } from "@/lib/catalog";
import { createWalletTransaction, generateOrderId, getUserById } from "@/lib/db";
import { getAppUrl, getEnv, getStorefrontUnlockFeeGhs } from "@/lib/env";
import { initializePaystackTransaction } from "@/lib/paystack";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await getUserById(session.userId);
    if (!user) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    if (user.storefront_unlocked) {
      return NextResponse.json({ alreadyUnlocked: true });
    }

    const env = getEnv();
    if (!env.PAYSTACK_SECRET_KEY) {
      return NextResponse.json(
        { error: "PAYSTACK_SECRET_KEY is not configured." },
        { status: 500 }
      );
    }

    const feeGhs = getStorefrontUnlockFeeGhs();
    const amountPesewas = toPesewas(feeGhs);
    const ref = generateOrderId("UNLOCK");

    await createWalletTransaction({
      user_id: user.id,
      type: "PURCHASE",
      amount_pesewas: amountPesewas,
      reference: ref,
      description: `Standalone Storefront unlock fee (GHS ${feeGhs.toFixed(2)})`,
      status: "PENDING",
    });

    const appUrl = getAppUrl(env);
    const paystack = await initializePaystackTransaction(env.PAYSTACK_SECRET_KEY, {
      email: user.email,
      amountPesewas,
      reference: ref,
      callbackUrl: `${appUrl}/agent?unlock_ref=${encodeURIComponent(ref)}`,
      metadata: {
        type: "STOREFRONT_UNLOCK",
        user_id: user.id,
      },
    });

    return NextResponse.json({
      reference: ref,
      authorization_url: paystack.data?.authorization_url,
      amountPesewas,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unlock failed" },
      { status: 500 }
    );
  }
}
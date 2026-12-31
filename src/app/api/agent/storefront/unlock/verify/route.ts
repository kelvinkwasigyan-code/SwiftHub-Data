import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import { getUserById, logAuditEvent, updateUserFields } from "@/lib/db";
import { getEnv, getStorefrontUnlockFeeGhs } from "@/lib/env";
import { toPesewas } from "@/lib/catalog";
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
    const expectedPesewas = toPesewas(getStorefrontUnlockFeeGhs());

    if (
      !verify.status ||
      !tx ||
      tx.status !== "success" ||
      tx.currency !== "GHS" ||
      tx.amount < expectedPesewas
    ) {
      return NextResponse.json(
        { error: "Storefront unlock payment not confirmed." },
        { status: 402 }
      );
    }

    const user = await getUserById(session.userId);
    if (!user) {
      return NextResponse.json({ error: "Account not found" }, { status: 404 });
    }

    await updateUserFields(user.id, { storefront_unlocked: true });
    await logAuditEvent({
      actor: user.email,
      action: "STOREFRONT_UNLOCKED",
      details: `Unlocked /shop/${user.store_slug} via Paystack ${reference}`,
    });

    return NextResponse.json({ ok: true, storefront_unlocked: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unlock verification failed" },
      { status: 500 }
    );
  }
}
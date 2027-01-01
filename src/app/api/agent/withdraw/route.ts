import { NextResponse } from "next/server";
import { alertAdmin } from "@/lib/alerts";
import { sendPayoutRequestTelegramAlert } from "@/lib/telegram";
import { getSessionFromCookies } from "@/lib/auth";
import { normalizeGhanaPhone, toPesewas } from "@/lib/catalog";
import { getUserById, requestProfitWithdrawalAtomic } from "@/lib/db";
import { getEnv } from "@/lib/env";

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

    const body = (await req.json()) as {
      amountGhs?: number;
      momoNumber?: string;
      momoNetwork?: string;
    };

    const amountGhs = Number(body.amountGhs ?? 0);
    if (!Number.isFinite(amountGhs) || amountGhs < 5) {
      return NextResponse.json(
        { error: "Minimum withdrawal amount is GHS 5.00." },
        { status: 400 }
      );
    }

    const momo = normalizeGhanaPhone(body.momoNumber || "");
    if (!momo) {
      return NextResponse.json(
        { error: "Enter a valid 10-digit Ghana MoMo number." },
        { status: 400 }
      );
    }

    const momoNetwork = (body.momoNetwork || "MTN").trim().toUpperCase();
    const amountPesewas = toPesewas(amountGhs);

    const payout = await requestProfitWithdrawalAtomic({
      userId: user.id,
      amountPesewas,
      momoNumber: momo,
      momoNetwork,
    });

    await sendPayoutRequestTelegramAlert({
      agentName: user.full_name,
      amountGhs,
      momoNumber: momo,
      momoNetwork,
      remainingUnpaidGhs: Math.max(0, (user.unpaid_profit_pesewas || 0) / 100 - amountGhs),
      ref: payout.id,
    });
    await alertAdmin(
      getEnv(),
      "New Profit Withdrawal Request",
      `Agent ${user.full_name} (${user.email}) requested GHS ${amountGhs.toFixed(2)} to ${momo} (${momoNetwork}). Ref: ${payout.id}`
    );

    return NextResponse.json({ ok: true, payout });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Withdrawal request failed" },
      { status: 400 }
    );
  }
}
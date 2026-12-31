import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { toPesewas } from "@/lib/catalog";
import { getEnv } from "@/lib/env";
import { adminAdjustCustomerWallet } from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ phone: string }> }
) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { phone } = await context.params;
    const body = (await req.json()) as {
      direction?: "credit" | "debit";
      amountGhs?: number;
      reason?: string;
    };

    const amountGhs = Number(body.amountGhs ?? 0);
    if (!Number.isFinite(amountGhs) || amountGhs <= 0) {
      return NextResponse.json({ error: "Invalid amount." }, { status: 400 });
    }

    const reason = (body.reason || "").trim();
    if (reason.length < 3) {
      return NextResponse.json(
        { error: "A reason note is required for every manual wallet adjustment." },
        { status: 400 }
      );
    }

    const pesewas = toPesewas(amountGhs);
    const deltaPesewas = body.direction === "debit" ? -pesewas : pesewas;

    const result = await adminAdjustCustomerWallet({
      phoneNumber: phone,
      deltaPesewas,
      reason,
    });

    return NextResponse.json({ ok: true, balancePesewas: result.balancePesewas });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Adjustment failed" },
      { status: 400 }
    );
  }
}
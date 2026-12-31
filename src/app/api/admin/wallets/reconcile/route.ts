import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getEnv } from "@/lib/env";
import { listAllCustomerWallets, reconcileCustomerWallet } from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const wallets = await listAllCustomerWallets();
    const results = await Promise.all(
      wallets.map((w) => reconcileCustomerWallet(w.phone_number))
    );
    const mismatches = results.filter((r) => r.driftPesewas !== 0);

    return NextResponse.json({
      checkedCount: results.length,
      mismatchCount: mismatches.length,
      mismatches,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Reconciliation failed" },
      { status: 500 }
    );
  }
}
import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getEnv } from "@/lib/env";
import {
  getWalletByPhone,
  listCustomerTransactions,
  reconcileCustomerWallet,
  sanitizeWalletProfile,
} from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ phone: string }> }
) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { phone } = await context.params;
    const wallet = await getWalletByPhone(phone);
    if (!wallet) {
      return NextResponse.json({ error: "Wallet not found" }, { status: 404 });
    }

    const [transactions, reconciliation] = await Promise.all([
      listCustomerTransactions(phone, 100),
      reconcileCustomerWallet(phone),
    ]);

    return NextResponse.json({
      wallet: sanitizeWalletProfile(wallet),
      transactions,
      reconciliation,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load ledger" },
      { status: 500 }
    );
  }
}
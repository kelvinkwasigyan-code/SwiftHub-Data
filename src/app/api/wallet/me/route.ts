import { NextResponse } from "next/server";
import { getWalletSessionFromCookies } from "@/lib/walletAuth";
import {
  getWalletByPhone,
  listCustomerTransactions,
  sanitizeWalletProfile,
} from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getWalletSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }

    const wallet = await getWalletByPhone(session.phoneNumber);
    if (!wallet) {
      return NextResponse.json({ error: "Wallet not found" }, { status: 404 });
    }

    const transactions = await listCustomerTransactions(wallet.phone_number, 50);
    return NextResponse.json({
      wallet: sanitizeWalletProfile(wallet),
      transactions,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load wallet" },
      { status: 500 }
    );
  }
}
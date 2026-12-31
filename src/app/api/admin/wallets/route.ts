import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getEnv } from "@/lib/env";
import { listAllCustomerWallets, sanitizeWalletProfile } from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const url = new URL(req.url);
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();

    const all = await listAllCustomerWallets();
    const totalUsers = all.length;
    const totalBalancePesewas = all.reduce(
      (sum, w) => sum + Number(w.balance_pesewas || 0),
      0
    );
    const totalDepositedPesewas = all.reduce(
      (sum, w) => sum + Number(w.total_deposited_pesewas || 0),
      0
    );

    const filtered = q
      ? all.filter(
          (w) =>
            w.phone_number.includes(q) ||
            w.full_name.toLowerCase().includes(q) ||
            (w.email || "").toLowerCase().includes(q)
        )
      : all;

    return NextResponse.json({
      stats: {
        totalUsers,
        totalBalancePesewas,
        totalDepositedPesewas,
      },
      wallets: filtered.map(sanitizeWalletProfile),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load wallets" },
      { status: 500 }
    );
  }
}
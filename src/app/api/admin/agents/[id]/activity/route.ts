import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import {
  getUserById,
  listOrdersByUser,
  listUserPayouts,
  listUserWalletTransactions,
} from "@/lib/db";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const agent = await getUserById(id);
    if (!agent) {
      return NextResponse.json({ error: "Agent not found" }, { status: 404 });
    }

    const [orders, transactions, payouts] = await Promise.all([
      listOrdersByUser(agent.id, 60),
      listUserWalletTransactions(agent.id, 60),
      listUserPayouts(agent.id),
    ]);

    return NextResponse.json({
      agent: {
        id: agent.id,
        email: agent.email,
        full_name: agent.full_name,
        phone: agent.phone,
        store_slug: agent.store_slug,
        storefront_unlocked: agent.storefront_unlocked,
        is_suspended: agent.is_suspended,
        wallet_balance_pesewas: agent.wallet_balance_pesewas,
        self_funded_pesewas: agent.self_funded_pesewas,
        admin_funded_pesewas: agent.admin_funded_pesewas,
        unpaid_profit_pesewas: agent.unpaid_profit_pesewas,
      },
      orders,
      transactions,
      payouts,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load activity" },
      { status: 500 }
    );
  }
}
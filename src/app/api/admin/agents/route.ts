import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { listAllAgents, listOrders } from "@/lib/db";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const [agents, orders] = await Promise.all([
      listAllAgents(),
      listOrders(500),
    ]);

    const todayStr = new Date().toISOString().slice(0, 10);

    const enriched = agents.map((a) => {
      const agentOrders = orders.filter(
        (o) => o.user_id === a.id || o.agent_id === a.id
      );
      const ordersToday = agentOrders.filter((o) =>
        o.created_at.startsWith(todayStr)
      ).length;
      const deliveredCount = agentOrders.filter(
        (o) => o.status === "DELIVERED"
      ).length;

      return {
        id: a.id,
        email: a.email,
        username: a.username,
        full_name: a.full_name,
        phone: a.phone,
        store_slug: a.store_slug,
        store_name: a.store_name,
        storefront_unlocked: a.storefront_unlocked,
        is_suspended: a.is_suspended,
        wallet_balance_pesewas: a.wallet_balance_pesewas,
        self_funded_pesewas: a.self_funded_pesewas,
        admin_funded_pesewas: a.admin_funded_pesewas,
        unpaid_profit_pesewas: a.unpaid_profit_pesewas,
        ordersToday,
        totalOrders: agentOrders.length,
        deliveredCount,
        created_at: a.created_at,
      };
    });

    // Sort by daily activity (most orders today first)
    enriched.sort((a, b) => b.ordersToday - a.ordersToday || b.totalOrders - a.totalOrders);

    return NextResponse.json({ agents: enriched });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load agents" },
      { status: 500 }
    );
  }
}
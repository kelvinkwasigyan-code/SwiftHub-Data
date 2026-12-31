import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { listAllAgents, listAllPayouts } from "@/lib/db";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const [payouts, agents] = await Promise.all([
      listAllPayouts(),
      listAllAgents(),
    ]);

    const agentMap = new Map(agents.map((a) => [a.id, a]));
    const totalUnpaidProfitPesewas = agents.reduce(
      (sum, a) => sum + Number(a.unpaid_profit_pesewas || 0),
      0
    );

    const enriched = payouts.map((p) => {
      const a = agentMap.get(p.user_id);
      return {
        ...p,
        agent_name: a?.full_name || "Agent",
        agent_email: a?.email || "",
      };
    });

    return NextResponse.json({
      totalUnpaidProfitPesewas,
      payouts: enriched,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load payouts" },
      { status: 500 }
    );
  }
}
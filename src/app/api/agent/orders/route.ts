import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import { listOrdersByUser } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const orders = await listOrdersByUser(session.userId, 60);

    // Strip internal upstream supplier names, wholesale costs, and raw supplier errors
    const sanitized = orders.map((o) => ({
      id: o.id,
      service_type: o.service_type,
      network: o.network,
      package_name: o.package_name,
      recipient_phone: o.recipient_phone,
      amount_pesewas: o.amount_pesewas,
      agent_profit_pesewas: o.agent_profit_pesewas,
      status: o.status,
      agent_refunded: o.agent_refunded,
      failure_reason:
        o.status === "AWAITING_DISPATCH"
          ? "Order queued for processing"
          : o.failure_reason,
      created_at: o.created_at,
    }));

    return NextResponse.json({ orders: sanitized });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load orders" },
      { status: 500 }
    );
  }
}
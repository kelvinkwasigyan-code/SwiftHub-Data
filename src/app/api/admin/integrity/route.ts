import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getSupabase } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { getWholesaleCostGhs } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = getSupabase();
    const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();

    const [ordersRes, usersRes, custWalletsRes, critAuditRes] = await Promise.all([
      supabase
        .from("orders")
        .select(
          "id, package_name, bundle_code, quantity, recipient_phone, subtotal_pesewas, amount_pesewas, status, supplier_order_id, wallet_refunded, agent_refunded, created_at, updated_at"
        )
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("users")
        .select("id, full_name, email, wallet_balance_pesewas")
        .lt("wallet_balance_pesewas", 0),
      supabase
        .from("customer_wallets")
        .select("phone_number, full_name, balance_pesewas")
        .lt("balance_pesewas", 0),
      supabase
        .from("audit_logs")
        .select("*")
        .ilike("action", "%CRITICAL_MONEY_LOSS%")
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    const orders = (ordersRes.data || []) as Array<{
      id: string;
      package_name: string;
      bundle_code: string | null;
      quantity: number;
      recipient_phone: string | null;
      subtotal_pesewas: number;
      amount_pesewas: number;
      status: string;
      supplier_order_id: string | null;
      wallet_refunded: boolean;
      agent_refunded: boolean;
      created_at: string;
      updated_at: string;
    }>;

    const refundedWithProviderId = orders.filter(
      (o) => (o.wallet_refunded || o.agent_refunded) && Boolean(o.supplier_order_id)
    );
    const deliveredAndRefunded = orders.filter(
      (o) => o.status === "DELIVERED" && (o.wallet_refunded || o.agent_refunded)
    );
    const belowCostOrders = orders.filter((o) => {
      if (!o.bundle_code) return false;
      const costPesewas = Math.round(
        getWholesaleCostGhs(o.bundle_code) * Math.max(1, o.quantity || 1) * 100
      );
      const chargedPesewas = Number(o.subtotal_pesewas || o.amount_pesewas || 0);
      return costPesewas > 0 && chargedPesewas > 0 && chargedPesewas < costPesewas;
    });
    const stuckOrders = orders.filter(
      (o) =>
        (o.status === "PROCESSING_SUPPLIER" || o.status === "AWAITING_DISPATCH") &&
        o.updated_at < thirtyMinsAgo
    );

    return NextResponse.json({
      checkedAt: new Date().toISOString(),
      healthy:
        refundedWithProviderId.length === 0 &&
        deliveredAndRefunded.length === 0 &&
        (usersRes.data || []).length === 0 &&
        (custWalletsRes.data || []).length === 0 &&
        belowCostOrders.length === 0 &&
        (critAuditRes.data || []).length === 0,
      flags: {
        refundedWithProviderId,
        deliveredAndRefunded,
        negativeAgentWallets: usersRes.data || [],
        negativeCustomerWallets: custWalletsRes.data || [],
        belowCostOrders,
        stuckOrders,
        criticalMoneyLossAlerts: critAuditRes.data || [],
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Integrity audit failed" },
      { status: 500 }
    );
  }
}
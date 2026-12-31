import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import {
  getNetworkLocks,
  getUserById,
  listOrdersByUser,
  listUserPayouts,
  listUserReferralCommissions,
  listUserWalletTransactions,
} from "@/lib/db";
import { getAgentDepositFeePercent, getStorefrontUnlockFeeGhs } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await getUserById(session.userId);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const [orders, transactions, commissions, payouts, networkLocks] =
      await Promise.all([
        listOrdersByUser(user.id, 60),
        listUserWalletTransactions(user.id, 40),
        listUserReferralCommissions(user.id, 40),
        listUserPayouts(user.id),
        getNetworkLocks(),
      ]);

    // Never expose upstream supplier names or internal wholesale errors to agents
    const sanitizedOrders = orders.map((o) => ({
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

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        store_slug: user.store_slug,
        store_name: user.store_name,
        store_logo_url: user.store_logo_url,
        store_accent_color: user.store_accent_color,
        storefront_unlocked: user.storefront_unlocked,
        custom_dealer_prices_json: user.custom_dealer_prices_json,
        custom_selling_prices_json: user.custom_selling_prices_json,
        full_name: user.full_name,
        phone: user.phone,
        role: user.role,
        wallet_balance_pesewas: user.wallet_balance_pesewas,
        self_funded_pesewas: user.self_funded_pesewas,
        admin_funded_pesewas: user.admin_funded_pesewas,
        unpaid_profit_pesewas: user.unpaid_profit_pesewas,
        referral_code: user.referral_code,
      },
      storefrontUnlockFeeGhs: getStorefrontUnlockFeeGhs(),
      agentDepositFeePercent: getAgentDepositFeePercent(),
      networkLocks,
      orders: sanitizedOrders,
      transactions,
      commissions,
      payouts,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load dashboard" },
      { status: 500 }
    );
  }
}
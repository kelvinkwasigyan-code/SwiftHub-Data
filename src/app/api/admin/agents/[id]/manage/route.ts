import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { DATA_PACKAGES, toPesewas } from "@/lib/catalog";
import {
  createWalletTransaction,
  deleteUserById,
  generateOrderId,
  getUserById,
  logAuditEvent,
  updateUserFields,
} from "@/lib/db";
import { getEnv } from "@/lib/env";
import { assertPriceAboveWholesale } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export async function POST(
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

    const body = (await req.json()) as {
      action:
        | "fund_wallet"
        | "debit_wallet"
        | "set_dealer_prices"
        | "settle_profit"
        | "toggle_storefront"
        | "toggle_suspend"
        | "delete_agent";
      amountGhs?: number;
      note?: string;
      dealerPrices?: Record<string, number>;
    };

    if (body.action === "fund_wallet" || body.action === "debit_wallet") {
      const amountGhs = Number(body.amountGhs ?? 0);
      if (!Number.isFinite(amountGhs) || amountGhs <= 0) {
        return NextResponse.json({ error: "Invalid amount." }, { status: 400 });
      }
      const deltaPesewas = toPesewas(amountGhs);
      const isFund = body.action === "fund_wallet";
      const currentBal = Number(agent.wallet_balance_pesewas || 0);

      if (!isFund && currentBal < deltaPesewas) {
        return NextResponse.json(
          { error: "Debit exceeds current Stock Wallet balance." },
          { status: 400 }
        );
      }

      const nextBal = isFund ? currentBal + deltaPesewas : currentBal - deltaPesewas;
      const nextAdminFunded = isFund
        ? Number(agent.admin_funded_pesewas || 0) + deltaPesewas
        : Math.max(0, Number(agent.admin_funded_pesewas || 0) - deltaPesewas);

      await updateUserFields(agent.id, {
        wallet_balance_pesewas: nextBal,
        admin_funded_pesewas: nextAdminFunded,
      });

      await createWalletTransaction({
        user_id: agent.id,
        type: isFund ? "TOPUP" : "PURCHASE",
        amount_pesewas: isFund ? deltaPesewas : -deltaPesewas,
        reference: generateOrderId("ADM"),
        description:
          body.note?.trim() ||
          `Admin ${isFund ? "credit" : "debit"} (GHS ${amountGhs.toFixed(2)})`,
        status: "COMPLETED",
      });

      await logAuditEvent({
        actor: "ADMIN",
        action: body.action.toUpperCase(),
        details: `${agent.email}: GHS ${amountGhs.toFixed(2)}`,
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "set_dealer_prices" && body.dealerPrices) {
      const validated: Record<string, number> = {};
      for (const [bundleCode, rawPrice] of Object.entries(body.dealerPrices)) {
        const pkg = DATA_PACKAGES.find((p) => p.bundleCode === bundleCode);
        if (!pkg) continue;
        // Wholesale floor safeguard: ~80% of standard agentPriceGhs
        const wholesaleFloor = Number((pkg.agentPriceGhs * 0.8).toFixed(2));
        assertPriceAboveWholesale(Number(rawPrice), wholesaleFloor, pkg.name);
        validated[bundleCode] = Number(Number(rawPrice).toFixed(2));
      }
      await updateUserFields(agent.id, {
        custom_dealer_prices_json: JSON.stringify(validated),
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "settle_profit") {
      await updateUserFields(agent.id, { unpaid_profit_pesewas: 0 });
      await logAuditEvent({
        actor: "ADMIN",
        action: "PROFIT_SETTLED",
        details: `Settled unpaid profit for ${agent.email}`,
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "toggle_storefront") {
      await updateUserFields(agent.id, {
        storefront_unlocked: !agent.storefront_unlocked,
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "toggle_suspend") {
      await updateUserFields(agent.id, {
        is_suspended: !agent.is_suspended,
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "delete_agent") {
      await deleteUserById(agent.id);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Agent action failed" },
      { status: 400 }
    );
  }
}
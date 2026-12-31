import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getSupabase, logAuditEvent } from "@/lib/db";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("orders")
      .delete()
      .eq("status", "FAILED_DELIVERY")
      .select("id");

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const count = (data || []).length;
    await logAuditEvent({
      actor: "ADMIN",
      action: "CLEAR_FAILED_ORDERS",
      details: `Cleared ${count} failed order(s)`,
    });

    return NextResponse.json({ ok: true, deletedCount: count });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to clear orders" },
      { status: 500 }
    );
  }
}
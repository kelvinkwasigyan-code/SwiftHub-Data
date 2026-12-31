import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getAdminSetting, listAdminSessions } from "@/lib/adminDb";
import { alertAdmin } from "@/lib/alerts";
import { getSupabase, logAuditEvent } from "@/lib/db";
import { getEnv } from "@/lib/env";
import {
  getSecurityConfig,
  saveSecurityConfig,
  type SecurityConfig,
} from "@/lib/securitySettings";

export const dynamic = "force-dynamic";

function maskKeyStatus(value?: string | null, label?: string) {
  const trimmed = value?.trim() || "";
  if (!trimmed) {
    return { configured: false, masked: "Not configured", detail: label || "Missing" };
  }
  const prefix = trimmed.slice(0, 6);
  const suffix = trimmed.length > 10 ? trimmed.slice(-4) : "";
  return {
    configured: true,
    masked: `${prefix}••••${suffix}`,
    detail: label || "Active",
  };
}

export async function GET(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = getSupabase();
    const [securityConfig, twoFa, sessions, adminsRes, agentsRes, eventsRes] =
      await Promise.all([
        getSecurityConfig(),
        getAdminSetting<{ enabled: boolean }>("admin_2fa"),
        listAdminSessions(),
        supabase
          .from("users")
          .select("id, full_name, email, phone, role, is_active, created_at")
          .eq("role", "ADMIN")
          .limit(10),
        supabase
          .from("users")
          .select("id, full_name, email, phone, is_active, storefront_unlocked, created_at")
          .eq("role", "AGENT")
          .order("created_at", { ascending: false })
          .limit(25),
        supabase
          .from("audit_logs")
          .select("id, actor, action, details, created_at")
          .order("created_at", { ascending: false })
          .limit(30),
      ]);

    const secretsAudit = [
      {
        name: "Paystack Secret Key",
        ...maskKeyStatus(env.PAYSTACK_SECRET_KEY, "HMAC-SHA512 webhook verification"),
      },
      {
        name: "Bundle Server API Key",
        ...maskKeyStatus(env.BUNDLE_SERVER_API_KEY, "Bearer wholesale dispatch"),
      },
      {
        name: "Bundle Server Webhook Secret",
        ...maskKeyStatus(
          env.BUNDLE_SERVER_WEBHOOK_SECRET,
          "HMAC-SHA256 x-bundleserver-signature"
        ),
      },
      {
        name: "Admin Session Secret",
        ...maskKeyStatus(
          env.SESSION_SECRET || process.env.ADMIN_SESSION_SECRET,
          "Signed HTTP-only cookie"
        ),
      },
      {
        name: "SwiftCare AI (Gemini)",
        ...maskKeyStatus(process.env.GEMINI_API_KEY, "Server-side read-only assistant"),
      },
      {
        name: "Resend Email Key",
        ...maskKeyStatus(process.env.RESEND_API_KEY, "Transactional & ops email"),
      },
    ];

    return NextResponse.json({
      securityConfig,
      twoFaEnabled: Boolean(twoFa?.enabled),
      sessions,
      admins: adminsRes.data || [],
      agents: agentsRes.data || [],
      secretsAudit,
      securityEvents: eventsRes.data || [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load security center" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as {
      action?: "save_policy" | "revoke_all_sessions" | "toggle_agent_status";
      securityConfig?: SecurityConfig;
      agentId?: string;
      isActive?: boolean;
    };

    const supabase = getSupabase();

    if (body.action === "revoke_all_sessions") {
      await supabase.from("admin_sessions").update({ revoked: true }).eq("revoked", false);
      await logAuditEvent({
        actor: "ADMIN",
        action: "ADMIN_SESSIONS_REVOKED_ALL",
        details: "Revoked all active admin sessions from Security Center",
      });
      return NextResponse.json({ ok: true, message: "All active admin sessions revoked." });
    }

    if (body.action === "toggle_agent_status" && body.agentId) {
      const nextActive = Boolean(body.isActive);
      const { error } = await supabase
        .from("users")
        .update({ is_active: nextActive })
        .eq("id", body.agentId)
        .eq("role", "AGENT");
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      await logAuditEvent({
        actor: "ADMIN",
        action: nextActive ? "AGENT_ACCESS_RESTORED" : "AGENT_ACCESS_SUSPENDED",
        details: `Agent ${body.agentId} set to ${nextActive ? "ACTIVE" : "SUSPENDED"}`,
      });
      return NextResponse.json({
        ok: true,
        message: `Agent access ${nextActive ? "activated" : "suspended"}.`,
      });
    }

    if (body.securityConfig) {
      const prev = await getSecurityConfig();
      const saved = await saveSecurityConfig(body.securityConfig);

      const freezeChanged =
        prev.emergencyFreeze.freezePayouts !== saved.emergencyFreeze.freezePayouts ||
        prev.emergencyFreeze.freezeWalletCredits !== saved.emergencyFreeze.freezeWalletCredits;

      await logAuditEvent({
        actor: "ADMIN",
        action: freezeChanged ? "EMERGENCY_FREEZE_UPDATED" : "SECURITY_POLICY_UPDATED",
        details: [
          `2FA_REQUIRED=${saved.require2faForAdmin}`,
          `PAYOUT_FREEZE=${saved.emergencyFreeze.freezePayouts}`,
          `WALLET_CREDIT_FREEZE=${saved.emergencyFreeze.freezeWalletCredits}`,
          `LARGE_PAYOUT_GUARD=GHS_${saved.largePayoutGuard.thresholdGhs}`,
          `LOGIN_LIMIT=${saved.rateLimiting.loginMaxAttemptsPer15m}/15m`,
        ].join(" | "),
      });

      if (
        freezeChanged &&
        (saved.emergencyFreeze.freezePayouts || saved.emergencyFreeze.freezeWalletCredits)
      ) {
        await alertAdmin(
          env,
          "Emergency Freeze Activated",
          `Payouts frozen: ${saved.emergencyFreeze.freezePayouts} | Wallet credits frozen: ${saved.emergencyFreeze.freezeWalletCredits} | Reason: ${saved.emergencyFreeze.freezeReason}`
        );
      }

      return NextResponse.json({ ok: true, securityConfig: saved });
    }

    return NextResponse.json({ error: "Invalid security action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Security update failed" },
      { status: 500 }
    );
  }
}

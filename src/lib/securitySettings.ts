import { getSupabase } from "./db";
import { getAdminSetting, setAdminSetting } from "./adminDb";

export interface RbacRoleConfig {
  id: "SUPER_ADMIN" | "OPERATIONS_LEAD" | "FINANCE_REVIEWER" | "SUPPORT_AGENT";
  name: string;
  description: string;
  permissions: {
    dispatch: boolean;
    wallets: boolean;
    payouts: boolean;
    pricing: boolean;
    security: boolean;
  };
}

export interface SecurityConfig {
  require2faForAdmin: boolean;
  rateLimiting: {
    loginMaxAttemptsPer15m: number;
    chatRequestsPerMin: number;
    checkoutBurstPerMin: number;
  };
  largePayoutGuard: {
    enabled: boolean;
    thresholdGhs: number;
    require2faAboveThreshold: boolean;
  };
  emergencyFreeze: {
    freezePayouts: boolean;
    freezeWalletCredits: boolean;
    freezeReason: string;
    updatedAt?: string;
  };
  agentApiPolicy: {
    externalKeysEnabled: boolean;
    requireStorefrontUnlock: boolean;
  };
  rbacRoles: RbacRoleConfig[];
  updatedAt?: string;
}

export const DEFAULT_SECURITY_CONFIG: SecurityConfig = {
  require2faForAdmin: false,
  rateLimiting: {
    loginMaxAttemptsPer15m: 8,
    chatRequestsPerMin: 20,
    checkoutBurstPerMin: 12,
  },
  largePayoutGuard: {
    enabled: true,
    thresholdGhs: 500,
    require2faAboveThreshold: true,
  },
  emergencyFreeze: {
    freezePayouts: false,
    freezeWalletCredits: false,
    freezeReason: "Routine security verification in progress.",
  },
  agentApiPolicy: {
    externalKeysEnabled: false,
    requireStorefrontUnlock: true,
  },
  rbacRoles: [
    {
      id: "SUPER_ADMIN",
      name: "Super Admin",
      description: "Full operations, pricing, payouts, and security authority",
      permissions: { dispatch: true, wallets: true, payouts: true, pricing: true, security: true },
    },
    {
      id: "OPERATIONS_LEAD",
      name: "Operations Lead",
      description: "Orders, carrier killswitches, and manual dispatch",
      permissions: { dispatch: true, wallets: true, payouts: false, pricing: false, security: false },
    },
    {
      id: "FINANCE_REVIEWER",
      name: "Finance Reviewer",
      description: "Customer wallet reconciliation and agent payout approvals",
      permissions: { dispatch: false, wallets: true, payouts: true, pricing: false, security: false },
    },
    {
      id: "SUPPORT_AGENT",
      name: "Support Agent",
      description: "Read-only order tracking and customer escalations",
      permissions: { dispatch: false, wallets: false, payouts: false, pricing: false, security: false },
    },
  ],
};

const SECURITY_CONFIG_KEY = "security_config";

export async function getSecurityConfig(): Promise<SecurityConfig> {
  const supabase = getSupabase();
  try {
    const { data, error } = await supabase
      .from("store_settings")
      .select("value_json, updated_at")
      .eq("key", SECURITY_CONFIG_KEY)
      .maybeSingle();

    if (!error && data?.value_json) {
      const parsed = JSON.parse(String(data.value_json)) as Partial<SecurityConfig>;
      return {
        ...DEFAULT_SECURITY_CONFIG,
        ...parsed,
        rateLimiting: {
          ...DEFAULT_SECURITY_CONFIG.rateLimiting,
          ...(parsed.rateLimiting || {}),
        },
        largePayoutGuard: {
          ...DEFAULT_SECURITY_CONFIG.largePayoutGuard,
          ...(parsed.largePayoutGuard || {}),
        },
        emergencyFreeze: {
          ...DEFAULT_SECURITY_CONFIG.emergencyFreeze,
          ...(parsed.emergencyFreeze || {}),
        },
        agentApiPolicy: {
          ...DEFAULT_SECURITY_CONFIG.agentApiPolicy,
          ...(parsed.agentApiPolicy || {}),
        },
        rbacRoles:
          Array.isArray(parsed.rbacRoles) && parsed.rbacRoles.length > 0
            ? parsed.rbacRoles
            : DEFAULT_SECURITY_CONFIG.rbacRoles,
        updatedAt: data.updated_at || parsed.updatedAt,
      };
    }
  } catch {
    // fallback below
  }

  const fallback = await getAdminSetting<Partial<SecurityConfig>>(SECURITY_CONFIG_KEY);
  if (!fallback) return DEFAULT_SECURITY_CONFIG;
  return {
    ...DEFAULT_SECURITY_CONFIG,
    ...fallback,
    rateLimiting: {
      ...DEFAULT_SECURITY_CONFIG.rateLimiting,
      ...(fallback.rateLimiting || {}),
    },
    largePayoutGuard: {
      ...DEFAULT_SECURITY_CONFIG.largePayoutGuard,
      ...(fallback.largePayoutGuard || {}),
    },
    emergencyFreeze: {
      ...DEFAULT_SECURITY_CONFIG.emergencyFreeze,
      ...(fallback.emergencyFreeze || {}),
    },
    agentApiPolicy: {
      ...DEFAULT_SECURITY_CONFIG.agentApiPolicy,
      ...(fallback.agentApiPolicy || {}),
    },
    rbacRoles:
      Array.isArray(fallback.rbacRoles) && fallback.rbacRoles.length > 0
        ? fallback.rbacRoles
        : DEFAULT_SECURITY_CONFIG.rbacRoles,
  };
}

export async function saveSecurityConfig(config: SecurityConfig): Promise<SecurityConfig> {
  const now = new Date().toISOString();
  const next: SecurityConfig = {
    ...DEFAULT_SECURITY_CONFIG,
    ...config,
    updatedAt: now,
  };

  const supabase = getSupabase();
  const { error } = await supabase.from("store_settings").upsert({
    key: SECURITY_CONFIG_KEY,
    value_json: JSON.stringify(next),
    updated_at: now,
  });

  if (error) {
    await setAdminSetting(SECURITY_CONFIG_KEY, next);
  }
  return next;
}

import { getSupabase } from "./db";
import { getAdminSetting, setAdminSetting } from "./adminDb";

export type NetworkHealthStatus = "ONLINE" | "SLOW" | "DOWN";

export interface StoreSettings {
  operations: {
    maintenanceMode: boolean;
    maintenanceMessage: string;
    networkStatus: {
      MTN: NetworkHealthStatus;
      TELECEL: NetworkHealthStatus;
      AIRTELTIGO: NetworkHealthStatus;
    };
    banner: {
      active: boolean;
      target: "ALL" | "STOREFRONT" | "AGENT";
      message: string;
    };
    duplicateGuardEnabled: boolean;
    duplicateGuardWindowSeconds: number;
  };
  payments: {
    passPaystackFeeToCustomer: boolean;
    paystackFeePercent: number;
    minDepositGhs: number;
    maxDepositGhs: number;
    minPayoutGhs: number;
    maxPayoutGhs: number;
    checkerMarkupGhs: number;
    subscriptionMarkupGhs: number;
  };
  fulfillment: {
    stockWarningThresholdGhs: number;
    stockCriticalThresholdGhs: number;
    autoRefundConfirmedFailure: boolean;
    holdOnLowWholesaleBalance: boolean;
  };
  alerts: {
    telegramEnabled: boolean;
    emailEnabled: boolean;
    alertOnFailedOrder: boolean;
    alertOnLowStock: boolean;
    alertOnPayoutRequest: boolean;
    alertEmailRecipient: string;
  };
  support: {
    whatsappPrimary: string;
    whatsappSecondary: string;
    supportEmail: string;
    operatingHours: string;
    whatsappChannelUrl: string;
  };
  updatedAt?: string;
}

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  operations: {
    maintenanceMode: false,
    maintenanceMessage:
      "We are performing scheduled maintenance. Please check back shortly.",
    networkStatus: {
      MTN: "ONLINE",
      TELECEL: "ONLINE",
      AIRTELTIGO: "ONLINE",
    },
    banner: {
      active: false,
      target: "ALL",
      message: "",
    },
    duplicateGuardEnabled: true,
    duplicateGuardWindowSeconds: 120,
  },
  payments: {
    passPaystackFeeToCustomer: true,
    paystackFeePercent: 1.95,
    minDepositGhs: 5,
    maxDepositGhs: 5000,
    minPayoutGhs: 20,
    maxPayoutGhs: 10000,
    checkerMarkupGhs: 3,
    subscriptionMarkupGhs: 5,
  },
  fulfillment: {
    stockWarningThresholdGhs: 150,
    stockCriticalThresholdGhs: 50,
    autoRefundConfirmedFailure: true,
    holdOnLowWholesaleBalance: true,
  },
  alerts: {
    telegramEnabled: true,
    emailEnabled: true,
    alertOnFailedOrder: true,
    alertOnLowStock: true,
    alertOnPayoutRequest: true,
    alertEmailRecipient: "agbovesimon22@gmail.com",
  },
  support: {
    whatsappPrimary: "0246309543",
    whatsappSecondary: "0246947549",
    supportEmail: "agbovesimon22@gmail.com",
    operatingHours: "Mon - Sun, 7:00 AM - 10:00 PM GMT",
    whatsappChannelUrl: "",
  },
};

function clampNumber(val: unknown, fallback: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function normalizeNetworkStatus(val: unknown): NetworkHealthStatus {
  const upper = String(val || "").toUpperCase();
  if (upper === "SLOW" || upper === "DOWN") return upper;
  return "ONLINE";
}

export function sanitizeStoreSettings(
  input?: Partial<StoreSettings> | null,
  current: StoreSettings = DEFAULT_STORE_SETTINGS
): StoreSettings {
  const ops = input?.operations;
  const pay = input?.payments;
  const ful = input?.fulfillment;
  const alr = input?.alerts;
  const sup = input?.support;

  const targetRaw = String(ops?.banner?.target || current.operations.banner.target).toUpperCase();
  const bannerTarget: "ALL" | "STOREFRONT" | "AGENT" =
    targetRaw === "STOREFRONT" || targetRaw === "AGENT" ? targetRaw : "ALL";

  const warningGhs = clampNumber(
    ful?.stockWarningThresholdGhs,
    current.fulfillment.stockWarningThresholdGhs,
    1,
    100000
  );
  const criticalGhs = clampNumber(
    ful?.stockCriticalThresholdGhs,
    current.fulfillment.stockCriticalThresholdGhs,
    0,
    warningGhs
  );

  const minDeposit = clampNumber(pay?.minDepositGhs, current.payments.minDepositGhs, 1, 100000);
  const maxDeposit = clampNumber(
    pay?.maxDepositGhs,
    current.payments.maxDepositGhs,
    minDeposit,
    500000
  );
  const minPayout = clampNumber(pay?.minPayoutGhs, current.payments.minPayoutGhs, 1, 100000);
  const maxPayout = clampNumber(
    pay?.maxPayoutGhs,
    current.payments.maxPayoutGhs,
    minPayout,
    500000
  );

  return {
    operations: {
      maintenanceMode:
        ops?.maintenanceMode !== undefined
          ? Boolean(ops.maintenanceMode)
          : current.operations.maintenanceMode,
      maintenanceMessage: String(
        ops?.maintenanceMessage ?? current.operations.maintenanceMessage
      )
        .trim()
        .slice(0, 280),
      networkStatus: {
        MTN: normalizeNetworkStatus(
          ops?.networkStatus?.MTN ?? current.operations.networkStatus.MTN
        ),
        TELECEL: normalizeNetworkStatus(
          ops?.networkStatus?.TELECEL ?? current.operations.networkStatus.TELECEL
        ),
        AIRTELTIGO: normalizeNetworkStatus(
          ops?.networkStatus?.AIRTELTIGO ?? current.operations.networkStatus.AIRTELTIGO
        ),
      },
      banner: {
        active:
          ops?.banner?.active !== undefined
            ? Boolean(ops.banner.active)
            : current.operations.banner.active,
        target: bannerTarget,
        message: String(ops?.banner?.message ?? current.operations.banner.message)
          .trim()
          .slice(0, 280),
      },
      duplicateGuardEnabled:
        ops?.duplicateGuardEnabled !== undefined
          ? Boolean(ops.duplicateGuardEnabled)
          : current.operations.duplicateGuardEnabled,
      duplicateGuardWindowSeconds: clampNumber(
        ops?.duplicateGuardWindowSeconds,
        current.operations.duplicateGuardWindowSeconds,
        15,
        3600
      ),
    },
    payments: {
      passPaystackFeeToCustomer:
        pay?.passPaystackFeeToCustomer !== undefined
          ? Boolean(pay.passPaystackFeeToCustomer)
          : current.payments.passPaystackFeeToCustomer,
      paystackFeePercent: clampNumber(
        pay?.paystackFeePercent,
        current.payments.paystackFeePercent,
        0,
        10
      ),
      minDepositGhs: minDeposit,
      maxDepositGhs: maxDeposit,
      minPayoutGhs: minPayout,
      maxPayoutGhs: maxPayout,
      checkerMarkupGhs: clampNumber(
        pay?.checkerMarkupGhs,
        current.payments.checkerMarkupGhs,
        0,
        500
      ),
      subscriptionMarkupGhs: clampNumber(
        pay?.subscriptionMarkupGhs,
        current.payments.subscriptionMarkupGhs,
        0,
        500
      ),
    },
    fulfillment: {
      stockWarningThresholdGhs: warningGhs,
      stockCriticalThresholdGhs: criticalGhs,
      autoRefundConfirmedFailure:
        ful?.autoRefundConfirmedFailure !== undefined
          ? Boolean(ful.autoRefundConfirmedFailure)
          : current.fulfillment.autoRefundConfirmedFailure,
      holdOnLowWholesaleBalance:
        ful?.holdOnLowWholesaleBalance !== undefined
          ? Boolean(ful.holdOnLowWholesaleBalance)
          : current.fulfillment.holdOnLowWholesaleBalance,
    },
    alerts: {
      telegramEnabled:
        alr?.telegramEnabled !== undefined
          ? Boolean(alr.telegramEnabled)
          : current.alerts.telegramEnabled,
      emailEnabled:
        alr?.emailEnabled !== undefined
          ? Boolean(alr.emailEnabled)
          : current.alerts.emailEnabled,
      alertOnFailedOrder:
        alr?.alertOnFailedOrder !== undefined
          ? Boolean(alr.alertOnFailedOrder)
          : current.alerts.alertOnFailedOrder,
      alertOnLowStock:
        alr?.alertOnLowStock !== undefined
          ? Boolean(alr.alertOnLowStock)
          : current.alerts.alertOnLowStock,
      alertOnPayoutRequest:
        alr?.alertOnPayoutRequest !== undefined
          ? Boolean(alr.alertOnPayoutRequest)
          : current.alerts.alertOnPayoutRequest,
      alertEmailRecipient: String(
        alr?.alertEmailRecipient ?? current.alerts.alertEmailRecipient
      )
        .trim()
        .slice(0, 140),
    },
    support: {
      whatsappPrimary: String(sup?.whatsappPrimary ?? current.support.whatsappPrimary)
        .trim()
        .slice(0, 40),
      whatsappSecondary: String(
        sup?.whatsappSecondary ?? current.support.whatsappSecondary
      )
        .trim()
        .slice(0, 40),
      supportEmail: String(sup?.supportEmail ?? current.support.supportEmail)
        .trim()
        .slice(0, 140),
      operatingHours: String(sup?.operatingHours ?? current.support.operatingHours)
        .trim()
        .slice(0, 120),
      whatsappChannelUrl: String(
        sup?.whatsappChannelUrl ?? current.support.whatsappChannelUrl
      )
        .trim()
        .slice(0, 240),
    },
    updatedAt: new Date().toISOString(),
  };
}

const STORE_SETTINGS_KEY = "platform_config";

export async function getStoreSettings(): Promise<{
  settings: StoreSettings;
  storageTable: "store_settings" | "admin_settings_fallback";
}> {
  const supabase = getSupabase();
  try {
    const { data, error } = await supabase
      .from("store_settings")
      .select("value_json, updated_at")
      .eq("key", STORE_SETTINGS_KEY)
      .maybeSingle();

    if (!error && data?.value_json) {
      const parsed = JSON.parse(String(data.value_json)) as Partial<StoreSettings>;
      return {
        settings: {
          ...sanitizeStoreSettings(parsed),
          updatedAt: data.updated_at || parsed.updatedAt,
        },
        storageTable: "store_settings",
      };
    }

    if (error) {
      // Fallback if store_settings table hasn't been created yet
      const fallback = await getAdminSetting<Partial<StoreSettings>>("store_settings_v1");
      return {
        settings: sanitizeStoreSettings(fallback),
        storageTable: "admin_settings_fallback",
      };
    }
  } catch {
    const fallback = await getAdminSetting<Partial<StoreSettings>>("store_settings_v1");
    return {
      settings: sanitizeStoreSettings(fallback),
      storageTable: "admin_settings_fallback",
    };
  }

  return {
    settings: DEFAULT_STORE_SETTINGS,
    storageTable: "store_settings",
  };
}

export async function saveStoreSettings(settings: StoreSettings): Promise<{
  settings: StoreSettings;
  storageTable: "store_settings" | "admin_settings_fallback";
}> {
  const clean = sanitizeStoreSettings(settings);
  const supabase = getSupabase();
  const now = new Date().toISOString();
  clean.updatedAt = now;

  const { error } = await supabase.from("store_settings").upsert({
    key: STORE_SETTINGS_KEY,
    value_json: JSON.stringify(clean),
    updated_at: now,
  });

  if (error) {
    await setAdminSetting("store_settings_v1", clean);
    return { settings: clean, storageTable: "admin_settings_fallback" };
  }

  return { settings: clean, storageTable: "store_settings" };
}

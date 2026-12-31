import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getAdminSetting, setAdminSetting } from "@/lib/adminDb";
import { getSupabase, logAuditEvent } from "@/lib/db";
import { getEnv, getFulfillmentMode } from "@/lib/env";
import {
  getStoreSettings,
  saveStoreSettings,
  sanitizeStoreSettings,
  type StoreSettings,
} from "@/lib/storeSettings";

export const dynamic = "force-dynamic";

export interface AnnouncementItem {
  id: string;
  target: "ALL" | "STOREFRONT" | "AGENT";
  message: string;
  active: boolean;
  createdAt: string;
}

export async function GET(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = getSupabase();
    const [{ settings, storageTable }, opsConfig, announcement, recentAnnouncements, locksRes] =
      await Promise.all([
        getStoreSettings(),
        getAdminSetting<{
          lowBalanceAlertGhs: number;
          checkerMarkupGhs: number;
          subscriptionMarkupGhs: number;
        }>("ops_config"),
        getAdminSetting<AnnouncementItem>("announcement"),
        getAdminSetting<AnnouncementItem[]>("recent_announcements"),
        supabase.from("network_locks").select("network, is_locked, maintenance_message"),
      ]);

    const merged = sanitizeStoreSettings(settings);

    if (opsConfig) {
      if (merged.fulfillment.stockCriticalThresholdGhs === 50 && opsConfig.lowBalanceAlertGhs) {
        merged.fulfillment.stockCriticalThresholdGhs = opsConfig.lowBalanceAlertGhs;
      }
      if (opsConfig.checkerMarkupGhs !== undefined) {
        merged.payments.checkerMarkupGhs = opsConfig.checkerMarkupGhs;
      }
      if (opsConfig.subscriptionMarkupGhs !== undefined) {
        merged.payments.subscriptionMarkupGhs = opsConfig.subscriptionMarkupGhs;
      }
    }

    if (announcement) {
      merged.operations.banner = {
        active: Boolean(announcement.active),
        target: announcement.target,
        message: announcement.message,
      };
    }

    // Reflect active DB network_locks onto networkStatus
    const locks = (locksRes.data || []) as Array<{
      network: string;
      is_locked: boolean;
      maintenance_message: string | null;
    }>;
    for (const lock of locks) {
      const net = lock.network?.toUpperCase();
      if (net === "MTN" || net === "TELECEL" || net === "AIRTELTIGO") {
        if (lock.is_locked) {
          merged.operations.networkStatus[net] = "DOWN";
        }
      }
    }

    // Never echo raw secret keys back to UI
    return NextResponse.json({
      storeSettings: merged,
      storageTable,
      secretsStatus: {
        hasPaystackSecret: Boolean(env.PAYSTACK_SECRET_KEY),
        hasBundleServerKey: Boolean(env.BUNDLE_SERVER_API_KEY),
        hasBundleServerWebhookSecret: Boolean(env.BUNDLE_SERVER_WEBHOOK_SECRET),
        hasTelegramBot: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
        hasResendKey: Boolean(process.env.RESEND_API_KEY),
        fulfillmentMode: getFulfillmentMode(env),
        bundleServerBaseUrl: env.BUNDLE_SERVER_BASE_URL || "https://bundleserver.com",
      },
      opsConfig: {
        lowBalanceAlertGhs: merged.fulfillment.stockCriticalThresholdGhs,
        checkerMarkupGhs: merged.payments.checkerMarkupGhs,
        subscriptionMarkupGhs: merged.payments.subscriptionMarkupGhs,
      },
      announcement: announcement || null,
      recentAnnouncements: recentAnnouncements || [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load settings" },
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
      storeSettings?: Partial<StoreSettings>;
      opsConfig?: {
        lowBalanceAlertGhs: number;
        checkerMarkupGhs: number;
        subscriptionMarkupGhs: number;
      };
      announcement?: {
        target: "ALL" | "STOREFRONT" | "AGENT";
        message: string;
        active: boolean;
      };
    };

    const { settings: current } = await getStoreSettings();
    let nextSettings = sanitizeStoreSettings(body.storeSettings, current);

    if (body.opsConfig) {
      nextSettings = sanitizeStoreSettings(
        {
          fulfillment: {
            ...nextSettings.fulfillment,
            stockCriticalThresholdGhs: body.opsConfig.lowBalanceAlertGhs,
          },
          payments: {
            ...nextSettings.payments,
            checkerMarkupGhs: body.opsConfig.checkerMarkupGhs,
            subscriptionMarkupGhs: body.opsConfig.subscriptionMarkupGhs,
          },
        },
        nextSettings
      );
    }

    if (body.announcement) {
      nextSettings = sanitizeStoreSettings(
        {
          operations: {
            ...nextSettings.operations,
            banner: body.announcement,
          },
        },
        nextSettings
      );
    }

    const { settings: saved, storageTable } = await saveStoreSettings(nextSettings);

    // Keep legacy ops_config and announcement keys synced for Storefront & Agent Portal
    await setAdminSetting("ops_config", {
      lowBalanceAlertGhs: saved.fulfillment.stockCriticalThresholdGhs,
      checkerMarkupGhs: saved.payments.checkerMarkupGhs,
      subscriptionMarkupGhs: saved.payments.subscriptionMarkupGhs,
    });

    const bannerItem: AnnouncementItem = {
      id: `ANN-${Date.now().toString(36).toUpperCase()}`,
      target: saved.operations.banner.target,
      message: saved.operations.banner.message,
      active: saved.operations.banner.active,
      createdAt: new Date().toISOString(),
    };
    await setAdminSetting("announcement", bannerItem);
    if (bannerItem.message) {
      const recent =
        (await getAdminSetting<AnnouncementItem[]>("recent_announcements")) || [];
      const nextRecent = [
        bannerItem,
        ...recent.filter((r) => r.message !== bannerItem.message),
      ].slice(0, 6);
      await setAdminSetting("recent_announcements", nextRecent);
    }

    // Sync networkStatus & maintenanceMode to network_locks
    const supabase = getSupabase();
    const now = new Date().toISOString();
    const nets = ["MTN", "TELECEL", "AIRTELTIGO"] as const;
    for (const net of nets) {
      const isDown =
        saved.operations.maintenanceMode ||
        saved.operations.networkStatus[net] === "DOWN";
      await supabase.from("network_locks").upsert({
        network: net,
        is_locked: isDown,
        consecutive_failures: isDown ? 2 : 0,
        maintenance_message: isDown
          ? saved.operations.maintenanceMessage ||
            "Temporarily paused for carrier maintenance. Please check back shortly."
          : null,
        updated_at: now,
      });
    }

    await logAuditEvent({
      actor: "ADMIN",
      action: "STORE_SETTINGS_UPDATED",
      details: [
        `table=${storageTable}`,
        `maintenance=${saved.operations.maintenanceMode ? "ON" : "OFF"}`,
        `networks=MTN:${saved.operations.networkStatus.MTN},TELECEL:${saved.operations.networkStatus.TELECEL},AT:${saved.operations.networkStatus.AIRTELTIGO}`,
        `dupGuard=${saved.operations.duplicateGuardEnabled ? `${saved.operations.duplicateGuardWindowSeconds}s` : "OFF"}`,
        `paystackFee=${saved.payments.passPaystackFeeToCustomer ? `${saved.payments.paystackFeePercent}%` : "ABSORBED"}`,
        `stockThresholds=warn:${saved.fulfillment.stockWarningThresholdGhs}/crit:${saved.fulfillment.stockCriticalThresholdGhs}`,
        `alerts=tg:${saved.alerts.telegramEnabled},email:${saved.alerts.emailEnabled}`,
      ].join(" | "),
    });

    return NextResponse.json({
      ok: true,
      storeSettings: saved,
      storageTable,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save settings" },
      { status: 500 }
    );
  }
}

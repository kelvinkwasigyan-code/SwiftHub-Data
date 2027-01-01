"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_STORE_SETTINGS,
  type NetworkHealthStatus,
  type StoreSettings,
} from "@/lib/storeSettings";
import {
  DEFAULT_SECURITY_CONFIG,
  type SecurityConfig,
} from "@/lib/securitySettings";
import {
  getExistingPushSubscription,
  isPushSupported,
  subscribeBrowserToPush,
  unsubscribeBrowserFromPush,
} from "@/lib/webPushClient";

interface PricingRow {
  bundleCode: string;
  network: string;
  name: string;
  wholesaleGhs: number;
  wholesaleSource?: "provider" | "cached" | "fallback";
  retailGhs: number;
  agentGhs: number;
}

export function PricingTab() {
  const [unlocked, setUnlocked] = useState(false);
  const [password, setPassword] = useState("");
  const [packages, setPackages] = useState<PricingRow[]>([]);
  const [retailDraft, setRetailDraft] = useState<Record<string, string>>({});
  const [agentDraft, setAgentDraft] = useState<Record<string, string>>({});
  const [networkFilter, setNetworkFilter] = useState<"ALL" | "MTN" | "TELECEL" | "AIRTELTIGO">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [liveProviderCount, setLiveProviderCount] = useState<number>(0);
  const [apiTier, setApiTier] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: "warn" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadPricing = useCallback(async () => {
    const res = await fetch("/api/admin/pricing");
    if (res.ok) {
      const json = (await res.json()) as {
        packages: PricingRow[];
        liveProviderCount?: number;
        apiTier?: string | null;
      };
      setPackages(json.packages);
      setLiveProviderCount(json.liveProviderCount ?? 0);
      setApiTier(json.apiTier ?? null);
      const r: Record<string, string> = {};
      const a: Record<string, string> = {};
      for (const p of json.packages) {
        r[p.bundleCode] = String(p.retailGhs);
        a[p.bundleCode] = String(p.agentGhs);
      }
      setRetailDraft(r);
      setAgentDraft(a);
    }
  }, []);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/pricing/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const json = (await res.json()) as { unlocked?: boolean; error?: string };
      if (!res.ok || !json.unlocked) {
        setMsg({ type: "error", text: json.error || "Incorrect password." });
        return;
      }
      setUnlocked(true);
      setPassword("");
      await loadPricing();
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePricing(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const retail: Record<string, number> = {};
      const agent: Record<string, number> = {};
      for (const p of packages) {
        retail[p.bundleCode] = Number(retailDraft[p.bundleCode] ?? p.retailGhs);
        agent[p.bundleCode] = Number(agentDraft[p.bundleCode] ?? p.agentGhs);
      }
      const res = await fetch("/api/admin/pricing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retail, agent }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg({ type: "error", text: json.error || "Failed to save pricing." });
        return;
      }
      setMsg({ type: "warn", text: "Retail & Agent base prices updated!" });
      await loadPricing();
    } finally {
      setBusy(false);
    }
  }

  if (!unlocked) {
    return (
      <div
        style={{
          maxWidth: "440px",
          width: "100%",
          borderRadius: "16px",
          border: "1px solid #E2E8F0",
          background: "#FFFFFF",
          overflow: "hidden",
          boxShadow: "0 10px 28px -12px rgba(15, 23, 42, 0.14)",
          minWidth: 0,
        }}
      >
        <div
          style={{
            background: "linear-gradient(135deg, #0F172A 0%, #172554 100%)",
            color: "#FFFFFF",
            padding: "16px 20px",
            borderBottom: "2px solid #FFCC00",
          }}
        >
          <h2 style={{ margin: 0, fontSize: "1.02rem", fontWeight: 700 }}>
            Password-Locked Pricing Editor
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: "0.78rem", color: "#CBD5E1" }}>
            Confirm your Admin password to unlock Storefront retail &amp; Agent base price editing.
          </p>
        </div>
        <form onSubmit={handleUnlock} style={{ padding: "20px", display: "grid", gap: "12px" }}>
          <div>
            <label htmlFor="pricing-unlock-pw" className="field-label">
              Admin Password
            </label>
            <input
              id="pricing-unlock-pw"
              type="password"
              className="input"
              placeholder="Enter admin password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          {msg && (
            <div className={msg.type === "error" ? "alert-error" : "alert-warn"}>
              {msg.text}
            </div>
          )}
          <button
            type="submit"
            className="btn ops-btn-amber whitespace-nowrap"
            disabled={busy}
          >
            {busy ? "Verifying..." : "Unlock Pricing Editor"}
          </button>
        </form>
      </div>
    );
  }

  const filteredPackages = packages.filter((p) => {
    if (networkFilter !== "ALL" && p.network.toUpperCase() !== networkFilter) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.bundleCode.toLowerCase().includes(q) ||
        p.network.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const netBadge = (net: string) => {
    const u = net.toUpperCase();
    if (u === "MTN") return { bg: "#FEF9C3", color: "#854D0E", border: "#FDE047" };
    if (u === "TELECEL") return { bg: "#FEE2E2", color: "#991B1B", border: "#FCA5A5" };
    return { bg: "#DBEAFE", color: "#1E40AF", border: "#93C5FD" };
  };

  return (
    <form
      onSubmit={handleSavePricing}
      style={{ display: "grid", gap: "16px", minWidth: 0, maxWidth: "100%", overflowX: "hidden" }}
    >
      {/* Header Banner */}
      <div
        style={{
          background: "linear-gradient(135deg, #0F172A 0%, #172554 100%)",
          color: "#FFFFFF",
          borderRadius: "16px",
          padding: "16px 18px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800 }}>
            Pricing Matrix ({filteredPackages.length})
          </h2>
          <p style={{ margin: "3px 0 0", fontSize: "0.78rem", color: "#CBD5E1" }}>
            {liveProviderCount > 0
              ? `Live Bundle Server wholesale synced (${liveProviderCount} bundles${apiTier ? ` • ${apiTier} tier` : ""}).`
              : "Retail & Agent base prices are protected against selling below wholesale cost."}
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="whitespace-nowrap"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setMsg(null);
              try {
                await loadPricing();
                setMsg({ type: "warn", text: "Synced latest wholesale prices from Bundle Server." });
              } finally {
                setBusy(false);
              }
            }}
            style={{
              height: "36px",
              padding: "0 12px",
              borderRadius: "10px",
              border: "1px solid rgba(255,255,255,0.22)",
              background: "rgba(255,255,255,0.08)",
              color: "#FFFFFF",
              fontSize: "0.8rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Sync Provider Cost
          </button>
          <button
            type="button"
            className="whitespace-nowrap"
            onClick={() => setUnlocked(false)}
            style={{
              height: "36px",
              padding: "0 12px",
              borderRadius: "10px",
              border: "1px solid rgba(255,255,255,0.22)",
              background: "rgba(255,255,255,0.08)",
              color: "#FFFFFF",
              fontSize: "0.8rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Lock
          </button>
          <button
            type="submit"
            className="btn ops-btn-amber whitespace-nowrap"
            disabled={busy}
          >
            {busy ? "Saving..." : "Save All Prices"}
          </button>
        </div>
      </div>

      {msg && (
        <div className={msg.type === "error" ? "alert-error" : "alert-warn"}>
          {msg.text}
        </div>
      )}

      {/* Filter & Search Bar */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "10px",
          alignItems: "center",
          justifyContent: "space-between",
          minWidth: 0,
        }}
      >
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
          {(["ALL", "MTN", "TELECEL", "AIRTELTIGO"] as const).map((net) => {
            const active = networkFilter === net;
            return (
              <button
                key={net}
                type="button"
                className={`btn btn-sm whitespace-nowrap ${
                  active ? "btn-dark" : "btn-outline"
                }`}
                onClick={() => setNetworkFilter(net)}
              >
                {net === "AIRTELTIGO" ? "AT" : net}
              </button>
            );
          })}
        </div>
        <input
          type="search"
          className="input"
          placeholder="Search package..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{ maxWidth: "240px", flex: "1 1 180px" }}
        />
      </div>

      {/* Zero-Horizontal-Scroll Responsive Card Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 270px), 1fr))",
          gap: "12px",
          minWidth: 0,
        }}
      >
        {filteredPackages.map((p) => {
          const badge = netBadge(p.network);
          const retailVal = Number(retailDraft[p.bundleCode] ?? p.retailGhs);
          const agentVal = Number(agentDraft[p.bundleCode] ?? p.agentGhs);
          const retailMargin = Number.isFinite(retailVal) ? retailVal - p.wholesaleGhs : 0;
          const agentMargin = Number.isFinite(agentVal) ? agentVal - p.wholesaleGhs : 0;

          return (
            <div
              key={p.bundleCode}
              style={{
                background: "#FFFFFF",
                border: "1px solid #E2E8F0",
                borderRadius: "14px",
                padding: "14px",
                display: "grid",
                gap: "10px",
                minWidth: 0,
                boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                  <span
                    style={{
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: "9999px",
                      background: badge.bg,
                      color: badge.color,
                      border: `1px solid ${badge.border}`,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {p.network}
                  </span>
                  <span style={{ fontWeight: 700, fontSize: "0.9rem", color: "#0F172A" }}>
                    {p.name}
                  </span>
                </div>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "0.73rem",
                    fontWeight: 600,
                    color: "#64748B",
                    fontVariantNumeric: "tabular-nums slashed-zero",
                    whiteSpace: "nowrap",
                  }}
                >
                  Cost: GHS {p.wholesaleGhs.toFixed(2)}
                  {p.wholesaleSource && (
                    <span
                      style={{
                        fontSize: "0.62rem",
                        fontWeight: 700,
                        padding: "1px 6px",
                        borderRadius: "9999px",
                        background:
                          p.wholesaleSource === "provider"
                            ? "#DCFCE7"
                            : p.wholesaleSource === "cached"
                            ? "#FEF3C7"
                            : "#F1F5F9",
                        color:
                          p.wholesaleSource === "provider"
                            ? "#166534"
                            : p.wholesaleSource === "cached"
                            ? "#92400E"
                            : "#475569",
                        textTransform: "uppercase",
                      }}
                    >
                      {p.wholesaleSource === "provider"
                        ? "Live"
                        : p.wholesaleSource === "cached"
                        ? "Cached"
                        : "Base"}
                    </span>
                  )}
                </span>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", minWidth: 0 }}>
                <div style={{ minWidth: 0 }}>
                  <label
                    htmlFor={`ret-${p.bundleCode}`}
                    className="field-label"
                    style={{ fontSize: "0.74rem", marginBottom: "4px" }}
                  >
                    Retail (GHS)
                  </label>
                  <input
                    id={`ret-${p.bundleCode}`}
                    type="number"
                    step="0.01"
                    min={p.wholesaleGhs}
                    className="input"
                    style={{
                      padding: "7px 9px",
                      fontVariantNumeric: "tabular-nums slashed-zero",
                    }}
                    value={retailDraft[p.bundleCode] ?? ""}
                    onChange={(e) =>
                      setRetailDraft((prev) => ({
                        ...prev,
                        [p.bundleCode]: e.target.value,
                      }))
                    }
                  />
                  <div
                    style={{
                      marginTop: "3px",
                      fontSize: "0.7rem",
                      fontWeight: 600,
                      color: retailMargin < 0 ? "#BE123C" : "#047857",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {retailMargin >= 0 ? `+GHS ${retailMargin.toFixed(2)}` : `Below cost`}
                  </div>
                </div>

                <div style={{ minWidth: 0 }}>
                  <label
                    htmlFor={`agt-${p.bundleCode}`}
                    className="field-label"
                    style={{ fontSize: "0.74rem", marginBottom: "4px" }}
                  >
                    Agent Base (GHS)
                  </label>
                  <input
                    id={`agt-${p.bundleCode}`}
                    type="number"
                    step="0.01"
                    min={p.wholesaleGhs}
                    className="input"
                    style={{
                      padding: "7px 9px",
                      fontVariantNumeric: "tabular-nums slashed-zero",
                    }}
                    value={agentDraft[p.bundleCode] ?? ""}
                    onChange={(e) =>
                      setAgentDraft((prev) => ({
                        ...prev,
                        [p.bundleCode]: e.target.value,
                      }))
                    }
                  />
                  <div
                    style={{
                      marginTop: "3px",
                      fontSize: "0.7rem",
                      fontWeight: 600,
                      color: agentMargin < 0 ? "#BE123C" : "#047857",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {agentMargin >= 0 ? `+GHS ${agentMargin.toFixed(2)}` : `Below cost`}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </form>
  );
}

interface AnnouncementItem {
  id: string;
  target: "ALL" | "STOREFRONT" | "AGENT";
  message: string;
  active: boolean;
  createdAt: string;
}

interface ConnectionTestResult {
  ok: boolean;
  connected: boolean;
  mode?: string;
  balanceGhs?: number | null;
  currency?: string;
  latencyMs?: number;
  health?: string;
  message?: string;
  error?: string;
}

function ToggleSwitch({
  checked,
  onChange,
  label,
  hint,
  danger = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint?: string;
  danger?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "12px",
        padding: "10px 12px",
        borderRadius: "12px",
        background: checked && danger ? "#FFF1F2" : "#F8FAFC",
        border: `1px solid ${checked && danger ? "#FECDD3" : "#E2E8F0"}`,
        minWidth: 0,
      }}
    >
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: "0.86rem", fontWeight: 600, color: "#0F172A" }}>
          {label}
        </div>
        {hint && (
          <div style={{ fontSize: "0.75rem", color: "#64748B", marginTop: "2px" }}>
            {hint}
          </div>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        style={{
          position: "relative",
          width: "44px",
          height: "24px",
          borderRadius: "9999px",
          border: "none",
          padding: "2px",
          cursor: "pointer",
          flexShrink: 0,
          background: checked ? (danger ? "#E11D48" : "#0F172A") : "#CBD5E1",
          transition: "background 150ms ease",
        }}
      >
        <span
          style={{
            display: "block",
            width: "20px",
            height: "20px",
            borderRadius: "9999px",
            background: "#FFFFFF",
            boxShadow: "0 1px 3px rgba(15, 23, 42, 0.2)",
            transform: checked ? "translateX(20px)" : "translateX(0)",
            transition: "transform 150ms ease",
          }}
        />
      </button>
    </div>
  );
}

const NETWORK_BADGE_COLORS: Record<
  "MTN" | "TELECEL" | "AIRTELTIGO",
  { label: string; bg: string; text: string; border: string }
> = {
  MTN: { label: "MTN", bg: "#FEF9C3", text: "#854D0E", border: "#FDE047" },
  TELECEL: { label: "Telecel", bg: "#FEE2E2", text: "#991B1B", border: "#FCA5A5" },
  AIRTELTIGO: { label: "AirtelTigo", bg: "#DBEAFE", text: "#1E40AF", border: "#93C5FD" },
};

const STATUS_DOT_COLOR: Record<NetworkHealthStatus, string> = {
  ONLINE: "#10B981",
  SLOW: "#F59E0B",
  DOWN: "#EF4444",
};

export function SettingsTab() {
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [secretsStatus, setSecretsStatus] = useState<Record<string, unknown>>({});
  const [storageTable, setStorageTable] = useState<string>("store_settings");
  const [recentAnns, setRecentAnns] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState<ConnectionTestResult | null>(null);
  const [testingAlert, setTestingAlert] = useState<string | null>(null);
  const [adminPushSupported, setAdminPushSupported] = useState(false);
  const [adminPushEnabled, setAdminPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushTitle, setPushTitle] = useState("Swift Hub Data");
  const [pushMessage, setPushMessage] = useState("");
  const [pushSending, setPushSending] = useState(false);
  const [msg, setMsg] = useState<{ type: "warn" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!isPushSupported()) return;
    getExistingPushSubscription().then((sub) => {
      setAdminPushSupported(true);
      setAdminPushEnabled(Boolean(sub));
    });
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          d: {
            storeSettings?: StoreSettings;
            storageTable?: string;
            secretsStatus?: Record<string, unknown>;
            recentAnnouncements?: AnnouncementItem[];
          } | null
        ) => {
          if (!active || !d) return;
          if (d.storeSettings) setSettings(d.storeSettings);
          if (d.storageTable) setStorageTable(d.storageTable);
          if (d.secretsStatus) setSecretsStatus(d.secretsStatus);
          if (d.recentAnnouncements) setRecentAnns(d.recentAnnouncements);
        }
      )
      .catch(() => null)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function saveAllSettings(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeSettings: settings }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        storeSettings?: StoreSettings;
        storageTable?: string;
        error?: string;
      };
      if (res.ok && json.storeSettings) {
        setSettings(json.storeSettings);
        if (json.storageTable) setStorageTable(json.storageTable);
        setMsg({
          type: "warn",
          text: "All store settings saved to Supabase and logged to Audit Logs.",
        });
      } else {
        setMsg({ type: "error", text: json.error || "Could not save settings." });
      }
    } catch {
      setMsg({ type: "error", text: "Network error while saving settings." });
    } finally {
      setSaving(false);
    }
  }

  async function runConnectionTest() {
    setTestingConn(true);
    setConnResult(null);
    try {
      const res = await fetch("/api/admin/settings/test-connection", {
        method: "POST",
      });
      const json = (await res.json()) as ConnectionTestResult;
      setConnResult(json);
    } catch {
      setConnResult({ ok: false, connected: false, error: "Request failed." });
    } finally {
      setTestingConn(false);
    }
  }

  async function sendTestAlert(channel: "telegram" | "email" | "all") {
    setTestingAlert(channel);
    setMsg(null);
    try {
      const endpoint =
        channel === "telegram"
          ? "/api/admin/telegram/test"
          : "/api/admin/settings/test-alert";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: channel === "telegram" ? undefined : JSON.stringify({ channel }),
      });
      const json = (await res.json()) as {
        status?: "success" | "error";
        message?: string;
        error?: string;
      };
      const ok = res.ok && json.status !== "error";
      setMsg({
        type: ok ? "warn" : "error",
        text: json.message || json.error || "Test completed.",
      });
    } catch {
      setMsg({ type: "error", text: "Failed to trigger test alert." });
    } finally {
      setTestingAlert(null);
    }
  }

  const cardStyle: React.CSSProperties = {
    background: "#FFFFFF",
    border: "1px solid #E2E8F0",
    borderRadius: "16px",
    padding: "18px",
    boxShadow: "0 1px 3px rgba(15, 23, 42, 0.04)",
    display: "grid",
    gap: "14px",
    alignContent: "start",
    minWidth: 0,
  };

  return (
    <form onSubmit={saveAllSettings} style={{ display: "grid", gap: "18px", minWidth: 0 }}>
      {/* Top Action Header */}
      <div
        style={{
          background: "#FFFFFF",
          border: "1px solid #E2E8F0",
          borderRadius: "16px",
          padding: "16px 18px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800, color: "#0F172A" }}>
              Platform Settings
            </h2>
            <span
              style={{
                fontSize: "0.7rem",
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: "9999px",
                background: storageTable === "store_settings" ? "#ECFDF5" : "#FEF3C7",
                color: storageTable === "store_settings" ? "#047857" : "#B45309",
                border: `1px solid ${storageTable === "store_settings" ? "#A7F3D0" : "#FDE68A"}`,
              }}
            >
              {storageTable === "store_settings" ? "Supabase: store_settings" : "Fallback: admin_settings"}
            </span>
          </div>
          <p style={{ margin: "4px 0 0", fontSize: "0.8rem", color: "#64748B" }}>
            Configure operations, Paystack limits, Bundle Server thresholds, alerts, and support contacts.
            {settings.updatedAt
              ? ` Last saved ${new Date(settings.updatedAt).toLocaleString()}.`
              : ""}
          </p>
        </div>

        <button
          type="submit"
          disabled={saving || loading}
          className="btn btn-primary whitespace-nowrap"
          style={{
            background: "#0F172A",
            color: "#FFFFFF",
            borderColor: "#0F172A",
            fontWeight: 700,
          }}
        >
          {saving ? "Saving..." : "Save All Settings"}
        </button>
      </div>

      {msg && (
        <div className={msg.type === "error" ? "alert-error" : "alert-warn"}>
          {msg.text}
        </div>
      )}

      {/* 5 Grouped Settings Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))",
          gap: "16px",
          minWidth: 0,
        }}
      >
        {/* 1. OPERATIONS CARD */}
        <section style={cardStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "10px",
                background: "#FEF3C7",
                color: "#B45309",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              OPS
            </span>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ margin: 0, fontSize: "0.96rem", fontWeight: 700, color: "#0F172A" }}>
                Operations &amp; Carrier Control
              </h3>
              <p style={{ margin: 0, fontSize: "0.76rem", color: "#64748B" }}>
                Maintenance lock, carrier health, announcement banner &amp; duplicate guard
              </p>
            </div>
          </div>

          <ToggleSwitch
            checked={settings.operations.maintenanceMode}
            danger
            label="Global Maintenance Mode"
            hint="Temporarily pause all Storefront & Agent Portal checkouts"
            onChange={(next) =>
              setSettings((s) => ({
                ...s,
                operations: { ...s.operations, maintenanceMode: next },
              }))
            }
          />

          <div>
            <label htmlFor="ops-maint-msg" className="field-label">
              Maintenance Message
            </label>
            <input
              id="ops-maint-msg"
              className="input"
              value={settings.operations.maintenanceMessage}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  operations: { ...s.operations, maintenanceMessage: e.target.value },
                }))
              }
            />
          </div>

          <div style={{ display: "grid", gap: "8px" }}>
            <span className="field-label" style={{ margin: 0 }}>
              Network Status (MTN / Telecel / AirtelTigo)
            </span>
            <div style={{ display: "grid", gap: "8px" }}>
              {(["MTN", "TELECEL", "AIRTELTIGO"] as const).map((net) => {
                const badge = NETWORK_BADGE_COLORS[net];
                const currentStatus = settings.operations.networkStatus[net];
                return (
                  <div
                    key={net}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "10px",
                      padding: "8px 10px",
                      borderRadius: "10px",
                      border: "1px solid #E2E8F0",
                      background: "#F8FAFC",
                      flexWrap: "wrap",
                    }}
                  >
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "3px 10px",
                        borderRadius: "9999px",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        background: badge.bg,
                        color: badge.text,
                        border: `1px solid ${badge.border}`,
                      }}
                    >
                      <span
                        style={{
                          width: "7px",
                          height: "7px",
                          borderRadius: "9999px",
                          background: STATUS_DOT_COLOR[currentStatus],
                        }}
                      />
                      {badge.label}
                    </span>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                      {(["ONLINE", "SLOW", "DOWN"] as const).map((st) => {
                        const active = currentStatus === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            className="whitespace-nowrap"
                            onClick={() =>
                              setSettings((s) => ({
                                ...s,
                                operations: {
                                  ...s.operations,
                                  networkStatus: {
                                    ...s.operations.networkStatus,
                                    [net]: st,
                                  },
                                },
                              }))
                            }
                            style={{
                              padding: "4px 10px",
                              borderRadius: "8px",
                              fontSize: "0.74rem",
                              fontWeight: 700,
                              cursor: "pointer",
                              border: active ? "1px solid #0F172A" : "1px solid #CBD5E1",
                              background: active ? "#0F172A" : "#FFFFFF",
                              color: active ? "#FFFFFF" : "#475569",
                            }}
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Duplicate Guard */}
          <div style={{ display: "grid", gap: "8px" }}>
            <ToggleSwitch
              checked={settings.operations.duplicateGuardEnabled}
              label="Duplicate Order Guard"
              hint="Block identical recipient + bundle orders within cooldown window"
              onChange={(next) =>
                setSettings((s) => ({
                  ...s,
                  operations: { ...s.operations, duplicateGuardEnabled: next },
                }))
              }
            />
            {settings.operations.duplicateGuardEnabled && (
              <div>
                <label htmlFor="ops-dup-sec" className="field-label">
                  Cooldown Window (Seconds)
                </label>
                <input
                  id="ops-dup-sec"
                  type="number"
                  min={15}
                  max={3600}
                  className="input"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                  value={settings.operations.duplicateGuardWindowSeconds}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      operations: {
                        ...s.operations,
                        duplicateGuardWindowSeconds: Number(e.target.value) || 120,
                      },
                    }))
                  }
                />
              </div>
            )}
          </div>

          {/* Banner Editor */}
          <div
            style={{
              borderTop: "1px solid #E2E8F0",
              paddingTop: "12px",
              display: "grid",
              gap: "10px",
            }}
          >
            <ToggleSwitch
              checked={settings.operations.banner.active}
              label="Announcement Banner"
              hint={
                settings.operations.banner.active
                  ? `LIVE on ${settings.operations.banner.target}`
                  : "Hidden from Storefront & Agent Portal"
              }
              onChange={(next) =>
                setSettings((s) => ({
                  ...s,
                  operations: {
                    ...s.operations,
                    banner: { ...s.operations.banner, active: next },
                  },
                }))
              }
            />
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              {(["ALL", "STOREFRONT", "AGENT"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`btn btn-sm whitespace-nowrap ${
                    settings.operations.banner.target === t ? "btn-dark" : "btn-outline"
                  }`}
                  onClick={() =>
                    setSettings((s) => ({
                      ...s,
                      operations: {
                        ...s.operations,
                        banner: { ...s.operations.banner, target: t },
                      },
                    }))
                  }
                >
                  {t}
                </button>
              ))}
            </div>
            <input
              className="input"
              placeholder="e.g. MTN delivery is running in 2 mins! Thank you for choosing SWIFTHUB DATA."
              value={settings.operations.banner.message}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  operations: {
                    ...s.operations,
                    banner: { ...s.operations.banner, message: e.target.value },
                  },
                }))
              }
            />
            {recentAnns.length > 0 && (
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {recentAnns.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ fontSize: "0.72rem" }}
                    onClick={() =>
                      setSettings((s) => ({
                        ...s,
                        operations: {
                          ...s.operations,
                          banner: {
                            ...s.operations.banner,
                            message: r.message,
                            target: r.target,
                          },
                        },
                      }))
                    }
                  >
                    Reuse: {r.message.slice(0, 26)}...
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 2. PAYMENTS CARD */}
        <section style={cardStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "10px",
                background: "#ECFDF5",
                color: "#059669",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              PAY
            </span>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ margin: 0, fontSize: "0.96rem", fontWeight: 700, color: "#0F172A" }}>
                Payments &amp; Limits
              </h3>
              <p style={{ margin: 0, fontSize: "0.76rem", color: "#64748B" }}>
                Paystack fee handling, deposit/payout bounds &amp; service markups
              </p>
            </div>
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <span className="status-pill">
              Paystack Key: {secretsStatus.hasPaystackSecret ? "Configured" : "Missing"}
            </span>
          </div>

          <ToggleSwitch
            checked={settings.payments.passPaystackFeeToCustomer}
            label="Pass Paystack Fee to Customer"
            hint="Display & add processing fee at checkout instead of absorbing it"
            onChange={(next) =>
              setSettings((s) => ({
                ...s,
                payments: { ...s.payments, passPaystackFeeToCustomer: next },
              }))
            }
          />

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: "10px",
            }}
          >
            <div>
              <label htmlFor="pay-fee-pct" className="field-label">
                Paystack Fee (%)
              </label>
              <input
                id="pay-fee-pct"
                type="number"
                step="0.05"
                min={0}
                max={10}
                className="input"
                style={{ fontVariantNumeric: "tabular-nums" }}
                value={settings.payments.paystackFeePercent}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    payments: {
                      ...s.payments,
                      paystackFeePercent: Number(e.target.value) || 0,
                    },
                  }))
                }
              />
            </div>
            <div>
              <label htmlFor="pay-chk-mk" className="field-label">
                Checker Markup (GHS)
              </label>
              <input
                id="pay-chk-mk"
                type="number"
                step="0.5"
                className="input"
                style={{ fontVariantNumeric: "tabular-nums" }}
                value={settings.payments.checkerMarkupGhs}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    payments: {
                      ...s.payments,
                      checkerMarkupGhs: Number(e.target.value) || 0,
                    },
                  }))
                }
              />
            </div>
            <div>
              <label htmlFor="pay-sub-mk" className="field-label">
                TV Sub Markup (GHS)
              </label>
              <input
                id="pay-sub-mk"
                type="number"
                step="0.5"
                className="input"
                style={{ fontVariantNumeric: "tabular-nums" }}
                value={settings.payments.subscriptionMarkupGhs}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    payments: {
                      ...s.payments,
                      subscriptionMarkupGhs: Number(e.target.value) || 0,
                    },
                  }))
                }
              />
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: "10px",
            }}
          >
            <div>
              <label htmlFor="pay-min-dep" className="field-label">
                Min Deposit (GHS)
              </label>
              <input
                id="pay-min-dep"
                type="number"
                className="input"
                style={{ fontVariantNumeric: "tabular-nums" }}
                value={settings.payments.minDepositGhs}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    payments: {
                      ...s.payments,
                      minDepositGhs: Number(e.target.value) || 1,
                    },
                  }))
                }
              />
            </div>
            <div>
              <label htmlFor="pay-max-dep" className="field-label">
                Max Deposit (GHS)
              </label>
              <input
                id="pay-max-dep"
                type="number"
                className="input"
                style={{ fontVariantNumeric: "tabular-nums" }}
                value={settings.payments.maxDepositGhs}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    payments: {
                      ...s.payments,
                      maxDepositGhs: Number(e.target.value) || 5000,
                    },
                  }))
                }
              />
            </div>
            <div>
              <label htmlFor="pay-min-pay" className="field-label">
                Min Payout (GHS)
              </label>
              <input
                id="pay-min-pay"
                type="number"
                className="input"
                style={{ fontVariantNumeric: "tabular-nums" }}
                value={settings.payments.minPayoutGhs}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    payments: {
                      ...s.payments,
                      minPayoutGhs: Number(e.target.value) || 1,
                    },
                  }))
                }
              />
            </div>
            <div>
              <label htmlFor="pay-max-pay" className="field-label">
                Max Payout (GHS)
              </label>
              <input
                id="pay-max-pay"
                type="number"
                className="input"
                style={{ fontVariantNumeric: "tabular-nums" }}
                value={settings.payments.maxPayoutGhs}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    payments: {
                      ...s.payments,
                      maxPayoutGhs: Number(e.target.value) || 10000,
                    },
                  }))
                }
              />
            </div>
          </div>
        </section>

        {/* 3. FULFILLMENT CARD */}
        <section style={cardStyle}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span
                style={{
                  width: "36px",
                  height: "36px",
                  borderRadius: "10px",
                  background: "#F5F3FF",
                  color: "#7C3AED",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 800,
                  flexShrink: 0,
                }}
              >
                API
              </span>
              <div style={{ minWidth: 0 }}>
                <h3 style={{ margin: 0, fontSize: "0.96rem", fontWeight: 700, color: "#0F172A" }}>
                  Fulfillment &amp; Wholesale Stock
                </h3>
                <p style={{ margin: 0, fontSize: "0.76rem", color: "#64748B" }}>
                  Bundle Server connection test &amp; liquidity alert thresholds
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={testingConn}
              onClick={runConnectionTest}
              className="btn btn-outline btn-sm whitespace-nowrap"
            >
              {testingConn ? "Testing..." : "Test Connection"}
            </button>
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <span className="status-pill">
              Mode: {String(secretsStatus.fulfillmentMode || "SIMULATED")}
            </span>
            <span className="status-pill">
              Bundle Server Key: {secretsStatus.hasBundleServerKey ? "Configured" : "Missing"}
            </span>
            <span className="status-pill">
              Webhook Secret: {secretsStatus.hasBundleServerWebhookSecret ? "Configured" : "Missing"}
            </span>
          </div>

          {connResult && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: "10px",
                fontSize: "0.8rem",
                fontWeight: 600,
                background: !connResult.ok
                  ? "#FFF1F2"
                  : connResult.health === "CRITICAL"
                    ? "#FFF1F2"
                    : connResult.health === "WARNING"
                      ? "#FEF3C7"
                      : "#ECFDF5",
                color: !connResult.ok
                  ? "#BE123C"
                  : connResult.health === "CRITICAL"
                    ? "#BE123C"
                    : connResult.health === "WARNING"
                      ? "#B45309"
                      : "#047857",
                border: "1px solid currentColor",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {connResult.message || connResult.error}
            </div>
          )}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
              gap: "10px",
            }}
          >
            <div>
              <label htmlFor="ful-warn-ghs" className="field-label">
                Warning Stock Threshold (GHS)
              </label>
              <input
                id="ful-warn-ghs"
                type="number"
                className="input"
                style={{ fontVariantNumeric: "tabular-nums" }}
                value={settings.fulfillment.stockWarningThresholdGhs}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    fulfillment: {
                      ...s.fulfillment,
                      stockWarningThresholdGhs: Number(e.target.value) || 150,
                    },
                  }))
                }
              />
            </div>
            <div>
              <label htmlFor="ful-crit-ghs" className="field-label">
                Critical Stock Threshold (GHS)
              </label>
              <input
                id="ful-crit-ghs"
                type="number"
                className="input"
                style={{ fontVariantNumeric: "tabular-nums" }}
                value={settings.fulfillment.stockCriticalThresholdGhs}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    fulfillment: {
                      ...s.fulfillment,
                      stockCriticalThresholdGhs: Number(e.target.value) || 50,
                    },
                  }))
                }
              />
            </div>
          </div>

          <ToggleSwitch
            checked={settings.fulfillment.autoRefundConfirmedFailure}
            label="Auto-Refund Confirmed Failures"
            hint="Refund wallet/agent balance once if supplier rejects order (never on timeout)"
            onChange={(next) =>
              setSettings((s) => ({
                ...s,
                fulfillment: { ...s.fulfillment, autoRefundConfirmedFailure: next },
              }))
            }
          />

          <ToggleSwitch
            checked={settings.fulfillment.holdOnLowWholesaleBalance}
            label="Hold Orders on Low Wholesale Balance"
            hint="Keep order pending for Admin restock & retry without exposing internal error"
            onChange={(next) =>
              setSettings((s) => ({
                ...s,
                fulfillment: { ...s.fulfillment, holdOnLowWholesaleBalance: next },
              }))
            }
          />
        </section>

        {/* 4. ALERTS CARD */}
        <section style={cardStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "10px",
                background: "#FEF9C3",
                color: "#854D0E",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              ALR
            </span>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ margin: 0, fontSize: "0.96rem", fontWeight: 700, color: "#0F172A" }}>
                Alerts &amp; Notifications
              </h3>
              <p style={{ margin: 0, fontSize: "0.76rem", color: "#64748B" }}>
                Telegram bot &amp; Resend email triggers with live test buttons
              </p>
            </div>
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <span className="status-pill">
              Telegram: {secretsStatus.hasTelegramBot ? "Configured" : "Missing"}
            </span>
            <span className="status-pill">
              Resend Email: {secretsStatus.hasResendKey ? "Configured" : "Missing"}
            </span>
          </div>

          <ToggleSwitch
            checked={settings.alerts.telegramEnabled}
            label="Telegram Ops Alerts"
            hint="Send real-time alerts to Admin Telegram chat"
            onChange={(next) =>
              setSettings((s) => ({
                ...s,
                alerts: { ...s.alerts, telegramEnabled: next },
              }))
            }
          />

          <ToggleSwitch
            checked={settings.alerts.emailEnabled}
            label="Email Alerts (Resend)"
            hint="Send operational & payout notifications via Resend"
            onChange={(next) =>
              setSettings((s) => ({
                ...s,
                alerts: { ...s.alerts, emailEnabled: next },
              }))
            }
          />

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "8px" }}>
            <ToggleSwitch
              checked={settings.alerts.alertOnFailedOrder}
              label="Failed Orders"
              onChange={(next) =>
                setSettings((s) => ({
                  ...s,
                  alerts: { ...s.alerts, alertOnFailedOrder: next },
                }))
              }
            />
            <ToggleSwitch
              checked={settings.alerts.alertOnLowStock}
              label="Low Stock"
              onChange={(next) =>
                setSettings((s) => ({
                  ...s,
                  alerts: { ...s.alerts, alertOnLowStock: next },
                }))
              }
            />
          </div>

          <ToggleSwitch
            checked={settings.alerts.alertOnPayoutRequest}
            label="Agent Payout Requests"
            hint="Notify immediately when an agent requests a MoMo profit withdrawal"
            onChange={(next) =>
              setSettings((s) => ({
                ...s,
                alerts: { ...s.alerts, alertOnPayoutRequest: next },
              }))
            }
          />

          <div>
            <label htmlFor="alr-email" className="field-label">
              Admin Alert Email Recipient
            </label>
            <input
              id="alr-email"
              type="email"
              className="input"
              value={settings.alerts.alertEmailRecipient}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  alerts: { ...s.alerts, alertEmailRecipient: e.target.value },
                }))
              }
            />
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              disabled={testingAlert !== null}
              className="btn btn-outline btn-sm whitespace-nowrap"
              onClick={() => sendTestAlert("telegram")}
            >
              {testingAlert === "telegram" ? "Sending..." : "Test Telegram"}
            </button>
            <button
              type="button"
              disabled={testingAlert !== null}
              className="btn btn-outline btn-sm whitespace-nowrap"
              onClick={() => sendTestAlert("email")}
            >
              {testingAlert === "email" ? "Sending..." : "Test Email"}
            </button>
            <button
              type="button"
              disabled={testingAlert !== null}
              className="btn btn-dark btn-sm whitespace-nowrap"
              onClick={() => sendTestAlert("all")}
            >
              {testingAlert === "all" ? "Sending..." : "Test Alert (All)"}
            </button>
          </div>

          <div
            style={{
              marginTop: "6px",
              paddingTop: "14px",
              borderTop: "1px solid #E2E8F0",
              display: "grid",
              gap: "10px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "#0F172A" }}>
                  Web App Push Notifications (PWA)
                </div>
                <div style={{ fontSize: "0.75rem", color: "#64748B" }}>
                  {adminPushSupported
                    ? adminPushEnabled
                      ? "This device is subscribed to Admin Web Push alerts."
                      : "Subscribe this browser/PWA to receive instant ops alerts."
                    : "Browser Push API is unavailable in this environment."}
                </div>
              </div>
              {adminPushSupported && (
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    disabled={pushBusy}
                    className={`btn btn-sm whitespace-nowrap ${
                      adminPushEnabled ? "btn-outline" : "btn-primary"
                    }`}
                    onClick={async () => {
                      setPushBusy(true);
                      setMsg(null);
                      if (adminPushEnabled) {
                        await unsubscribeBrowserFromPush("/api/push/subscribe");
                        setAdminPushEnabled(false);
                        setMsg({ type: "warn", text: "Admin Web Push disabled on this device." });
                      } else {
                        const res = await subscribeBrowserToPush("/api/push/subscribe", "admin");
                        if (res.ok) {
                          setAdminPushEnabled(true);
                          setMsg({ type: "warn", text: "Admin Web Push enabled on this device." });
                        } else {
                          setMsg({ type: "error", text: res.error || "Could not enable Web Push." });
                        }
                      }
                      setPushBusy(false);
                    }}
                  >
                    {pushBusy
                      ? "Saving..."
                      : adminPushEnabled
                      ? "Disable Device Push"
                      : "Enable Device Push"}
                  </button>
                  <button
                    type="button"
                    disabled={pushSending}
                    className="btn btn-outline btn-sm whitespace-nowrap"
                    onClick={async () => {
                      setPushSending(true);
                      setMsg(null);
                      try {
                        const res = await fetch("/api/admin/push", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ mode: "test" }),
                        });
                        const data = (await res.json()) as {
                          sent?: number;
                          failed?: number;
                          error?: string;
                        };
                        if (!res.ok) {
                          setMsg({ type: "error", text: data.error || "Test push failed." });
                        } else {
                          setMsg({
                            type: "warn",
                            text: `Test Web Push dispatched (${data.sent ?? 0} sent, ${data.failed ?? 0} failed).`,
                          });
                        }
                      } catch {
                        setMsg({ type: "error", text: "Network error sending test push." });
                      } finally {
                        setPushSending(false);
                      }
                    }}
                  >
                    {pushSending ? "Sending..." : "Test Web Push"}
                  </button>
                </div>
              )}
            </div>

            <div style={{ display: "grid", gap: "8px", padding: "12px", borderRadius: "12px", background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
              <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "#0F172A" }}>
                Broadcast Push to Subscribed Customers &amp; Agents
              </div>
              <input
                type="text"
                className="input"
                placeholder="Notification title (e.g. Swift Hub Promo)"
                value={pushTitle}
                onChange={(e) => setPushTitle(e.target.value)}
              />
              <input
                type="text"
                className="input"
                placeholder="Push message (e.g. MTN 10GB promo is live now!)"
                value={pushMessage}
                onChange={(e) => setPushMessage(e.target.value)}
              />
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  disabled={pushSending || !pushMessage.trim()}
                  className="btn btn-dark btn-sm whitespace-nowrap"
                  onClick={async () => {
                    setPushSending(true);
                    setMsg(null);
                    try {
                      const res = await fetch("/api/admin/push", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          mode: "broadcast",
                          title: pushTitle,
                          message: pushMessage,
                          url: "/",
                        }),
                      });
                      const data = (await res.json()) as {
                        total?: number;
                        sent?: number;
                        failed?: number;
                        error?: string;
                      };
                      if (!res.ok) {
                        setMsg({ type: "error", text: data.error || "Broadcast failed." });
                      } else {
                        setPushMessage("");
                        setMsg({
                          type: "warn",
                          text: `Broadcast Push sent to ${data.sent ?? 0}/${data.total ?? 0} subscribers.`,
                        });
                      }
                    } catch {
                      setMsg({ type: "error", text: "Network error sending broadcast push." });
                    } finally {
                      setPushSending(false);
                    }
                  }}
                >
                  {pushSending ? "Broadcasting..." : "Send Broadcast Push"}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 5. SUPPORT CONTACT LINKS CARD */}
        <section style={cardStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "10px",
                background: "#DBEAFE",
                color: "#1E40AF",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              SUP
            </span>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ margin: 0, fontSize: "0.96rem", fontWeight: 700, color: "#0F172A" }}>
                Support Contact Links
              </h3>
              <p style={{ margin: 0, fontSize: "0.76rem", color: "#64748B" }}>
                Customer care WhatsApp numbers, email &amp; operating hours
              </p>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: "10px",
            }}
          >
            <div>
              <label htmlFor="sup-wa1" className="field-label">
                Primary WhatsApp
              </label>
              <input
                id="sup-wa1"
                className="input"
                style={{ fontVariantNumeric: "tabular-nums slashed-zero" }}
                value={settings.support.whatsappPrimary}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    support: { ...s.support, whatsappPrimary: e.target.value },
                  }))
                }
              />
            </div>
            <div>
              <label htmlFor="sup-wa2" className="field-label">
                Secondary WhatsApp
              </label>
              <input
                id="sup-wa2"
                className="input"
                style={{ fontVariantNumeric: "tabular-nums slashed-zero" }}
                value={settings.support.whatsappSecondary}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    support: { ...s.support, whatsappSecondary: e.target.value },
                  }))
                }
              />
            </div>
          </div>

          <div>
            <label htmlFor="sup-email" className="field-label">
              Support Email
            </label>
            <input
              id="sup-email"
              type="email"
              className="input"
              value={settings.support.supportEmail}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  support: { ...s.support, supportEmail: e.target.value },
                }))
              }
            />
          </div>

          <div>
            <label htmlFor="sup-hours" className="field-label">
              Operating Hours
            </label>
            <input
              id="sup-hours"
              className="input"
              value={settings.support.operatingHours}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  support: { ...s.support, operatingHours: e.target.value },
                }))
              }
            />
          </div>

          <div>
            <label htmlFor="sup-chan" className="field-label">
              WhatsApp Channel / Community URL (Optional)
            </label>
            <input
              id="sup-chan"
              type="url"
              className="input"
              placeholder="https://whatsapp.com/channel/..."
              value={settings.support.whatsappChannelUrl}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  support: { ...s.support, whatsappChannelUrl: e.target.value },
                }))
              }
            />
          </div>
        </section>
      </div>
    </form>
  );
}

export function LogsTab({ mode }: { mode: "webhooks" | "audit" }) {
  const [webhooks, setWebhooks] = useState<
    Array<{
      id: string;
      source: string;
      event_type: string;
      matched_ref: string | null;
      status: string;
      payload_summary: string | null;
      created_at: string;
    }>
  >([]);
  const [audits, setAudits] = useState<
    Array<{
      id: string;
      order_id: string | null;
      actor: string;
      action: string;
      details: string | null;
      created_at: string;
    }>
  >([]);
  const [filter, setFilter] = useState("");

  const load = useCallback(async () => {
    if (mode === "webhooks") {
      const res = await fetch("/api/admin/webhooks");
      if (res.ok) {
        const j = (await res.json()) as { logs: typeof webhooks };
        setWebhooks(j.logs || []);
      }
    } else {
      const res = await fetch("/api/admin/audit-logs");
      if (res.ok) {
        const j = (await res.json()) as { logs: typeof audits };
        setAudits(j.logs || []);
      }
    }
  }, [mode]);

  useEffect(() => {
    let cancelled = false;
    const url = mode === "webhooks" ? "/api/admin/webhooks" : "/api/admin/audit-logs";
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (cancelled || !j) return;
        if (mode === "webhooks") setWebhooks(j.logs || []);
        else setAudits(j.logs || []);
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [mode]);

  if (mode === "webhooks") {
    return (
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Source</th>
              <th>Event</th>
              <th>Matched Ref</th>
              <th>Status</th>
              <th>Summary</th>
              <th>Time</th>
            </tr>
          </thead>
          <tbody>
            {webhooks.map((w) => (
              <tr key={w.id}>
                <td><span className="status-pill">{w.source}</span></td>
                <td className="mono">{w.event_type}</td>
                <td className="mono">{w.matched_ref || "-"}</td>
                <td>{w.status}</td>
                <td style={{ fontSize: "0.8rem" }}>{w.payload_summary || "-"}</td>
                <td className="mono" style={{ fontSize: "0.75rem" }}>
                  {new Date(w.created_at).toLocaleString()}
                </td>
              </tr>
            ))}
            {webhooks.length === 0 && (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: "20px", color: "var(--muted)" }}>
                  No webhook events logged yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  }

  const filteredAudits = filter.trim()
    ? audits.filter(
        (a) =>
          a.actor.toLowerCase().includes(filter.toLowerCase()) ||
          a.action.toLowerCase().includes(filter.toLowerCase()) ||
          (a.details || "").toLowerCase().includes(filter.toLowerCase())
      )
    : audits;

  return (
    <div style={{ display: "grid", gap: "12px" }}>
      <div style={{ display: "flex", gap: "10px", justifyContent: "space-between", flexWrap: "wrap" }}>
        <input
          className="input"
          style={{ maxWidth: "280px" }}
          placeholder="Filter actor, action, details..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <button
          type="button"
          className="btn btn-outline btn-sm whitespace-nowrap"
          onClick={async () => {
            if (window.confirm("Clear all audit logs?")) {
              await fetch("/api/admin/audit-logs", { method: "DELETE" });
              await load();
            }
          }}
        >
          Clear Logs
        </button>
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Actor</th>
              <th>Action</th>
              <th>Order</th>
              <th>Details</th>
              <th>Time</th>
            </tr>
          </thead>
          <tbody>
            {filteredAudits.map((a) => (
              <tr key={a.id}>
                <td><span className="status-pill">{a.actor}</span></td>
                <td className="mono">{a.action}</td>
                <td className="mono">{a.order_id || "-"}</td>
                <td style={{ fontSize: "0.8rem" }}>{a.details || "-"}</td>
                <td className="mono" style={{ fontSize: "0.75rem" }}>
                  {new Date(a.created_at).toLocaleString()}
                </td>
              </tr>
            ))}
            {filteredAudits.length === 0 && (
              <tr>
                <td colSpan={5} style={{ textAlign: "center", padding: "20px", color: "var(--muted)" }}>
                  No audit logs found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface SecurityAuditItem {
  name: string;
  configured: boolean;
  masked: string;
  detail: string;
}

interface SecurityAgentRow {
  id: string;
  full_name: string | null;
  email: string;
  phone: string | null;
  is_active: boolean;
  storefront_unlocked: boolean;
}

interface SecurityEventRow {
  id: string;
  actor: string;
  action: string;
  details: string | null;
  created_at: string;
}

export function SecurityCenterTab({
  networkLocks,
  onRefresh,
}: {
  networkLocks: Array<{
    network: string;
    is_locked: boolean;
    maintenance_message: string | null;
  }>;
  onRefresh: () => Promise<void>;
}) {
  const [config, setConfig] = useState<SecurityConfig>(DEFAULT_SECURITY_CONFIG);
  const [maintMsg, setMaintMsg] = useState(
    "Temporarily paused for carrier maintenance. Please check back shortly."
  );
  const [twoFaEnabled, setTwoFaEnabled] = useState(false);
  const [twoFaSetup, setTwoFaSetup] = useState<{
    secret: string;
    otpauthUri: string;
  } | null>(null);
  const [totpInput, setTotpInput] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [sessions, setSessions] = useState<
    Array<{ id: string; label: string; ip_address: string | null; created_at: string }>
  >([]);
  const [admins, setAdmins] = useState<
    Array<{ id: string; full_name: string | null; email: string; role: string }>
  >([]);
  const [agents, setAgents] = useState<SecurityAgentRow[]>([]);
  const [secretsAudit, setSecretsAudit] = useState<SecurityAuditItem[]>([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEventRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "warn" | "error"; text: string } | null>(null);

  const loadSec = useCallback(async () => {
    const res = await fetch("/api/admin/security");
    if (!res.ok) return;
    const j = (await res.json()) as {
      securityConfig?: SecurityConfig;
      twoFaEnabled?: boolean;
      sessions?: typeof sessions;
      admins?: typeof admins;
      agents?: SecurityAgentRow[];
      secretsAudit?: SecurityAuditItem[];
      securityEvents?: SecurityEventRow[];
    };
    if (j.securityConfig) setConfig(j.securityConfig);
    if (j.twoFaEnabled !== undefined) setTwoFaEnabled(j.twoFaEnabled);
    if (j.sessions) setSessions(j.sessions);
    if (j.admins) setAdmins(j.admins);
    if (j.agents) setAgents(j.agents);
    if (j.secretsAudit) setSecretsAudit(j.secretsAudit);
    if (j.securityEvents) setSecurityEvents(j.securityEvents);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/security")
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          j: {
            securityConfig?: SecurityConfig;
            twoFaEnabled?: boolean;
            sessions?: typeof sessions;
            admins?: typeof admins;
            agents?: SecurityAgentRow[];
            secretsAudit?: SecurityAuditItem[];
            securityEvents?: SecurityEventRow[];
          } | null
        ) => {
          if (cancelled || !j) return;
          if (j.securityConfig) setConfig(j.securityConfig);
          if (j.twoFaEnabled !== undefined) setTwoFaEnabled(j.twoFaEnabled);
          if (j.sessions) setSessions(j.sessions);
          if (j.admins) setAdmins(j.admins);
          if (j.agents) setAgents(j.agents);
          if (j.secretsAudit) setSecretsAudit(j.secretsAudit);
          if (j.securityEvents) setSecurityEvents(j.securityEvents);
        }
      )
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, []);

  async function saveSecurityPolicy(nextConfig?: SecurityConfig) {
    setSaving(true);
    setMsg(null);
    try {
      const payload = nextConfig || config;
      const res = await fetch("/api/admin/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_policy", securityConfig: payload }),
      });
      const j = (await res.json()) as {
        ok?: boolean;
        securityConfig?: SecurityConfig;
        error?: string;
      };
      if (res.ok && j.securityConfig) {
        setConfig(j.securityConfig);
        setMsg({ type: "warn", text: "Security policy saved and recorded in Audit Logs." });
        await loadSec();
      } else {
        setMsg({ type: "error", text: j.error || "Failed to save security policy." });
      }
    } catch {
      setMsg({ type: "error", text: "Network error saving security policy." });
    } finally {
      setSaving(false);
    }
  }

  async function toggleKillswitch(network: string, isLocked: boolean) {
    await fetch("/api/admin/networks/killswitch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ network, isLocked, message: maintMsg }),
    });
    await onRefresh();
    await loadSec();
  }

  const freezeActive =
    config.emergencyFreeze.freezePayouts || config.emergencyFreeze.freezeWalletCredits;

  const cardStyle: React.CSSProperties = {
    background: "#FFFFFF",
    border: "1px solid #E2E8F0",
    borderRadius: "16px",
    padding: "18px",
    boxShadow: "0 1px 3px rgba(15, 23, 42, 0.04)",
    display: "grid",
    gap: "14px",
    alignContent: "start",
    minWidth: 0,
  };

  return (
    <div style={{ display: "grid", gap: "18px", minWidth: 0 }}>
      {/* Security Command Header */}
      <div
        style={{
          background: freezeActive
            ? "linear-gradient(135deg, #4C0519 0%, #881337 100%)"
            : "linear-gradient(135deg, #0F172A 0%, #172554 100%)",
          color: "#FFFFFF",
          borderRadius: "16px",
          padding: "18px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
          boxShadow: "0 10px 26px -10px rgba(15, 23, 42, 0.35)",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <h2 style={{ margin: 0, fontSize: "1.08rem", fontWeight: 800 }}>
              Security Center &amp; Access Control
            </h2>
            <span
              style={{
                fontSize: "0.7rem",
                fontWeight: 700,
                padding: "3px 10px",
                borderRadius: "9999px",
                background: freezeActive ? "#FFE4E6" : "rgba(245, 158, 11, 0.2)",
                color: freezeActive ? "#9F1239" : "#FCD34D",
              }}
            >
              {freezeActive
                ? "EMERGENCY FREEZE ACTIVE"
                : twoFaEnabled
                  ? "2FA HARDENED"
                  : "2FA RECOMMENDED"}
            </span>
          </div>
          <p style={{ margin: "4px 0 0", fontSize: "0.8rem", color: "#CBD5E1" }}>
            RBAC roles, TOTP enforcement, active sessions, webhook verification &amp; payout freeze controls.
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => saveSecurityPolicy()}
          className="whitespace-nowrap"
          style={{
            height: "38px",
            padding: "0 16px",
            borderRadius: "10px",
            border: "none",
            background: "#F59E0B",
            color: "#0F172A",
            fontSize: "0.84rem",
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          {saving ? "Saving..." : "Save Security Policy"}
        </button>
      </div>

      {msg && (
        <div className={msg.type === "error" ? "alert-error" : "alert-warn"}>
          {msg.text}
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))",
          gap: "16px",
          minWidth: 0,
        }}
      >
        {/* 1. EMERGENCY FREEZE & CARRIER KILLSWITCHES */}
        <section
          style={{
            ...cardStyle,
            borderColor: freezeActive ? "#FDA4AF" : "#E2E8F0",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "10px",
                background: "#FFF1F2",
                color: "#E11D48",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              FRZ
            </span>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ margin: 0, fontSize: "0.96rem", fontWeight: 700, color: "#0F172A" }}>
                Emergency Freeze &amp; Carrier Killswitches
              </h3>
              <p style={{ margin: 0, fontSize: "0.76rem", color: "#64748B" }}>
                Instantly halt payouts, wallet credits, or carrier dispatch
              </p>
            </div>
          </div>

          <ToggleSwitch
            checked={config.emergencyFreeze.freezePayouts}
            danger
            label="Emergency Freeze: Agent Payouts"
            hint="Block all agent withdrawal approvals & MoMo cashouts"
            onChange={(next) => {
              const updated: SecurityConfig = {
                ...config,
                emergencyFreeze: { ...config.emergencyFreeze, freezePayouts: next },
              };
              setConfig(updated);
            }}
          />

          <ToggleSwitch
            checked={config.emergencyFreeze.freezeWalletCredits}
            danger
            label="Emergency Freeze: Manual Wallet Credits"
            hint="Halt admin manual wallet adjustments & stock wallet credits"
            onChange={(next) => {
              const updated: SecurityConfig = {
                ...config,
                emergencyFreeze: { ...config.emergencyFreeze, freezeWalletCredits: next },
              };
              setConfig(updated);
            }}
          />

          <div>
            <label htmlFor="sec-freeze-reason" className="field-label">
              Freeze Reason / Audit Note
            </label>
            <input
              id="sec-freeze-reason"
              className="input"
              value={config.emergencyFreeze.freezeReason}
              onChange={(e) =>
                setConfig((c) => ({
                  ...c,
                  emergencyFreeze: { ...c.emergencyFreeze, freezeReason: e.target.value },
                }))
              }
            />
          </div>

          <div style={{ borderTop: "1px solid #E2E8F0", paddingTop: "12px", display: "grid", gap: "10px" }}>
            <div style={{ fontSize: "0.84rem", fontWeight: 700, color: "#0F172A" }}>
              Carrier / Service Killswitches
            </div>
            <input
              className="input"
              value={maintMsg}
              onChange={(e) => setMaintMsg(e.target.value)}
              placeholder="Maintenance message shown to customers & agents"
            />
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              {[
                "MTN network upgrade in progress. Orders resume shortly.",
                "High carrier congestion. Temporarily paused to protect your funds.",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ fontSize: "0.72rem" }}
                  onClick={() => setMaintMsg(preset)}
                >
                  Preset: {preset.slice(0, 32)}...
                </button>
              ))}
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {["MTN", "TELECEL", "AIRTELTIGO"].map((net) => {
                const locked = networkLocks.some((l) => l.network === net && l.is_locked);
                return (
                  <button
                    key={net}
                    type="button"
                    className={`btn btn-sm whitespace-nowrap ${
                      locked ? "btn-primary" : "btn-outline"
                    }`}
                    onClick={() => toggleKillswitch(net, !locked)}
                  >
                    {locked ? `Unlock ${net}` : `Lock ${net}`}
                  </button>
                );
              })}
              <button
                type="button"
                className="btn btn-dark btn-sm whitespace-nowrap"
                onClick={() => toggleKillswitch("ALL", true)}
              >
                Pause All
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm whitespace-nowrap"
                onClick={() => toggleKillswitch("ALL", false)}
              >
                Restore All
              </button>
            </div>
          </div>
        </section>

        {/* 2. ADMIN ROLES & RBAC */}
        <section style={cardStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "10px",
                background: "#FEF3C7",
                color: "#B45309",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              RBAC
            </span>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ margin: 0, fontSize: "0.96rem", fontWeight: 700, color: "#0F172A" }}>
                Admin Roles &amp; RBAC
              </h3>
              <p style={{ margin: 0, fontSize: "0.76rem", color: "#64748B" }}>
                Operator roster and role capability matrix
              </p>
            </div>
          </div>

          <div style={{ display: "grid", gap: "6px" }}>
            {(admins.length > 0
              ? admins
              : [
                  {
                    id: "seed-admin",
                    full_name: "Simon Kwabla Agbove",
                    email: "agbovesimon22@gmail.com",
                    role: "ADMIN",
                  },
                ]
            ).map((adm) => (
              <div
                key={adm.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                  padding: "8px 10px",
                  borderRadius: "10px",
                  background: "#F8FAFC",
                  border: "1px solid #E2E8F0",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "0.84rem", fontWeight: 700, color: "#0F172A" }}>
                    {adm.full_name || "Admin Operator"}
                  </div>
                  <div style={{ fontSize: "0.74rem", color: "#64748B" }}>{adm.email}</div>
                </div>
                <span className="status-pill" style={{ background: "#0F172A", color: "#FCD34D" }}>
                  SUPER_ADMIN
                </span>
              </div>
            ))}
          </div>

          <div style={{ display: "grid", gap: "8px" }}>
            {config.rbacRoles.map((role, idx) => (
              <div
                key={role.id}
                style={{
                  padding: "10px 12px",
                  borderRadius: "10px",
                  border: "1px solid #E2E8F0",
                  background: "#FFFFFF",
                  display: "grid",
                  gap: "8px",
                }}
              >
                <div>
                  <div style={{ fontSize: "0.84rem", fontWeight: 700, color: "#0F172A" }}>
                    {role.name}
                  </div>
                  <div style={{ fontSize: "0.73rem", color: "#64748B" }}>{role.description}</div>
                </div>
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  {(["dispatch", "wallets", "payouts", "pricing", "security"] as const).map(
                    (perm) => {
                      const on = role.permissions[perm];
                      return (
                        <button
                          key={perm}
                          type="button"
                          disabled={role.id === "SUPER_ADMIN"}
                          className="whitespace-nowrap"
                          onClick={() => {
                            setConfig((c) => {
                              const nextRoles = [...c.rbacRoles];
                              nextRoles[idx] = {
                                ...role,
                                permissions: { ...role.permissions, [perm]: !on },
                              };
                              return { ...c, rbacRoles: nextRoles };
                            });
                          }}
                          style={{
                            padding: "3px 9px",
                            borderRadius: "9999px",
                            fontSize: "0.72rem",
                            fontWeight: 600,
                            cursor: role.id === "SUPER_ADMIN" ? "default" : "pointer",
                            border: on ? "1px solid #0F172A" : "1px solid #CBD5E1",
                            background: on ? "#0F172A" : "#F8FAFC",
                            color: on ? "#FFFFFF" : "#64748B",
                          }}
                        >
                          {perm}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 3. 2FA / TOTP ENFORCEMENT & PASSWORD */}
        <section style={cardStyle}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span
                style={{
                  width: "36px",
                  height: "36px",
                  borderRadius: "10px",
                  background: "#ECFDF5",
                  color: "#059669",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 800,
                  flexShrink: 0,
                }}
              >
                2FA
              </span>
              <div style={{ minWidth: 0 }}>
                <h3 style={{ margin: 0, fontSize: "0.96rem", fontWeight: 700, color: "#0F172A" }}>
                  2FA / TOTP Enforcement
                </h3>
                <p style={{ margin: 0, fontSize: "0.76rem", color: "#64748B" }}>
                  Authenticator verification &amp; admin credential rotation
                </p>
              </div>
            </div>
            <span
              className="status-pill"
              style={{
                background: twoFaEnabled ? "#ECFDF5" : "#FEF3C7",
                color: twoFaEnabled ? "#047857" : "#B45309",
              }}
            >
              {twoFaEnabled ? "TOTP ENABLED" : "DISABLED"}
            </span>
          </div>

          <ToggleSwitch
            checked={config.require2faForAdmin}
            label="Enforce 2FA Policy for All Admin Logins"
            hint="Require 6-digit TOTP verification on every new session"
            onChange={(next) =>
              setConfig((c) => ({ ...c, require2faForAdmin: next }))
            }
          />

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {!twoFaEnabled ? (
              <button
                type="button"
                className="btn btn-dark btn-sm whitespace-nowrap"
                onClick={async () => {
                  const res = await fetch("/api/admin/auth/2fa", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "setup" }),
                  });
                  if (res.ok) setTwoFaSetup(await res.json());
                }}
              >
                Setup 2FA Authenticator
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-outline btn-sm whitespace-nowrap"
                onClick={async () => {
                  await fetch("/api/admin/auth/2fa", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "disable" }),
                  });
                  setTwoFaEnabled(false);
                  setMsg({ type: "warn", text: "2FA disabled." });
                }}
              >
                Disable 2FA
              </button>
            )}
          </div>

          {twoFaSetup && (
            <div className="alert-warn" style={{ display: "grid", gap: "8px" }}>
              <div>
                Add secret to Authenticator app:{" "}
                <strong style={{ fontVariantNumeric: "slashed-zero", fontFamily: "monospace" }}>
                  {twoFaSetup.secret}
                </strong>
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <input
                  className="input"
                  style={{ maxWidth: "150px", fontVariantNumeric: "tabular-nums slashed-zero" }}
                  placeholder="6-digit code"
                  value={totpInput}
                  onChange={(e) => setTotpInput(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-dark btn-sm whitespace-nowrap"
                  onClick={async () => {
                    const res = await fetch("/api/admin/auth/2fa", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "verify", code: totpInput }),
                    });
                    if (res.ok) {
                      setTwoFaSetup(null);
                      setTotpInput("");
                      setTwoFaEnabled(true);
                      setMsg({ type: "warn", text: "2FA enabled!" });
                    } else {
                      setMsg({ type: "error", text: "Invalid 6-digit code." });
                    }
                  }}
                >
                  Verify &amp; Enable
                </button>
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", borderTop: "1px solid #E2E8F0", paddingTop: "12px" }}>
            <input
              type="password"
              className="input"
              style={{ flex: 1, minWidth: "180px" }}
              placeholder="New Admin Password (min 6 chars)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-outline btn-sm whitespace-nowrap"
              onClick={async () => {
                const res = await fetch("/api/admin/auth/profile", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ newPassword }),
                });
                if (res.ok) {
                  setNewPassword("");
                  setMsg({ type: "warn", text: "Admin password updated." });
                } else {
                  setMsg({ type: "error", text: "Password must be at least 6 characters." });
                }
              }}
            >
              Update Password
            </button>
          </div>
        </section>

        {/* 4. RATE LIMITING & LARGE-PAYOUT GUARDS */}
        <section style={cardStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "10px",
                background: "#F5F3FF",
                color: "#7C3AED",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              GRD
            </span>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ margin: 0, fontSize: "0.96rem", fontWeight: 700, color: "#0F172A" }}>
                Rate Limiting &amp; Large-Payout Guards
              </h3>
              <p style={{ margin: 0, fontSize: "0.76rem", color: "#64748B" }}>
                Brute-force lockouts &amp; high-value withdrawal thresholds
              </p>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
              gap: "10px",
            }}
          >
            <div>
              <label htmlFor="rl-login" className="field-label">
                Login Attempts / 15m
              </label>
              <input
                id="rl-login"
                type="number"
                className="input"
                style={{ fontVariantNumeric: "tabular-nums" }}
                value={config.rateLimiting.loginMaxAttemptsPer15m}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    rateLimiting: {
                      ...c.rateLimiting,
                      loginMaxAttemptsPer15m: Number(e.target.value) || 8,
                    },
                  }))
                }
              />
            </div>
            <div>
              <label htmlFor="rl-chat" className="field-label">
                Chat Requests / min
              </label>
              <input
                id="rl-chat"
                type="number"
                className="input"
                style={{ fontVariantNumeric: "tabular-nums" }}
                value={config.rateLimiting.chatRequestsPerMin}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    rateLimiting: {
                      ...c.rateLimiting,
                      chatRequestsPerMin: Number(e.target.value) || 20,
                    },
                  }))
                }
              />
            </div>
            <div>
              <label htmlFor="rl-chk" className="field-label">
                Checkout Burst / min
              </label>
              <input
                id="rl-chk"
                type="number"
                className="input"
                style={{ fontVariantNumeric: "tabular-nums" }}
                value={config.rateLimiting.checkoutBurstPerMin}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    rateLimiting: {
                      ...c.rateLimiting,
                      checkoutBurstPerMin: Number(e.target.value) || 12,
                    },
                  }))
                }
              />
            </div>
          </div>

          <ToggleSwitch
            checked={config.largePayoutGuard.enabled}
            label="Large-Payout Verification Guard"
            hint="Flag & require explicit review for withdrawals above threshold"
            onChange={(next) =>
              setConfig((c) => ({
                ...c,
                largePayoutGuard: { ...c.largePayoutGuard, enabled: next },
              }))
            }
          />

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", alignItems: "end" }}>
            <div>
              <label htmlFor="lpg-amt" className="field-label">
                Threshold (GHS)
              </label>
              <input
                id="lpg-amt"
                type="number"
                className="input"
                style={{ fontVariantNumeric: "tabular-nums" }}
                value={config.largePayoutGuard.thresholdGhs}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    largePayoutGuard: {
                      ...c.largePayoutGuard,
                      thresholdGhs: Number(e.target.value) || 500,
                    },
                  }))
                }
              />
            </div>
            <ToggleSwitch
              checked={config.largePayoutGuard.require2faAboveThreshold}
              label="Require 2FA"
              onChange={(next) =>
                setConfig((c) => ({
                  ...c,
                  largePayoutGuard: {
                    ...c.largePayoutGuard,
                    require2faAboveThreshold: next,
                  },
                }))
              }
            />
          </div>
        </section>

        {/* 5. MASKED API KEY & WEBHOOK SIGNATURE STATUS */}
        <section style={cardStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "10px",
                background: "#DBEAFE",
                color: "#1E40AF",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              KEY
            </span>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ margin: 0, fontSize: "0.96rem", fontWeight: 700, color: "#0F172A" }}>
                Masked API Keys &amp; Webhook Signatures
              </h3>
              <p style={{ margin: 0, fontSize: "0.76rem", color: "#64748B" }}>
                Server-side secrets verification (raw keys are never exposed)
              </p>
            </div>
          </div>

          <div style={{ display: "grid", gap: "8px" }}>
            {secretsAudit.map((item) => (
              <div
                key={item.name}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "10px",
                  padding: "9px 11px",
                  borderRadius: "10px",
                  border: "1px solid #E2E8F0",
                  background: "#F8FAFC",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "0.83rem", fontWeight: 700, color: "#0F172A" }}>
                    {item.name}
                  </div>
                  <div style={{ fontSize: "0.73rem", color: "#64748B" }}>{item.detail}</div>
                </div>
                <span
                  style={{
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    padding: "3px 8px",
                    borderRadius: "8px",
                    fontVariantNumeric: "slashed-zero",
                    background: item.configured ? "#ECFDF5" : "#FFF1F2",
                    color: item.configured ? "#047857" : "#BE123C",
                    whiteSpace: "nowrap",
                  }}
                >
                  {item.masked}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* 6. AGENT API KEY & ACCESS MANAGEMENT */}
        <section style={cardStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "10px",
                background: "#FEF9C3",
                color: "#854D0E",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              AGT
            </span>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ margin: 0, fontSize: "0.96rem", fontWeight: 700, color: "#0F172A" }}>
                Agent API Key &amp; Access Management
              </h3>
              <p style={{ margin: 0, fontSize: "0.76rem", color: "#64748B" }}>
                Resellers use single-order manual dispatch &amp; dedicated storefronts (no external keys)
              </p>
            </div>
          </div>

          <ToggleSwitch
            checked={config.agentApiPolicy.externalKeysEnabled}
            label="External Agent Developer API Keys"
            hint="Recommended OFF: restricts agents to console dispatch & storefront sales"
            onChange={(next) =>
              setConfig((c) => ({
                ...c,
                agentApiPolicy: { ...c.agentApiPolicy, externalKeysEnabled: next },
              }))
            }
          />

          <div style={{ display: "grid", gap: "8px", maxHeight: "230px", overflowY: "auto" }}>
            {agents.length === 0 ? (
              <div style={{ fontSize: "0.8rem", color: "#64748B" }}>
                No registered agents yet.
              </div>
            ) : (
              agents.map((ag) => (
                <div
                  key={ag.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "10px",
                    padding: "8px 10px",
                    borderRadius: "10px",
                    border: "1px solid #E2E8F0",
                    background: "#F8FAFC",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: "0.83rem", fontWeight: 700, color: "#0F172A" }}>
                      {ag.full_name || ag.email}
                    </div>
                    <div style={{ fontSize: "0.72rem", color: "#64748B", fontVariantNumeric: "slashed-zero" }}>
                      {ag.phone || ag.email} · {ag.is_active ? "Active" : "Suspended"}
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-sm whitespace-nowrap ${
                      ag.is_active ? "btn-outline" : "btn-dark"
                    }`}
                    onClick={async () => {
                      await fetch("/api/admin/security", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          action: "toggle_agent_status",
                          agentId: ag.id,
                          isActive: !ag.is_active,
                        }),
                      });
                      await loadSec();
                    }}
                  >
                    {ag.is_active ? "Suspend" : "Activate"}
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* 7. ACTIVE ADMIN SESSIONS */}
        <section style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <div>
              <h3 style={{ margin: 0, fontSize: "0.96rem", fontWeight: 700, color: "#0F172A" }}>
                Active Admin Sessions ({sessions.length})
              </h3>
              <p style={{ margin: 0, fontSize: "0.76rem", color: "#64748B" }}>
                Revoke individual sessions or sign out all devices
              </p>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm whitespace-nowrap"
              onClick={async () => {
                await fetch("/api/admin/security", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "revoke_all_sessions" }),
                });
                setMsg({ type: "warn", text: "All active sessions revoked." });
                await loadSec();
              }}
            >
              Revoke All
            </button>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Session</th>
                  <th>IP</th>
                  <th>Created</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {sessions.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ color: "#64748B", fontSize: "0.8rem" }}>
                      No active sessions recorded.
                    </td>
                  </tr>
                ) : (
                  sessions.map((s) => (
                    <tr key={s.id}>
                      <td>{s.label}</td>
                      <td style={{ fontVariantNumeric: "tabular-nums slashed-zero" }}>
                        {s.ip_address || "-"}
                      </td>
                      <td style={{ fontSize: "0.74rem", fontVariantNumeric: "tabular-nums" }}>
                        {new Date(s.created_at).toLocaleString()}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm whitespace-nowrap"
                          onClick={async () => {
                            await fetch("/api/admin/auth/sessions/revoke", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ sessionId: s.id }),
                            });
                            await loadSec();
                          }}
                        >
                          Revoke
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* 8. SECURITY EVENT FEED (SUPABASE AUDIT LOGS) */}
        <section style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
            <div>
              <h3 style={{ margin: 0, fontSize: "0.96rem", fontWeight: 700, color: "#0F172A" }}>
                Security Event Feed
              </h3>
              <p style={{ margin: 0, fontSize: "0.76rem", color: "#64748B" }}>
                Live stream from Supabase audit_logs
              </p>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm whitespace-nowrap"
              onClick={loadSec}
            >
              Refresh
            </button>
          </div>

          <div style={{ display: "grid", gap: "8px", maxHeight: "260px", overflowY: "auto" }}>
            {securityEvents.length === 0 ? (
              <div style={{ fontSize: "0.8rem", color: "#64748B" }}>
                No audit events recorded yet.
              </div>
            ) : (
              securityEvents.map((ev) => (
                <div
                  key={ev.id}
                  style={{
                    padding: "9px 11px",
                    borderRadius: "10px",
                    border: "1px solid #E2E8F0",
                    background: "#F8FAFC",
                    display: "grid",
                    gap: "3px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                    <span style={{ fontSize: "0.76rem", fontWeight: 700, color: "#0F172A" }}>
                      {ev.action}
                    </span>
                    <span style={{ fontSize: "0.7rem", color: "#64748B", fontVariantNumeric: "tabular-nums" }}>
                      {new Date(ev.created_at).toLocaleString()}
                    </span>
                  </div>
                  {ev.details && (
                    <div style={{ fontSize: "0.74rem", color: "#475569", wordBreak: "break-word" }}>
                      {ev.details}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}


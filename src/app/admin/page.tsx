"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { DATA_PACKAGES, type NetworkCode } from "@/lib/catalog";
import type { OrderRow, PayoutRequestRow, WalletTransactionRow } from "@/lib/db";
import type {
  CustomerWalletProfile,
  CustomerWalletTx,
} from "@/components/CustomerWalletModal";
import { ManageOrderModal } from "@/components/admin/ManageOrderModal";
import {
  LogsTab,
  PricingTab,
  SecurityCenterTab,
  SettingsTab,
} from "@/components/admin/AdminExtraTabs";

type AdminTab =
  | "overview"
  | "dispatch"
  | "orders"
  | "wallets"
  | "agents"
  | "payouts"
  | "pricing"
  | "settings"
  | "webhooks"
  | "audit"
  | "security";

interface OverviewResponse {
  timeframe: string;
  mode: string;
  dbWarning?: string | null;
  kpis: {
    grossRevenuePesewas: number;
    netProfitPesewas: number;
    wholesaleLiquidity: { balance: number | null; currency: string; mode: string };
    customerWallets: { totalBalancePesewas: number; activeCount: number };
    orders: {
      deliveredCount: number;
      processingCount: number;
      awaitingCount: number;
      totalCount: number;
    };
  };
  today: {
    deliveredCount: number;
    processingCount: number;
    gbTotal: number;
    gbByNetwork: Record<string, number>;
    tfGbTotal: number;
  };
  channels: {
    storefront: {
      profitPesewas: number;
      revenuePesewas: number;
      orderCount: number;
    };
    agents: {
      adminProfitPesewas: number;
      agentEarnedMarginPesewas: number;
      revenuePesewas: number;
      orderCount: number;
    };
  };
  badges: {
    totalOrders: number;
    awaitingOrders: number;
    walletsCount: number;
    agentsCount: number;
    pendingPayouts: number;
  };
  networkLocks: Array<{
    network: string;
    is_locked: boolean;
    maintenance_message: string | null;
  }>;
  deliveryTracker?: {
    providerConnected: boolean;
    providerLatencyMs: number | null;
    paystackConfigured: boolean;
    networks: Array<{
      network: "MTN" | "TELECEL" | "AIRTELTIGO";
      label: string;
      isLocked: boolean;
      providerOnline: boolean;
      status?: "Online" | "Slow" | "Offline";
      providerBundlesCount: number;
      processingCount: number;
      deliveredCount: number;
      avgDeliveryMinutes: number | null;
      avgDeliverySeconds?: number | null;
      lastDeliverySeconds?: number | null;
      providerSpeedLabel?: string | null;
    }>;
  };
  paystackPayments: Array<{
    id: string;
    reference: string;
    customer_email: string;
    package_name: string;
    amount_pesewas: number;
    status: string;
    created_at: string;
  }>;
}

interface AdminAgentRow {
  id: string;
  email: string;
  username: string | null;
  full_name: string;
  phone: string;
  store_slug: string | null;
  store_name: string | null;
  storefront_unlocked: boolean;
  is_suspended: boolean;
  wallet_balance_pesewas: number;
  self_funded_pesewas: number;
  admin_funded_pesewas: number;
  unpaid_profit_pesewas: number;
  custom_dealer_prices_json?: string | null;
  ordersToday: number;
  totalOrders: number;
  deliveredCount: number;
}

interface AdminPayoutRow extends PayoutRequestRow {
  agent_name: string;
  agent_email: string;
}

const EMPTY_OVERVIEW: OverviewResponse = {
  timeframe: "all",
  mode: "SIMULATED",
  dbWarning: null,
  kpis: {
    grossRevenuePesewas: 0,
    netProfitPesewas: 0,
    wholesaleLiquidity: { balance: null, currency: "GHS", mode: "SIMULATED" },
    customerWallets: { totalBalancePesewas: 0, activeCount: 0 },
    orders: { deliveredCount: 0, processingCount: 0, awaitingCount: 0, totalCount: 0 },
  },
  today: {
    deliveredCount: 0,
    processingCount: 0,
    gbTotal: 0,
    gbByNetwork: { MTN: 0, TELECEL: 0, AIRTELTIGO: 0 },
    tfGbTotal: 0,
  },
  channels: {
    storefront: { profitPesewas: 0, revenuePesewas: 0, orderCount: 0 },
    agents: {
      adminProfitPesewas: 0,
      agentEarnedMarginPesewas: 0,
      revenuePesewas: 0,
      orderCount: 0,
    },
  },
  badges: {
    totalOrders: 0,
    awaitingOrders: 0,
    walletsCount: 0,
    agentsCount: 0,
    pendingPayouts: 0,
  },
  networkLocks: [],
  deliveryTracker: {
    providerConnected: false,
    providerLatencyMs: null,
    paystackConfigured: false,
    networks: [
      {
        network: "MTN",
        label: "MTN",
        isLocked: false,
        providerOnline: true,
        status: "Online",
        providerBundlesCount: 0,
        processingCount: 0,
        deliveredCount: 0,
        avgDeliveryMinutes: null,
        avgDeliverySeconds: null,
        lastDeliverySeconds: null,
      },
      {
        network: "TELECEL",
        label: "Telecel",
        isLocked: false,
        providerOnline: true,
        status: "Online",
        providerBundlesCount: 0,
        processingCount: 0,
        deliveredCount: 0,
        avgDeliveryMinutes: null,
        avgDeliverySeconds: null,
        lastDeliverySeconds: null,
      },
      {
        network: "AIRTELTIGO",
        label: "AT",
        isLocked: false,
        providerOnline: true,
        status: "Online",
        providerBundlesCount: 0,
        processingCount: 0,
        deliveredCount: 0,
        avgDeliveryMinutes: null,
        avgDeliverySeconds: null,
        lastDeliverySeconds: null,
      },
    ],
  },
  paystackPayments: [],
};

export default function AdminDashboardPage() {
  const [authed, setAuthed] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [needs2fa, setNeeds2fa] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [adminProfile, setAdminProfile] = useState({
    displayName: "Simon Agbove",
    avatarInitial: "S",
  });
  const [profileNameDraft, setProfileNameDraft] = useState("");

  const [tab, setTab] = useState<AdminTab>("overview");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [moreDrawerOpen, setMoreDrawerOpen] = useState(false);
  const [timeframe, setTimeframe] = useState<"all" | "today" | "7d" | "30d">("all");
  const [announceModalOpen, setAnnounceModalOpen] = useState(false);
  const [annTarget, setAnnTarget] = useState<"ALL" | "STOREFRONT" | "AGENT">("ALL");
  const [annMsg, setAnnMsg] = useState("");
  const [annActive, setAnnActive] = useState(false);

  const [overview, setOverview] = useState<OverviewResponse>(EMPTY_OVERVIEW);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [agents, setAgents] = useState<AdminAgentRow[]>([]);
  const [payoutsData, setPayoutsData] = useState<{
    totalUnpaidProfitPesewas: number;
    payouts: AdminPayoutRow[];
  }>({ totalUnpaidProfitPesewas: 0, payouts: [] });
  const [walletsData, setWalletsData] = useState<{
    stats: {
      totalUsers: number;
      totalBalancePesewas: number;
      totalDepositedPesewas: number;
    };
    wallets: CustomerWalletProfile[];
  }>({
    stats: { totalUsers: 0, totalBalancePesewas: 0, totalDepositedPesewas: 0 },
    wallets: [],
  });

  // Filters
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("ALL");
  const [orderNetworkFilter, setOrderNetworkFilter] = useState("ALL");
  const [walletSearch, setWalletSearch] = useState("");

  // Modals
  const [selectedOrder, setSelectedOrder] = useState<OrderRow | null>(null);
  const [busyOrder, setBusyOrder] = useState(false);
  const [paystackModalOpen, setPaystackModalOpen] = useState(false);
  const [dispNet, setDispNet] = useState<NetworkCode>("MTN");
  const [dispBundle, setDispBundle] = useState(
    DATA_PACKAGES.find((p) => p.network === "MTN")?.bundleCode || ""
  );
  const [dispPhone, setDispPhone] = useState("");
  const [dispName, setDispName] = useState("");
  const [dispBusy, setDispBusy] = useState(false);

  const [activityModal, setActivityModal] = useState<{
    agent: AdminAgentRow;
    orders: OrderRow[];
    transactions: WalletTransactionRow[];
    payouts: PayoutRequestRow[];
  } | null>(null);
  const [dealerAgent, setDealerAgent] = useState<AdminAgentRow | null>(null);
  const [dealerDraft, setDealerDraft] = useState<Record<string, string>>({});
  const [walletLedger, setWalletLedger] = useState<{
    wallet: CustomerWalletProfile;
    transactions: CustomerWalletTx[];
    reconciliation: {
      recordedBalancePesewas: number;
      ledgerSumPesewas: number;
      driftPesewas: number;
    };
  } | null>(null);
  const [walletAdjust, setWalletAdjust] = useState<{
    phone: string;
    direction: "credit" | "debit";
    amountGhs: string;
    reason: string;
  } | null>(null);

  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [retryingFailed, setRetryingFailed] = useState(false);

  const loadOverview = useCallback(async (tf = timeframe) => {
    const res = await fetch(`/api/admin/overview?timeframe=${encodeURIComponent(tf)}`);
    if (res.ok) {
      setOverview((await res.json()) as OverviewResponse);
    }
  }, [timeframe]);

  const loadOrders = useCallback(async () => {
    const res = await fetch("/api/admin/orders");
    if (res.ok) {
      const json = (await res.json()) as { orders: OrderRow[] };
      setOrders(json.orders || []);
      return json.orders || [];
    }
    return [];
  }, []);

  const loadAgents = useCallback(async () => {
    const res = await fetch("/api/admin/agents");
    if (res.ok) {
      const json = (await res.json()) as { agents: AdminAgentRow[] };
      setAgents(json.agents || []);
    }
  }, []);

  const loadPayouts = useCallback(async () => {
    const res = await fetch("/api/admin/payouts");
    if (res.ok) {
      setPayoutsData(await res.json());
    }
  }, []);

  const loadWallets = useCallback(async (q = "") => {
    const res = await fetch(
      `/api/admin/wallets${q ? `?q=${encodeURIComponent(q)}` : ""}`
    );
    if (res.ok) {
      setWalletsData(await res.json());
    }
  }, []);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    fetch("/api/admin/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { profile?: { displayName: string; avatarInitial: string } } | null) => {
        if (json?.profile) {
          setAdminProfile(json.profile);
          setProfileNameDraft(json.profile.displayName);
          setAuthed(true);
        }
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  useEffect(() => {
    if (!authed) return;
    let cancelled = false;
    const interval = setInterval(() => {
      if (cancelled) return;
      fetch(`/api/admin/overview?timeframe=${encodeURIComponent(timeframe)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((json: OverviewResponse | null) => {
          if (!cancelled && json) setOverview(json);
        })
        .catch(() => null);
    }, 30000);

    fetch(`/api/admin/overview?timeframe=${encodeURIComponent(timeframe)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json: OverviewResponse | null) => {
        if (!cancelled && json) setOverview(json);
      })
      .catch(() => null);

    fetch("/api/admin/orders")
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { orders?: OrderRow[] } | null) => {
        if (!cancelled && json?.orders) setOrders(json.orders);
      })
      .catch(() => null);

    fetch("/api/admin/settings")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          json: {
            announcement?: {
              target: "ALL" | "STOREFRONT" | "AGENT";
              message: string;
              active: boolean;
            } | null;
          } | null
        ) => {
          if (!cancelled && json?.announcement) {
            setAnnTarget(json.announcement.target);
            setAnnMsg(json.announcement.message);
            setAnnActive(json.announcement.active);
          }
        }
      )
      .catch(() => null);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [authed, timeframe]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password,
          totpCode: needs2fa ? totpCode : undefined,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        requires2fa?: boolean;
        error?: string;
      };
      if (json.requires2fa) {
        setNeeds2fa(true);
        return;
      }
      if (!res.ok || !json.ok) {
        setAuthError(json.error || "Sign in failed.");
        return;
      }
      setPassword("");
      setTotpCode("");
      setNeeds2fa(false);
      setAuthed(true);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/auth/logout", { method: "POST" });
    setAuthed(false);
  }

  async function handleOrderAction(
    orderId: string,
    action: "sync" | "retry" | "complete" | "refund"
  ) {
    setBusyOrder(true);
    setBannerMsg(null);
    const actionLabels: Record<typeof action, string> = {
      retry: "re-dispatched",
      sync: "synced with provider",
      complete: "marked as delivered",
      refund: "refunded",
    };
    try {
      const res = await fetch(
        `/api/admin/orders/${encodeURIComponent(orderId)}/${action}`,
        { method: "POST" }
      );
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBannerMsg(json.error || `Failed to update order (${actionLabels[action]}).`);
      } else {
        setBannerMsg(`Order ${orderId} ${actionLabels[action]}.`);
      }
      const updatedList = await loadOrders();
      const refreshed = updatedList.find((o) => o.id === orderId) || null;
      setSelectedOrder(refreshed);
      await loadOverview(timeframe);
    } finally {
      setBusyOrder(false);
    }
  }

  async function handleDeleteOrder(orderId: string) {
    setBusyOrder(true);
    try {
      const res = await fetch(
        `/api/admin/orders/${encodeURIComponent(orderId)}/delete`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setSelectedOrder(null);
        setBannerMsg(`Order ${orderId} deleted.`);
        await loadOrders();
        await loadOverview(timeframe);
      }
    } finally {
      setBusyOrder(false);
    }
  }

  async function handleManualDispatch(e: React.FormEvent) {
    e.preventDefault();
    setDispBusy(true);
    setBannerMsg(null);
    try {
      const res = await fetch("/api/admin/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          network: dispNet,
          bundleCode: dispBundle,
          recipientPhone: dispPhone,
          customerName: dispName,
        }),
      });
      const json = (await res.json()) as {
        orderId?: string;
        status?: string;
        error?: string;
      };
      if (!res.ok) {
        setBannerMsg(json.error || "Dispatch failed.");
        return;
      }
      setDispPhone("");
      setDispName("");
      setBannerMsg(`Dispatched ${json.orderId} (${json.status}).`);
      await loadOrders();
      await loadOverview(timeframe);
    } finally {
      setDispBusy(false);
    }
  }

  async function handleAgentManage(
    agentId: string,
    payload: {
      action:
        | "fund_wallet"
        | "debit_wallet"
        | "set_dealer_prices"
        | "settle_profit"
        | "toggle_storefront"
        | "toggle_suspend"
        | "delete_agent";
      amountGhs?: number;
      dealerPrices?: Record<string, number>;
    }
  ) {
    const res = await fetch(`/api/admin/agents/${encodeURIComponent(agentId)}/manage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setBannerMsg(json.error || "Agent action failed.");
      return;
    }
    setBannerMsg("Agent updated.");
    await loadAgents();
  }

  function exportAgentsCsv() {
    const headers = [
      "ID",
      "Name",
      "Username",
      "Email",
      "Phone",
      "Balance_GHS",
      "Self_Funded_GHS",
      "Admin_Funded_GHS",
      "Unpaid_Profit_GHS",
      "Orders_Today",
      "Total_Orders",
    ];
    const lines = agents.map((a) =>
      [
        a.id,
        `"${a.full_name.replace(/"/g, '""')}"`,
        a.username || "",
        a.email,
        a.phone,
        (a.wallet_balance_pesewas / 100).toFixed(2),
        (a.self_funded_pesewas / 100).toFixed(2),
        (a.admin_funded_pesewas / 100).toFixed(2),
        (a.unpaid_profit_pesewas / 100).toFixed(2),
        a.ordersToday,
        a.totalOrders,
      ].join(",")
    );
    const csv = [headers.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `swifthub-agents-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderNetworkFilter !== "ALL" && o.network !== orderNetworkFilter) {
        return false;
      }
      if (orderStatusFilter === "DELIVERED" && o.status !== "DELIVERED") return false;
      if (
        orderStatusFilter === "PROCESSING" &&
        o.status !== "PAID_PROCESSING" &&
        o.status !== "PROCESSING_SUPPLIER"
      ) {
        return false;
      }
      if (orderStatusFilter === "AWAITING" && o.status !== "AWAITING_DISPATCH") {
        return false;
      }
      if (
        orderStatusFilter === "FAILED" &&
        o.status !== "FAILED_DELIVERY" &&
        !o.wallet_refunded &&
        !o.agent_refunded
      ) {
        return false;
      }
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        (o.recipient_phone || "").toLowerCase().includes(q) ||
        o.customer_email.toLowerCase().includes(q) ||
        (o.store_slug || "").toLowerCase().includes(q)
      );
    });
  }, [orders, orderSearch, orderStatusFilter, orderNetworkFilter]);

  const switchTab = (next: AdminTab) => {
    setTab(next);
    setMoreDrawerOpen(false);
    if (next === "agents") loadAgents();
    if (next === "payouts") loadPayouts();
    if (next === "wallets") loadWallets(walletSearch);
  };

  if (checkingAuth) {
    return (
      <div style={{ minHeight: "100svh", display: "grid", placeItems: "center" }}>
        <p style={{ color: "var(--muted)" }}>Verifying Admin session...</p>
      </div>
    );
  }

  if (!authed) {
    return (
      <div
        style={{
          minHeight: "100svh",
          display: "grid",
          placeItems: "center",
          padding: "24px 16px",
          background:
            "linear-gradient(135deg, #0b1120 0%, #111c33 55%, #172554 100%)",
        }}
      >
        <div
          style={{
            maxWidth: "430px",
            width: "100%",
            borderRadius: "20px",
            overflow: "hidden",
            background: "#ffffff",
            border: "1px solid rgba(255, 204, 0, 0.35)",
            boxShadow: "0 24px 48px -12px rgba(0, 0, 0, 0.45)",
          }}
        >
          {/* Executive Header Banner */}
          <div
            style={{
              background: "linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)",
              color: "#ffffff",
              padding: "22px 24px",
              borderBottom: "3px solid #ffcc00",
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <Image
              src="/logo.jpg"
              alt="SWIFTHUB DATA"
              width={52}
              height={38}
              className="brand-logo"
              style={{ borderRadius: "8px", background: "#fff" }}
            />
            <div>
              <div
                style={{
                  fontSize: "0.7rem",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                  color: "#ffcc00",
                }}
              >
                SWIFTHUB DATA
              </div>
              <h1 style={{ margin: "2px 0 0", fontSize: "1.2rem", fontWeight: 800 }}>
                Operations Command
              </h1>
            </div>
          </div>

          <div style={{ padding: "24px" }}>
            <p
              style={{
                margin: "0 0 18px",
                fontSize: "0.85rem",
                color: "#475569",
                lineHeight: 1.5,
              }}
            >
              Sign in with your administrator credentials to manage orders,
              customer wallets, agents, and network killswitches.
            </p>

            <form onSubmit={handleLogin} style={{ display: "grid", gap: "14px" }}>
              <div>
                <label htmlFor="adm-pw" className="field-label">
                  Admin Password / PIN
                </label>
                <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                  <input
                    id="adm-pw"
                    type={showPassword ? "text" : "password"}
                    className="input"
                    style={{ width: "100%", paddingRight: "44px" }}
                    placeholder="Enter ADMIN_PASSWORD"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    title={showPassword ? "Hide password" : "Show password"}
                    style={{
                      position: "absolute",
                      right: "6px",
                      width: "32px",
                      height: "32px",
                      border: "none",
                      borderRadius: "8px",
                      background: "transparent",
                      color: "#64748B",
                      display: "grid",
                      placeItems: "center",
                      cursor: "pointer",
                    }}
                  >
                    {showPassword ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                        <path d="m14.12 14.12a3 3 0 1 1-4.24-4.24" />
                        <line x1="1" y1="1" x2="23" y2="23" />
                      </svg>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>

              {needs2fa && (
                <div>
                  <label htmlFor="adm-2fa" className="field-label">
                    2FA Authenticator Code
                  </label>
                  <input
                    id="adm-2fa"
                    inputMode="numeric"
                    maxLength={6}
                    className="input mono"
                    placeholder="123456"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    required
                  />
                </div>
              )}

              {authError && <div className="alert-error">{authError}</div>}

              <button
                type="submit"
                className="btn btn-primary btn-full whitespace-nowrap"
                disabled={authBusy}
                style={{ padding: "12px 16px", fontWeight: 800 }}
              >
                {authBusy ? "Authenticating..." : "Sign In to Operations →"}
              </button>
            </form>

            <div
              style={{
                marginTop: "18px",
                paddingTop: "14px",
                borderTop: "1px solid #e2e8f0",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                fontSize: "0.74rem",
                color: "#64748b",
              }}
            >
              <span>2FA Ready · Rate-Limited</span>
              <Link href="/" style={{ color: "#2563eb", fontWeight: 600 }}>
                ← Back to Storefront
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="ops-portal"
      style={{
        minHeight: "100svh",
        display: "flex",
        flexDirection: "column",
        overflowX: "hidden",
        background: "#f1f5f9",
      }}
    >
      <header className="ops-topbar">
        <div className="ops-topbar-inner">
          <div style={{ display: "flex", gap: "10px", alignItems: "center", minWidth: 0 }}>
            <button
              type="button"
              className="icon-nav-btn"
              onClick={() => setMoreDrawerOpen(true)}
              aria-label="Open Admin Navigation"
              title="Menu"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="4" x2="20" y1="6" y2="6" />
                <line x1="4" x2="20" y1="12" y2="12" />
                <line x1="4" x2="20" y1="18" y2="18" />
              </svg>
            </button>
            <Link href="/" className="brand" style={{ fontSize: "0.95rem" }}>
              <Image
                src="/logo.jpg"
                alt="SWIFTHUB DATA"
                width={44}
                height={32}
                className="brand-logo"
              />
              <span>Swift Hub · Ops</span>
            </Link>
          </div>
        </div>
      </header>

      <div className="admin-shell">
        <aside
          className={`admin-sidebar ${sidebarCollapsed ? "collapsed" : ""}`}
          aria-label="Admin sidebar navigation"
        >
          <button
            type="button"
            className="admin-sidebar-item"
            onClick={() => setSidebarCollapsed((v) => !v)}
            style={{ justifyContent: "center", color: "var(--muted)" }}
          >
            {sidebarCollapsed ? "»" : "« Collapse Sidebar"}
          </button>

          {(
            [
              { id: "overview", label: "Overview", badge: null },
              { id: "dispatch", label: "Dispatch", badge: null },
              {
                id: "orders",
                label: "Orders",
                badge: overview?.badges.totalOrders ?? orders.length,
              },
              {
                id: "wallets",
                label: "Customer Wallets",
                badge: overview?.badges.walletsCount ?? 0,
              },
              {
                id: "agents",
                label: "Agents",
                badge: overview?.badges.agentsCount ?? 0,
              },
              {
                id: "payouts",
                label: "Payouts",
                badge: overview?.badges.pendingPayouts ?? 0,
              },
              { id: "pricing", label: "Pricing", badge: null },
              { id: "settings", label: "Settings", badge: null },
              { id: "webhooks", label: "Webhooks", badge: null },
              { id: "audit", label: "Audit Logs", badge: null },
              { id: "security", label: "Security", badge: null },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className={`admin-sidebar-item ${tab === item.id ? "active" : ""}`}
              onClick={() => switchTab(item.id)}
              title={item.label}
            >
              <span>{sidebarCollapsed ? item.label.slice(0, 2) : item.label}</span>
              {!sidebarCollapsed && item.badge !== null && (
                <span className="admin-sidebar-badge mono">{item.badge}</span>
              )}
            </button>
          ))}
        </aside>

        <main className="admin-main">
          <div className="container" style={{ minWidth: 0, maxWidth: "100%" }}>
            {bannerMsg && (
              <div className="alert-warn" style={{ marginBottom: "14px" }}>
                {bannerMsg}
              </div>
            )}

          {/* TAB 1: OVERVIEW */}
          {tab === "overview" && (
            <div style={{ display: "grid", gap: "18px", minWidth: 0 }}>
              {overview.dbWarning && (
                <div className="alert-error">
                  <strong>Supabase Notice:</strong> {overview.dbWarning} — Run{" "}
                  <span className="mono">supabase/schema.sql</span> in Supabase SQL Editor
                  and verify <span className="mono">SUPABASE_SERVICE_ROLE_KEY</span> in{" "}
                  <span className="mono">.env.local</span>.
                </div>
              )}
              {/* Controls + Carrier Bar */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "10px",
                }}
              >
                <div className="ops-seg">
                  {(
                    [
                      { id: "all", label: "All Time" },
                      { id: "today", label: "Today" },
                      { id: "7d", label: "7D" },
                      { id: "30d", label: "30D" },
                    ] as const
                  ).map((tf) => (
                    <button
                      key={tf.id}
                      type="button"
                      className={`ops-seg-btn ${timeframe === tf.id ? "active" : ""}`}
                      onClick={() => setTimeframe(tf.id)}
                    >
                      {tf.label}
                    </button>
                  ))}
                </div>

                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn ops-btn-amber btn-sm whitespace-nowrap"
                    onClick={() => switchTab("dispatch")}
                  >
                    + Dispatch
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm whitespace-nowrap"
                    onClick={() => setAnnounceModalOpen(true)}
                  >
                    {annActive ? "● Announce" : "Announce"}
                  </button>
                </div>
              </div>

              {/* Active Announcement Banner */}
              {annActive && annMsg && (
                <div
                  className="alert-warn"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "10px",
                    flexWrap: "wrap",
                  }}
                >
                  <span>
                    <strong>Live Notice ({annTarget}):</strong> {annMsg}
                  </span>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm whitespace-nowrap"
                    onClick={() => setAnnounceModalOpen(true)}
                  >
                    Edit
                  </button>
                </div>
              )}

              {/* Compact Carrier Delivery Time Strip */}
              <div
                style={{
                  background: "#FFFFFF",
                  border: "1px solid rgba(226, 232, 240, 0.85)",
                  borderRadius: "12px",
                  padding: "10px 14px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "flex-start",
                  flexWrap: "wrap",
                  gap: "12px",
                  boxShadow: "0 1px 2px rgba(15, 23, 42, 0.03)",
                  minWidth: 0,
                }}
              >
                {/* Left: Activity Icon + Delivery Speed */}
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                    flexShrink: 0,
                  }}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#0F172A"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
                  </svg>
                  <span
                    className="whitespace-nowrap"
                    style={{
                      fontSize: "0.78rem",
                      fontWeight: 600,
                      color: "#334155",
                    }}
                  >
                    Delivery Speed
                  </span>
                </div>

                {/* Inline Carrier Pills */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "8px",
                    minWidth: 0,
                  }}
                >
                  {(overview.deliveryTracker?.networks || []).map((item) => {
                    const dotColor =
                      item.network === "MTN"
                        ? "#FACC15"
                        : item.network === "TELECEL"
                          ? "#EF4444"
                          : "#3B82F6";

                    const formatDuration = (sec: number | null | undefined) => {
                      if (sec === null || sec === undefined) return "—";
                      if (sec < 60) return `${sec}s`;
                      const m = Math.floor(sec / 60);
                      const rem = sec % 60;
                      return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
                    };

                    const avgLabel = formatDuration(item.avgDeliverySeconds);
                    const lastLabel = formatDuration(item.lastDeliverySeconds);
                    const speedText = item.isLocked
                      ? "Paused"
                      : avgLabel !== "—"
                        ? avgLabel
                        : "—";
                    const speedColor = item.isLocked
                      ? "#BE123C"
                      : item.avgDeliverySeconds !== null &&
                          item.avgDeliverySeconds !== undefined &&
                          item.avgDeliverySeconds > 300
                        ? "#B45309"
                        : avgLabel === "—"
                          ? "#64748B"
                          : "#0F172A";

                    return (
                      <div
                        key={item.network}
                        title={
                          item.avgDeliverySeconds !== null && item.avgDeliverySeconds !== undefined
                            ? `Avg of last 10 delivered orders • Last: ${lastLabel}`
                            : "Waiting for first delivered order from Bundle Server"
                        }
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "7px",
                          padding: "4px 11px",
                          borderRadius: "9999px",
                          border: "1px solid #E2E8F0",
                          background: "#F8FAFC",
                          fontSize: "0.76rem",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <span
                          style={{
                            width: "7px",
                            height: "7px",
                            borderRadius: "9999px",
                            background: dotColor,
                            flexShrink: 0,
                          }}
                        />
                        <span style={{ fontWeight: 600, color: "#0F172A" }}>
                          {item.label}
                        </span>
                        <span
                          style={{
                            color: speedColor,
                            fontWeight: 700,
                            fontVariantNumeric: "tabular-nums slashed-zero",
                          }}
                        >
                          {speedText}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Primary 4-Card KPI Strip (2x2 on mobile, 4x1 on desktop) */}
              <div className="admin-kpi-grid">
                <button
                  type="button"
                  className="ops-kpi-card ops-kpi-hero"
                  style={{ cursor: "pointer" }}
                  onClick={() => setPaystackModalOpen(true)}
                >
                  <div className="ops-kpi-head">
                    <span className="ops-kpi-label">Gross Revenue</span>
                    <span className="ops-icon-badge ops-badge-amber-dark" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="12" x2="12" y1="2" y2="22" />
                        <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                      </svg>
                    </span>
                  </div>
                  <div className="ops-kpi-value">
                    GHS {(overview.kpis.grossRevenuePesewas / 100).toFixed(2)}
                  </div>
                  <div className="ops-amber-pill" style={{ whiteSpace: "nowrap" }}>
                    Net Profit: GHS {(overview.kpis.netProfitPesewas / 100).toFixed(2)}
                  </div>
                </button>

                <div
                  className="ops-kpi-card"
                  style={{
                    background: "linear-gradient(135deg, #FEF9C3 0%, #FEF08A 100%)",
                    border: "1px solid #FDE047",
                  }}
                >
                  <div className="ops-kpi-head">
                    <span className="ops-kpi-label" style={{ color: "#854D0E" }}>
                      Wholesale Liquidity
                    </span>
                    <span
                      className="ops-icon-badge"
                      style={{ background: "#FFCC00", color: "#0F172A" }}
                      aria-hidden="true"
                    >
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                      </svg>
                    </span>
                  </div>
                  <div className="ops-kpi-value" style={{ color: "#0F172A" }}>
                    {overview.kpis.wholesaleLiquidity.balance !== null
                      ? `GHS ${overview.kpis.wholesaleLiquidity.balance.toFixed(2)}`
                      : overview.mode === "API"
                      ? "Unavailable"
                      : "Simulated"}
                  </div>
                  <div className="ops-kpi-sub" style={{ display: "flex", gap: "6px", alignItems: "center", color: "#713F12" }}>
                    <span>Bundle Server Stock</span>
                    {overview.kpis.wholesaleLiquidity.balance !== null &&
                      overview.kpis.wholesaleLiquidity.balance <= 200 && (
                        <span
                          className="status-pill"
                          style={{ background: "#fff1f2", color: "#e11d48" }}
                        >
                          Low Stock
                        </span>
                      )}
                  </div>
                </div>

                <button
                  type="button"
                  className="ops-kpi-card"
                  style={{ cursor: "pointer" }}
                  onClick={() => switchTab("wallets")}
                >
                  <div className="ops-kpi-head">
                    <span className="ops-kpi-label">Customer Wallets</span>
                    <span className="ops-icon-badge ops-badge-blue" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
                        <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
                      </svg>
                    </span>
                  </div>
                  <div className="ops-kpi-value">
                    GHS {(overview.kpis.customerWallets.totalBalancePesewas / 100).toFixed(2)}
                  </div>
                  <div className="ops-kpi-sub">
                    {overview.kpis.customerWallets.activeCount} active wallets
                  </div>
                </button>

                <div className="ops-kpi-card">
                  <div className="ops-kpi-head">
                    <span className="ops-kpi-label">Delivered Orders</span>
                    <span className="ops-icon-badge ops-badge-emerald" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    </span>
                  </div>
                  <div className="ops-kpi-value">
                    {overview.kpis.orders.deliveredCount} / {overview.kpis.orders.totalCount}
                  </div>
                  <div className="ops-kpi-sub" style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                    <span>{overview.kpis.orders.processingCount} processing</span>
                    {overview.badges.awaitingOrders > 0 && (
                      <button
                        type="button"
                        className="btn ops-btn-amber btn-sm"
                        style={{ padding: "1px 7px", fontSize: "0.7rem" }}
                        onClick={() => {
                          setOrderStatusFilter("AWAITING");
                          switchTab("orders");
                        }}
                      >
                        {overview.badges.awaitingOrders} awaiting
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Channel Profit 2-Card Strip */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: "12px",
                }}
              >
                <div
                  className="ops-kpi-card"
                  style={{
                    background: "linear-gradient(135deg, #ECFDF5 0%, #D1FAE5 100%)",
                    border: "1px solid #6EE7B7",
                  }}
                >
                  <div className="ops-kpi-head">
                    <span className="ops-kpi-label" style={{ color: "#065F46" }}>
                      Storefront Profit
                    </span>
                    <span
                      className="ops-icon-badge"
                      style={{ background: "#10B981", color: "#FFFFFF" }}
                      aria-hidden="true"
                    >
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
                        <polyline points="16 7 22 7 22 13" />
                      </svg>
                    </span>
                  </div>
                  <div className="ops-kpi-value" style={{ fontSize: "1.25rem", color: "#064E3B" }}>
                    GHS {(overview.channels.storefront.profitPesewas / 100).toFixed(2)}
                  </div>
                  <div
                    className="ops-kpi-sub"
                    style={{
                      background: "rgba(255, 255, 255, 0.65)",
                      padding: "6px 8px",
                      borderRadius: "8px",
                      color: "#065f46",
                    }}
                  >
                    {overview.channels.storefront.orderCount} orders · Rev GHS{" "}
                    {(overview.channels.storefront.revenuePesewas / 100).toFixed(2)}
                  </div>
                </div>

                <div className="ops-kpi-card">
                  <div className="ops-kpi-head">
                    <span className="ops-kpi-label">Agents Profit</span>
                    <span className="ops-icon-badge ops-badge-indigo" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                        <circle cx="9" cy="7" r="4" />
                        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                      </svg>
                    </span>
                  </div>
                  <div className="ops-kpi-value" style={{ fontSize: "1.25rem" }}>
                    GHS {(overview.channels.agents.adminProfitPesewas / 100).toFixed(2)}
                  </div>
                  <div className="ops-kpi-sub">
                    {overview.channels.agents.orderCount} orders · Margin GHS{" "}
                    {(overview.channels.agents.agentEarnedMarginPesewas / 100).toFixed(2)}
                  </div>
                </div>
              </div>

              {/* Daily 2-Card Strip */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: "12px",
                }}
              >
                <div className="ops-kpi-card">
                  <div className="ops-kpi-head">
                    <span className="ops-kpi-label">Orders Today</span>
                    <span className="ops-icon-badge ops-badge-amber" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <polyline points="12 6 12 12 16 14" />
                      </svg>
                    </span>
                  </div>
                  <div className="ops-kpi-value" style={{ fontSize: "1.25rem" }}>
                    {overview.today.deliveredCount} delivered
                  </div>
                  <div className="ops-kpi-sub">
                    {overview.today.processingCount} processing since 12:00 AM
                  </div>
                </div>

                <div className="ops-kpi-card">
                  <div className="ops-kpi-head">
                    <span className="ops-kpi-label">GB Sold</span>
                    <span className="ops-icon-badge ops-badge-sky" aria-hidden="true">
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12.55a11 11 0 0 1 14.08 0" />
                        <path d="M1.42 9a16 16 0 0 1 21.16 0" />
                        <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
                        <line x1="12" x2="12.01" y1="20" y2="20" />
                      </svg>
                    </span>
                  </div>
                  <div className="ops-kpi-value" style={{ fontSize: "1.25rem" }}>
                    {overview.today.gbTotal} GB today
                  </div>
                  <div className="ops-kpi-sub">
                    {overview.today.tfGbTotal} GB total · MTN {overview.today.gbByNetwork.MTN || 0} ·
                    Tel {overview.today.gbByNetwork.TELECEL || 0} · AT{" "}
                    {overview.today.gbByNetwork.AIRTELTIGO || 0}
                  </div>
                </div>
              </div>

              {/* Network Performance Breakdown + Real-Time Activity Feed */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                  gap: "12px",
                }}
              >
                <div className="stat-box" style={{ display: "grid", gap: "10px" }}>
                  <div className="stat-label">Today&apos;s Network Volume Breakdown</div>
                  {(
                    [
                      { key: "MTN", color: "#ffcc00" },
                      { key: "TELECEL", color: "#e60000" },
                      { key: "AIRTELTIGO", color: "#2563eb" },
                    ] as const
                  ).map((n) => {
                    const gb = overview.today.gbByNetwork[n.key] || 0;
                    const maxGb = Math.max(
                      1,
                      overview.today.gbByNetwork.MTN || 0,
                      overview.today.gbByNetwork.TELECEL || 0,
                      overview.today.gbByNetwork.AIRTELTIGO || 0
                    );
                    const pct = Math.round((gb / maxGb) * 100);
                    return (
                      <div key={n.key} style={{ display: "grid", gap: "4px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", fontWeight: 600 }}>
                          <span>{n.key}</span>
                          <span className="mono">{gb} GB</span>
                        </div>
                        <div style={{ height: "8px", borderRadius: "999px", background: "var(--bg)", overflow: "hidden" }}>
                          <div style={{ width: `${pct}%`, height: "100%", background: n.color, borderRadius: "999px" }} />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="stat-box" style={{ display: "grid", gap: "8px" }}>
                  <div className="stat-label">Recent Activity Feed</div>
                  {orders.slice(0, 5).map((o) => (
                    <div
                      key={o.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "8px",
                        fontSize: "0.8rem",
                        paddingBottom: "6px",
                        borderBottom: "1px solid var(--border)",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong className="mono">{o.id}</strong> · {o.package_name}
                      </div>
                      <span className="status-pill">{o.status}</span>
                    </div>
                  ))}
                  {orders.length === 0 && (
                    <div style={{ fontSize: "0.82rem", color: "var(--muted)" }}>
                      No incoming orders yet. Orders and wallet events will appear here live.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ORDERS */}
          {tab === "orders" && (
            <div style={{ display: "grid", gap: "14px", minWidth: 0 }}>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <input
                  className="input"
                  style={{ flex: 1, minWidth: "200px" }}
                  placeholder="Search reference, phone, customer, or store..."
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                />
                <select
                  className="input"
                  style={{ width: "auto" }}
                  value={orderNetworkFilter}
                  onChange={(e) => setOrderNetworkFilter(e.target.value)}
                >
                  <option value="ALL">All Networks</option>
                  <option value="MTN">MTN</option>
                  <option value="TELECEL">Telecel</option>
                  <option value="AIRTELTIGO">AirtelTigo</option>
                </select>
                <select
                  className="input"
                  style={{ width: "auto" }}
                  value={orderStatusFilter}
                  onChange={(e) =>
                    setOrderStatusFilter(
                      e.target.value as
                        | "ALL"
                        | "DELIVERED"
                        | "PROCESSING"
                        | "AWAITING"
                        | "FAILED"
                    )
                  }
                >
                  <option value="ALL">All Status</option>
                  <option value="DELIVERED">Delivered</option>
                  <option value="PROCESSING">Processing</option>
                  <option value="AWAITING">Awaiting</option>
                  <option value="FAILED">Failed / Refunded</option>
                </select>
                <button
                  type="button"
                  className="btn btn-outline btn-sm whitespace-nowrap"
                  onClick={() => {
                    const headers = ["OrderID", "Package", "Recipient", "AmountGHS", "Status", "Provider", "CreatedAt"];
                    const rows = filteredOrders.map((o) =>
                      [
                        o.id,
                        `"${o.package_name.replace(/"/g, '""')}"`,
                        o.recipient_phone || "",
                        (o.amount_pesewas / 100).toFixed(2),
                        o.status,
                        o.supplier_provider,
                        o.created_at,
                      ].join(",")
                    );
                    const blob = new Blob([[headers.join(","), ...rows].join("\n")], { type: "text/csv" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `swifthub-orders-${new Date().toISOString().slice(0, 10)}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  Export CSV
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm whitespace-nowrap"
                  disabled={retryingFailed}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        "Retry all un-refunded FAILED_DELIVERY orders that do not already have a Bundle Server ID?"
                      )
                    ) {
                      return;
                    }
                    setRetryingFailed(true);
                    try {
                      const res = await fetch("/api/admin/orders/retry-failed", {
                        method: "POST",
                      });
                      const j = (await res.json()) as {
                        ok?: boolean;
                        error?: string;
                        totalScanned?: number;
                        retriedCount?: number;
                        failedCount?: number;
                        skippedRefunded?: number;
                        skippedHasSupplierId?: number;
                      };
                      if (!res.ok) {
                        setBannerMsg(j.error || "Failed to retry orders.");
                        return;
                      }
                      const parts = [`Retried ${j.retriedCount ?? 0} failed order(s).`];
                      if (j.skippedRefunded) {
                        parts.push(`${j.skippedRefunded} skipped (already refunded).`);
                      }
                      if (j.skippedHasSupplierId) {
                        parts.push(`${j.skippedHasSupplierId} skipped (already has Bundle Server ID — sync first).`);
                      }
                      if (j.failedCount) {
                        parts.push(`${j.failedCount} errored.`);
                      }
                      if ((j.totalScanned ?? 0) === 0) {
                        setBannerMsg("No failed orders to retry.");
                      } else {
                        setBannerMsg(parts.join(" "));
                      }
                      await loadOrders();
                      await loadOverview(timeframe);
                    } catch {
                      setBannerMsg("Network error while retrying failed orders.");
                    } finally {
                      setRetryingFailed(false);
                    }
                  }}
                >
                  {retryingFailed ? "Retrying..." : "Retry Failed"}
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm whitespace-nowrap"
                  onClick={async () => {
                    if (!window.confirm("Clear all FAILED_DELIVERY orders?")) return;
                    const res = await fetch("/api/admin/orders/clear-failed", {
                      method: "POST",
                    });
                    if (res.ok) {
                      const j = (await res.json()) as { deletedCount: number };
                      setBannerMsg(`Cleared ${j.deletedCount} failed order(s).`);
                      await loadOrders();
                      await loadOverview(timeframe);
                    }
                  }}
                >
                  Clear Failed
                </button>
                {orderSearch && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm whitespace-nowrap"
                    onClick={() => setOrderSearch("")}
                  >
                    Clear Filter
                  </button>
                )}
              </div>

              {/* Mobile Orders Card List */}
              <div
                className="ops-mobile-only"
                style={{
                  gridTemplateColumns: "minmax(0, 1fr)",
                  width: "100%",
                  minWidth: 0,
                  gap: "10px",
                }}
              >
                {filteredOrders.map((o) => {
                  const needsVerify =
                    o.status === "AWAITING_DISPATCH" ||
                    o.status === "FAILED_DELIVERY";
                  const stUpper = (o.status || "").toUpperCase();
                  const stStyle =
                    stUpper === "DELIVERED"
                      ? { background: "#ECFDF5", color: "#047857", border: "1px solid #A7F3D0" }
                      : stUpper.startsWith("FAILED") || stUpper.includes("REFUND")
                      ? { background: "#FFF1F2", color: "#BE123C", border: "1px solid #FECDD3" }
                      : { background: "#FEF3C7", color: "#92400E", border: "1px solid #FDE68A" };

                  let afaName = "";
                  if (o.afa_details_json) {
                    try {
                      const parsed = JSON.parse(o.afa_details_json) as { full_name?: string };
                      if (parsed.full_name) afaName = parsed.full_name;
                    } catch {
                      // ignore malformed JSON
                    }
                  }
                  const matchedAgent = o.agent_id
                    ? agents.find((a) => a.id === o.agent_id)?.full_name || ""
                    : "";
                  const emailLabel =
                    o.customer_email && !o.customer_email.endsWith("@guest.swifthubdata.com")
                      ? o.customer_email
                      : "";
                  const customerLabel = afaName || matchedAgent || emailLabel || "Guest Customer";
                  const primaryPhone = o.recipient_phone || o.customer_wallet_phone || "No Phone";

                  return (
                    <div
                      key={o.id}
                      onClick={() => setSelectedOrder(o)}
                      style={{
                        background: "#FFFFFF",
                        border: "1px solid #E2E8F0",
                        borderRadius: "14px",
                        padding: "14px",
                        display: "grid",
                        gridTemplateColumns: "minmax(0, 1fr)",
                        gap: "10px",
                        cursor: "pointer",
                        boxShadow: "0 1px 3px rgba(15, 23, 42, 0.04)",
                        width: "100%",
                        minWidth: 0,
                        overflow: "hidden",
                        boxSizing: "border-box",
                      }}
                    >
                      {/* Top Row: Customer Number + Name + Date | Status */}
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          gap: "8px",
                          minWidth: 0,
                          width: "100%",
                        }}
                      >
                        <div style={{ minWidth: 0, flex: "1 1 0%" }}>
                          <div
                            style={{
                              fontWeight: 800,
                              fontSize: "0.95rem",
                              color: "#0F172A",
                              fontVariantNumeric: "slashed-zero tabular-nums",
                            }}
                          >
                            {primaryPhone}
                          </div>
                          <div
                            style={{
                              fontSize: "0.78rem",
                              fontWeight: 600,
                              color: "#334155",
                              marginTop: "1px",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {customerLabel}
                          </div>
                          <div
                            style={{
                              fontSize: "0.7rem",
                              color: "#64748B",
                              fontVariantNumeric: "slashed-zero tabular-nums",
                              marginTop: "2px",
                            }}
                          >
                            {new Date(o.created_at).toLocaleString()}
                          </div>
                        </div>
                        <span
                          className="status-pill"
                          style={{ ...stStyle, flexShrink: 0, whiteSpace: "nowrap", fontSize: "0.68rem" }}
                        >
                          {o.status}
                        </span>
                      </div>

                      {/* Middle Row: Package | Amount */}
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "10px",
                          paddingTop: "8px",
                          paddingBottom: "8px",
                          borderTop: "1px solid #F1F5F9",
                          borderBottom: "1px solid #F1F5F9",
                          minWidth: 0,
                          width: "100%",
                        }}
                      >
                        <div style={{ minWidth: 0, flex: "1 1 0%" }}>
                          <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "#0F172A" }}>
                            {o.package_name}
                          </div>
                          {needsVerify && (
                            <div style={{ marginTop: "4px" }}>
                              <span
                                className="status-pill"
                                style={{
                                  fontSize: "0.66rem",
                                  background: "#FEF3C7",
                                  color: "#92400E",
                                }}
                              >
                                Needs Verify
                              </span>
                            </div>
                          )}
                        </div>
                        <div
                          style={{
                            fontWeight: 800,
                            fontSize: "1rem",
                            color: "#0F172A",
                            fontVariantNumeric: "slashed-zero tabular-nums",
                            whiteSpace: "nowrap",
                            flexShrink: 0,
                          }}
                        >
                          GHS {(o.amount_pesewas / 100).toFixed(2)}
                        </div>
                      </div>

                      {/* Bottom Row: Filter by Phone | Manage Button */}
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "8px",
                          minWidth: 0,
                          width: "100%",
                        }}
                      >
                        {o.recipient_phone ? (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm whitespace-nowrap"
                            style={{
                              padding: "4px 10px",
                              fontSize: "0.76rem",
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setOrderSearch(o.recipient_phone!);
                            }}
                          >
                            Filter Number
                          </button>
                        ) : (
                          <span />
                        )}

                        <button
                          type="button"
                          className="btn btn-dark btn-sm whitespace-nowrap"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedOrder(o);
                          }}
                        >
                          Manage →
                        </button>
                      </div>
                    </div>
                  );
                })}
                {filteredOrders.length === 0 && (
                  <div
                    style={{
                      background: "#FFFFFF",
                      border: "1px solid #E2E8F0",
                      borderRadius: "14px",
                      padding: "24px",
                      textAlign: "center",
                      color: "var(--muted)",
                    }}
                  >
                    No orders match the current filter.
                  </div>
                )}
              </div>

              {/* Desktop Orders Table */}
              <div className="table-wrap ops-desktop-only">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Package</th>
                      <th>Recipient</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOrders.map((o) => {
                      const needsVerify =
                        o.status === "AWAITING_DISPATCH" ||
                        o.status === "FAILED_DELIVERY";
                      return (
                        <tr
                          key={o.id}
                          style={{ cursor: "pointer" }}
                          onClick={() => setSelectedOrder(o)}
                        >
                          <td>
                            <div className="mono" style={{ fontWeight: 700 }}>
                              {o.id}
                            </div>
                            <div className="mono" style={{ fontSize: "0.72rem", color: "var(--muted)" }}>
                              {new Date(o.created_at).toLocaleString()}
                            </div>
                          </td>
                          <td>
                            <div>{o.package_name}</div>
                          </td>
                          <td>
                            {o.recipient_phone ? (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm mono"
                                style={{ padding: "2px 8px" }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOrderSearch(o.recipient_phone!);
                                }}
                              >
                                {o.recipient_phone}
                              </button>
                            ) : (
                              "-"
                            )}
                          </td>
                          <td className="mono">
                            GHS {(o.amount_pesewas / 100).toFixed(2)}
                          </td>
                          <td>
                            <span className="status-pill">{o.status}</span>
                            {needsVerify && (
                              <span
                                className="status-pill"
                                style={{
                                  marginLeft: "4px",
                                  background: "#fef3c7",
                                  color: "#92400e",
                                }}
                              >
                                Needs Verify
                              </span>
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-dark btn-sm whitespace-nowrap"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedOrder(o);
                              }}
                            >
                              Manage
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredOrders.length === 0 && (
                      <tr>
                        <td colSpan={6} style={{ textAlign: "center", padding: "24px", color: "var(--muted)" }}>
                          No orders match the current filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: WALLETS */}
          {tab === "wallets" && (
            <div style={{ display: "grid", gap: "16px", minWidth: 0 }}>
              <div className="stats-row">
                <div className="stat-box">
                  <div className="stat-label">Total Wallet Users</div>
                  <div className="stat-val">{walletsData.stats.totalUsers}</div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Total Balance Held</div>
                  <div className="stat-val">
                    GHS {(walletsData.stats.totalBalancePesewas / 100).toFixed(2)}
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Total Deposited</div>
                  <div className="stat-val">
                    GHS {(walletsData.stats.totalDepositedPesewas / 100).toFixed(2)}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <input
                  className="input"
                  style={{ maxWidth: "280px" }}
                  placeholder="Search phone, name, or email..."
                  value={walletSearch}
                  onChange={(e) => {
                    setWalletSearch(e.target.value);
                    loadWallets(e.target.value);
                  }}
                />
                <button
                  type="button"
                  className="btn btn-outline btn-sm whitespace-nowrap"
                  onClick={() => {
                    const headers = ["OrderID", "Package", "Recipient", "AmountGHS", "Status", "Provider", "CreatedAt"];
                    const rows = filteredOrders.map((o) =>
                      [
                        o.id,
                        `"${o.package_name.replace(/"/g, '""')}"`,
                        o.recipient_phone || "",
                        (o.amount_pesewas / 100).toFixed(2),
                        o.status,
                        o.supplier_provider,
                        o.created_at,
                      ].join(",")
                    );
                    const blob = new Blob([[headers.join(","), ...rows].join("\n")], { type: "text/csv" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `swifthub-orders-${new Date().toISOString().slice(0, 10)}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  Export CSV
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm whitespace-nowrap"
                  onClick={async () => {
                    const res = await fetch("/api/admin/wallets/reconcile", {
                      method: "POST",
                    });
                    if (res.ok) {
                      const j = (await res.json()) as {
                        checkedCount: number;
                        mismatchCount: number;
                      };
                      setBannerMsg(
                        `Reconciled ${j.checkedCount} wallets: ${j.mismatchCount} mismatch(es).`
                      );
                    }
                  }}
                >
                  Reconcile All Ledgers
                </button>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Phone</th>
                      <th>Balance</th>
                      <th>Deposited</th>
                      <th>Spent</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {walletsData.wallets.map((w) => (
                      <tr key={w.phone_number}>
                        <td>
                          <strong>{w.full_name}</strong>
                          <div className="mono" style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                            {w.email || "-"}
                          </div>
                        </td>
                        <td className="mono">{w.phone_number}</td>
                        <td className="mono">
                          <strong>GHS {(w.balance_pesewas / 100).toFixed(2)}</strong>
                        </td>
                        <td className="mono">
                          GHS {(w.total_deposited_pesewas / 100).toFixed(2)}
                        </td>
                        <td className="mono">
                          GHS {(w.total_spent_pesewas / 100).toFixed(2)}
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm whitespace-nowrap"
                              onClick={async () => {
                                const res = await fetch(
                                  `/api/admin/wallets/${encodeURIComponent(w.phone_number)}`
                                );
                                if (res.ok) setWalletLedger(await res.json());
                              }}
                            >
                              Ledger
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm whitespace-nowrap"
                              onClick={() =>
                                setWalletAdjust({
                                  phone: w.phone_number,
                                  direction: "credit",
                                  amountGhs: "10",
                                  reason: "",
                                })
                              }
                            >
                              Credit / Debit
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: AGENTS */}
          {tab === "agents" && (
            <div style={{ display: "grid", gap: "16px", minWidth: 0 }}>
              <div style={{ display: "grid", gap: "10px", minWidth: 0 }}>
                <div className="stats-row" style={{ marginBottom: 0 }}>
                  <div className="stat-box">
                    <div className="stat-label">Total Agents</div>
                    <div className="stat-val">{agents.length}</div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">Allocated Stock Wallets</div>
                    <div className="stat-val">
                      GHS{" "}
                      {(
                        agents.reduce((s, a) => s + a.wallet_balance_pesewas, 0) / 100
                      ).toFixed(2)}
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm whitespace-nowrap"
                    onClick={exportAgentsCsv}
                  >
                    Export Agents CSV
                  </button>
                </div>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Agent</th>
                      <th>Stock Wallet (Self / Admin)</th>
                      <th>Unpaid Profit</th>
                      <th>Today / Total</th>
                      <th>Storefront</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {agents.map((ag) => (
                      <tr key={ag.id}>
                        <td>
                          <strong>{ag.full_name}</strong>
                          <div className="mono" style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                            @{ag.username || "-"} · {ag.email}
                          </div>
                        </td>
                        <td className="mono">
                          <strong>GHS {(ag.wallet_balance_pesewas / 100).toFixed(2)}</strong>
                          <div style={{ fontSize: "0.74rem", color: "var(--muted)" }}>
                            Self: {(ag.self_funded_pesewas / 100).toFixed(2)} · Admin:{" "}
                            {(ag.admin_funded_pesewas / 100).toFixed(2)}
                          </div>
                        </td>
                        <td className="mono">
                          GHS {(ag.unpaid_profit_pesewas / 100).toFixed(2)}
                        </td>
                        <td className="mono">
                          {ag.ordersToday} today / {ag.totalOrders} ({ag.deliveredCount} ok)
                        </td>
                        <td>
                          <span className="status-pill">
                            {ag.storefront_unlocked ? `/shop/${ag.store_slug}` : "LOCKED"}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm whitespace-nowrap"
                              onClick={async () => {
                                const res = await fetch(
                                  `/api/admin/agents/${encodeURIComponent(ag.id)}/activity`
                                );
                                if (res.ok) setActivityModal(await res.json());
                              }}
                            >
                              Activity
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm whitespace-nowrap"
                              onClick={() => {
                                const amt = window.prompt("Fund Stock Wallet (GHS):", "50");
                                if (amt && Number(amt) > 0) {
                                  handleAgentManage(ag.id, {
                                    action: "fund_wallet",
                                    amountGhs: Number(amt),
                                  });
                                }
                              }}
                            >
                              Fund
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm whitespace-nowrap"
                              onClick={() => {
                                const amt = window.prompt("Debit Stock Wallet (GHS):", "10");
                                if (amt && Number(amt) > 0) {
                                  handleAgentManage(ag.id, {
                                    action: "debit_wallet",
                                    amountGhs: Number(amt),
                                  });
                                }
                              }}
                            >
                              Debit
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm whitespace-nowrap"
                              onClick={() => {
                                const draft: Record<string, string> = {};
                                for (const pkg of DATA_PACKAGES) {
                                  draft[pkg.bundleCode] = String(pkg.agentPriceGhs);
                                }
                                setDealerDraft(draft);
                                setDealerAgent(ag);
                              }}
                            >
                              Dealer Prices
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm whitespace-nowrap"
                              onClick={() =>
                                handleAgentManage(ag.id, { action: "settle_profit" })
                              }
                            >
                              Settle Profit
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm whitespace-nowrap"
                              onClick={() =>
                                handleAgentManage(ag.id, { action: "toggle_storefront" })
                              }
                            >
                              {ag.storefront_unlocked ? "Lock Shop" : "Gift Shop"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm whitespace-nowrap"
                              onClick={() =>
                                handleAgentManage(ag.id, { action: "toggle_suspend" })
                              }
                            >
                              {ag.is_suspended ? "Activate" : "Suspend"}
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm whitespace-nowrap"
                              onClick={() => {
                                if (window.confirm(`Delete agent ${ag.full_name}?`)) {
                                  handleAgentManage(ag.id, { action: "delete_agent" });
                                }
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: PAYOUTS */}
          {tab === "payouts" && (
            <div style={{ display: "grid", gap: "16px" }}>
              <div className="stats-row">
                <div className="stat-box">
                  <div className="stat-label">Total Unpaid Agent Profit</div>
                  <div className="stat-val">
                    GHS {(payoutsData.totalUnpaidProfitPesewas / 100).toFixed(2)}
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-label">Pending Withdrawals</div>
                  <div className="stat-val">
                    {payoutsData.payouts.filter((p) => p.status === "PENDING").length}
                  </div>
                </div>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Payout Ref</th>
                      <th>Agent</th>
                      <th>MoMo</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payoutsData.payouts.map((p) => (
                      <tr key={p.id}>
                        <td className="mono">{p.id}</td>
                        <td>
                          {p.agent_name}
                          <div className="mono" style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                            {p.agent_email}
                          </div>
                        </td>
                        <td className="mono">
                          {p.momo_number} ({p.momo_network})
                        </td>
                        <td className="mono">GHS {(p.amount_pesewas / 100).toFixed(2)}</td>
                        <td><span className="status-pill">{p.status}</span></td>
                        <td>
                          {p.status === "PENDING" ? (
                            <div style={{ display: "flex", gap: "6px" }}>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm whitespace-nowrap"
                                onClick={async () => {
                                  await fetch(`/api/admin/payouts/${encodeURIComponent(p.id)}`, {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ decision: "APPROVED" }),
                                  });
                                  await loadPayouts();
                                }}
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm whitespace-nowrap"
                                onClick={async () => {
                                  await fetch(`/api/admin/payouts/${encodeURIComponent(p.id)}`, {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ decision: "REJECTED" }),
                                  });
                                  await loadPayouts();
                                }}
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
                              {p.admin_note || "Processed"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TABS 6–10 */}
          {tab === "dispatch" && (
            <div style={{ display: "grid", gap: "18px", maxWidth: "620px", minWidth: 0 }}>
              <div
                style={{
                  background: "linear-gradient(135deg, #0F172A 0%, #172554 100%)",
                  color: "#FFFFFF",
                  borderRadius: "16px",
                  padding: "18px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "12px",
                  boxShadow: "0 10px 26px -10px rgba(15, 23, 42, 0.3)",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ margin: 0, fontSize: "1.08rem", fontWeight: 800 }}>
                    Admin Single Dispatch
                  </h2>
                  <p style={{ margin: "4px 0 0", fontSize: "0.8rem", color: "#CBD5E1" }}>
                    Send a single data package directly through the protected fulfillment pipeline.
                  </p>
                </div>
                <span
                  style={{
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    padding: "4px 10px",
                    borderRadius: "9999px",
                    background: "rgba(255, 204, 0, 0.2)",
                    color: "#FDE047",
                  }}
                >
                  Single Order Only
                </span>
              </div>

              {overview.networkLocks.some((l) => l.network === dispNet && l.is_locked) && (
                <div className="alert-error">
                  {dispNet} is currently locked for maintenance. Unlock it in Security or Settings before dispatching.
                </div>
              )}

              <form
                onSubmit={handleManualDispatch}
                style={{
                  background: "#FFFFFF",
                  border: "1px solid #E2E8F0",
                  borderRadius: "16px",
                  padding: "20px",
                  display: "grid",
                  gap: "14px",
                  boxShadow: "0 1px 3px rgba(15, 23, 42, 0.04)",
                }}
              >
                <div>
                  <span className="field-label">Select Network</span>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    {(["MTN", "TELECEL", "AIRTELTIGO"] as NetworkCode[]).map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`btn btn-sm whitespace-nowrap ${
                          dispNet === n ? "btn-primary" : "btn-outline"
                        }`}
                        onClick={() => {
                          setDispNet(n);
                          const first = DATA_PACKAGES.find((p) => p.network === n);
                          if (first) setDispBundle(first.bundleCode);
                        }}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="tab-disp-bundle" className="field-label">
                    Data Package
                  </label>
                  <select
                    id="tab-disp-bundle"
                    className="input"
                    value={dispBundle}
                    onChange={(e) => setDispBundle(e.target.value)}
                  >
                    {DATA_PACKAGES.filter((p) => p.network === dispNet).map((p) => (
                      <option key={p.bundleCode} value={p.bundleCode}>
                        {p.name} — GHS {p.priceGhs.toFixed(2)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="tab-disp-phone" className="field-label">
                    Recipient Phone Number
                  </label>
                  <input
                    id="tab-disp-phone"
                    className="input"
                    style={{ fontVariantNumeric: "tabular-nums slashed-zero" }}
                    placeholder="0241234567"
                    maxLength={10}
                    value={dispPhone}
                    onChange={(e) => setDispPhone(e.target.value.replace(/\D/g, ""))}
                    required
                  />
                </div>

                <div>
                  <label htmlFor="tab-disp-name" className="field-label">
                    Customer Name (Optional)
                  </label>
                  <input
                    id="tab-disp-name"
                    className="input"
                    placeholder="Customer Name (optional)"
                    value={dispName}
                    onChange={(e) => setDispName(e.target.value)}
                  />
                </div>

                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", paddingTop: "4px" }}>
                  <button
                    type="submit"
                    className="btn btn-dark whitespace-nowrap"
                    style={{ flex: 1, minWidth: "180px" }}
                    disabled={dispBusy}
                  >
                    {dispBusy ? "Dispatching..." : "Dispatch Now"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline whitespace-nowrap"
                    onClick={() => switchTab("orders")}
                  >
                    View Orders
                  </button>
                </div>
              </form>
            </div>
          )}

          {tab === "pricing" && <PricingTab />}
          {tab === "settings" && <SettingsTab />}
          {tab === "webhooks" && <LogsTab mode="webhooks" />}
          {tab === "audit" && <LogsTab mode="audit" />}
          {tab === "security" && (
            <SecurityCenterTab
              networkLocks={overview?.networkLocks || []}
              onRefresh={() => loadOverview(timeframe)}
            />
          )}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav aria-label="Mobile Admin Tabs" className="admin-mobile-nav">
        {(
          [
            {
              id: "overview",
              label: "Overview",
              icon: (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect width="7" height="9" x="3" y="3" rx="1" />
                  <rect width="7" height="5" x="14" y="3" rx="1" />
                  <rect width="7" height="9" x="14" y="12" rx="1" />
                  <rect width="7" height="5" x="3" y="16" rx="1" />
                </svg>
              ),
            },
            {
              id: "orders",
              label: "Orders",
              icon: (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                  <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
                </svg>
              ),
            },
            {
              id: "wallets",
              label: "Wallets",
              icon: (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
                  <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
                </svg>
              ),
            },
            {
              id: "agents",
              label: "Agents",
              icon: (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              ),
            },
            {
              id: "payouts",
              label: "Payouts",
              icon: (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="12" x2="12" y1="2" y2="22" />
                  <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                </svg>
              ),
            },
          ] as const
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            className={`ops-mobile-tab ${tab === m.id ? "active" : ""}`}
            onClick={() => switchTab(m.id)}
          >
            {m.icon}
            <span>{m.label}</span>
          </button>
        ))}
      </nav>

      {/* Slide-out Navigation Drawer */}
      {moreDrawerOpen && (
        <div className="drawer-root drawer-root-left" role="dialog" aria-modal="true">
          <div className="drawer-backdrop" onClick={() => setMoreDrawerOpen(false)} />
          <div
            className="drawer-panel drawer-panel-left"
            style={{
              maxWidth: "320px",
              padding: 0,
              display: "flex",
              flexDirection: "column",
              background: "#ffffff",
            }}
          >
            {/* Navy Header */}
            <div
              style={{
                background: "linear-gradient(135deg, #0f172a 0%, #172554 100%)",
                color: "#ffffff",
                padding: "18px 18px 16px",
                borderBottom: "2px solid #FFCC00",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <Image
                  src="/logo.jpg"
                  alt="SWIFTHUB DATA"
                  width={36}
                  height={26}
                  className="brand-logo"
                  style={{ borderRadius: "6px", background: "#fff" }}
                />
                <div>
                  <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>
                    Swift Hub · Ops
                  </div>
                  <div style={{ fontSize: "0.72rem", color: "#cbd5e1" }}>
                    {adminProfile.displayName}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="cw-close-btn"
                onClick={() => setMoreDrawerOpen(false)}
                aria-label="Close menu"
              >
                ×
              </button>
            </div>

            {/* Grouped Nav Items */}
            <div style={{ flex: 1, overflowY: "auto", padding: "14px 12px", display: "grid", gap: "16px", alignContent: "start" }}>
              {/* Admin Profile inside Hamburger Drawer */}
              <div
                style={{
                  padding: "12px",
                  borderRadius: "12px",
                  border: "1px solid #E2E8F0",
                  background: "#F8FAFC",
                  display: "grid",
                  gap: "8px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span
                    style={{
                      width: "28px",
                      height: "28px",
                      borderRadius: "9999px",
                      background: "linear-gradient(135deg, #FFCC00 0%, #EAB308 100%)",
                      color: "#0F172A",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "0.78rem",
                      fontWeight: 800,
                      flexShrink: 0,
                    }}
                  >
                    {adminProfile.avatarInitial}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "#0F172A" }}>
                      Admin Profile
                    </div>
                    <div style={{ fontSize: "0.7rem", color: "#64748B" }}>
                      Super Admin · Operations
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: "6px" }}>
                  <input
                    className="input"
                    style={{ padding: "6px 8px", fontSize: "0.82rem" }}
                    placeholder="Display name"
                    value={profileNameDraft}
                    onChange={(e) => setProfileNameDraft(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-dark btn-sm whitespace-nowrap"
                    onClick={async () => {
                      const nextName = profileNameDraft.trim() || adminProfile.displayName;
                      await fetch("/api/admin/auth/profile", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ displayName: nextName }),
                      });
                      setAdminProfile({
                        displayName: nextName,
                        avatarInitial: nextName.charAt(0).toUpperCase(),
                      });
                      setProfileNameDraft(nextName);
                    }}
                  >
                    Save
                  </button>
                </div>
              </div>

              <div>
                <div className="ops-kpi-label" style={{ padding: "0 10px 6px" }}>
                  Core Operations
                </div>
                <div style={{ display: "grid", gap: "3px" }}>
                  {(
                    [
                      {
                        id: "overview",
                        label: "Overview",
                        badge: null,
                        icon: (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="7" height="9" x="3" y="3" rx="1" /><rect width="7" height="5" x="14" y="3" rx="1" /><rect width="7" height="9" x="14" y="12" rx="1" /><rect width="7" height="5" x="3" y="16" rx="1" /></svg>
                        ),
                      },
                      {
                        id: "orders",
                        label: "Orders",
                        badge: overview.badges.totalOrders ?? orders.length,
                        icon: (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><rect width="8" height="4" x="8" y="2" rx="1" ry="1" /></svg>
                        ),
                      },
                      {
                        id: "wallets",
                        label: "Customer Wallets",
                        badge: overview.badges.walletsCount ?? 0,
                        icon: (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" /><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" /></svg>
                        ),
                      },
                      {
                        id: "agents",
                        label: "Agents",
                        badge: overview.badges.agentsCount ?? 0,
                        icon: (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /></svg>
                        ),
                      },
                      {
                        id: "payouts",
                        label: "Payouts",
                        badge: overview.badges.pendingPayouts ?? 0,
                        icon: (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" x2="12" y1="2" y2="22" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
                        ),
                      },
                    ] as const
                  ).map((item) => {
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => switchTab(item.id)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "10px",
                          padding: "9px 12px",
                          borderRadius: "10px",
                          border: "none",
                          background: active ? "#0f172a" : "transparent",
                          color: active ? "#ffffff" : "#334155",
                          fontWeight: active ? 600 : 500,
                          fontSize: "0.86rem",
                          cursor: "pointer",
                          width: "100%",
                          textAlign: "left",
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "10px" }}>
                          <span style={{ color: active ? "#FFCC00" : "#64748b", display: "grid", placeItems: "center" }}>
                            {item.icon}
                          </span>
                          {item.label}
                        </span>
                        {item.badge !== null && (
                          <span
                            style={{
                              fontSize: "0.72rem",
                              fontWeight: 700,
                              padding: "2px 8px",
                              borderRadius: "999px",
                              background: active ? "rgba(245, 158, 11, 0.22)" : "#f1f5f9",
                              color: active ? "#fcd34d" : "#475569",
                              fontVariantNumeric: "tabular-nums",
                            }}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="ops-kpi-label" style={{ padding: "0 10px 6px" }}>
                  System &amp; Security
                </div>
                <div style={{ display: "grid", gap: "3px" }}>
                  {(
                    [
                      {
                        id: "dispatch",
                        label: "Single Dispatch",
                        icon: (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg>
                        ),
                      },
                      {
                        id: "pricing",
                        label: "Pricing",
                        icon: (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z" /><path d="M7 7h.01" /></svg>
                        ),
                      },
                      {
                        id: "settings",
                        label: "Settings",
                        icon: (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></svg>
                        ),
                      },
                      {
                        id: "webhooks",
                        label: "Webhooks",
                        icon: (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2" /><path d="m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06" /><path d="m12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8" /></svg>
                        ),
                      },
                      {
                        id: "audit",
                        label: "Audit Logs",
                        icon: (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" x2="8" y1="13" y2="13" /><line x1="16" x2="8" y1="17" y2="17" /></svg>
                        ),
                      },
                      {
                        id: "security",
                        label: "Security",
                        icon: (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" /></svg>
                        ),
                      },
                    ] as const
                  ).map((item) => {
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => switchTab(item.id)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "10px",
                          padding: "9px 12px",
                          borderRadius: "10px",
                          border: "none",
                          background: active ? "#0f172a" : "transparent",
                          color: active ? "#ffffff" : "#334155",
                          fontWeight: active ? 600 : 500,
                          fontSize: "0.86rem",
                          cursor: "pointer",
                          width: "100%",
                          textAlign: "left",
                        }}
                      >
                        <span style={{ color: active ? "#FFCC00" : "#64748b", display: "grid", placeItems: "center" }}>
                          {item.icon}
                        </span>
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div
              style={{
                padding: "12px 14px",
                borderTop: "1px solid #e2e8f0",
                background: "#f8fafc",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <Link href="/" className="btn btn-outline btn-sm whitespace-nowrap">
                ← Storefront
              </Link>
              <button
                type="button"
                className="btn btn-dark btn-sm whitespace-nowrap"
                onClick={handleLogout}
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Announcement Broadcast Modal (#adminAnnouncementModal) */}
      {announceModalOpen && (
        <div className="drawer-root" role="dialog" aria-modal="true" aria-label="Broadcast Announcement">
          <div className="drawer-backdrop" onClick={() => setAnnounceModalOpen(false)} />
          <div
            className="drawer-panel"
            style={{
              maxWidth: "480px",
              maxHeight: "92svh",
              padding: 0,
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
              background: "#FFFFFF",
              borderRadius: "16px",
            }}
          >
            {/* Deep Navy Header */}
            <div
              style={{
                background: "linear-gradient(135deg, #0F172A 0%, #172554 100%)",
                color: "#FFFFFF",
                padding: "16px 18px",
                borderBottom: "2px solid #FFCC00",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: "34px",
                    height: "34px",
                    borderRadius: "10px",
                    background: "#FFCC00",
                    color: "#0F172A",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m3 11 18-5v12L3 14v-3z" />
                    <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
                  </svg>
                </span>
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 700, color: "#FFFFFF" }}>
                    Broadcast Announcement
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: "0.75rem", color: "#CBD5E1" }}>
                    Push live notices to Storefront &amp; Agent Console
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="whitespace-nowrap"
                onClick={() => setAnnounceModalOpen(false)}
                style={{
                  height: "30px",
                  padding: "0 10px",
                  borderRadius: "8px",
                  border: "1px solid rgba(255,255,255,0.22)",
                  background: "rgba(255,255,255,0.08)",
                  color: "#FFFFFF",
                  fontSize: "0.76rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Close
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await fetch("/api/admin/settings", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    announcement: {
                      target: annTarget,
                      message: annMsg,
                      active: annActive,
                    },
                  }),
                });
                if (res.ok) {
                  setAnnounceModalOpen(false);
                  setBannerMsg("Announcement updated!");
                }
              }}
              style={{ padding: "18px", display: "grid", gap: "14px", overflowY: "auto" }}
            >
              {/* Target Audience */}
              <div style={{ display: "grid", gap: "6px" }}>
                <span className="field-label" style={{ margin: 0 }}>
                  Target Audience
                </span>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(3, 1fr)",
                    gap: "4px",
                    padding: "4px",
                    borderRadius: "10px",
                    background: "#F1F5F9",
                    border: "1px solid #E2E8F0",
                  }}
                >
                  {(
                    [
                      { id: "ALL", label: "All Channels" },
                      { id: "STOREFRONT", label: "Storefront" },
                      { id: "AGENT", label: "Agents" },
                    ] as const
                  ).map((t) => {
                    const active = annTarget === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        className="whitespace-nowrap"
                        onClick={() => setAnnTarget(t.id)}
                        style={{
                          height: "32px",
                          borderRadius: "7px",
                          border: "none",
                          fontSize: "0.76rem",
                          fontWeight: 600,
                          cursor: "pointer",
                          background: active ? "#0F172A" : "transparent",
                          color: active ? "#FFFFFF" : "#475569",
                          boxShadow: active ? "0 1px 3px rgba(15, 23, 42, 0.14)" : "none",
                        }}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Message Editor */}
              <div style={{ display: "grid", gap: "6px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <label htmlFor="ann-modal-msg" className="field-label" style={{ margin: 0 }}>
                    Notice Message
                  </label>
                  <span
                    style={{
                      fontSize: "0.72rem",
                      color: annMsg.length > 240 ? "#B45309" : "#64748B",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {annMsg.length}/280
                  </span>
                </div>
                <textarea
                  id="ann-modal-msg"
                  className="input"
                  rows={3}
                  maxLength={280}
                  style={{ fontFamily: "inherit", resize: "vertical", minHeight: "84px" }}
                  placeholder="e.g. MTN & Telecel bundles are delivering in under 2 mins!"
                  value={annMsg}
                  onChange={(e) => setAnnMsg(e.target.value)}
                />
                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                  {[
                    "Fast delivery active on MTN, Telecel & AT!",
                    "Scheduled carrier maintenance — orders resume shortly.",
                    "Agents: Stock up now for weekend peak demand.",
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ fontSize: "0.71rem", padding: "3px 8px" }}
                      onClick={() => setAnnMsg(preset)}
                    >
                      {preset.slice(0, 26)}...
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Preview */}
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: "10px",
                  border: "1px solid #FDE047",
                  background: "#FEF9C3",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                }}
              >
                <div style={{ fontSize: "0.78rem", color: "#713F12", minWidth: 0 }}>
                  <strong style={{ color: "#0F172A" }}>Preview ({annTarget}): </strong>
                  {annMsg.trim() || "Your live announcement will appear here."}
                </div>
                <span
                  style={{
                    fontSize: "0.68rem",
                    fontWeight: 700,
                    padding: "2px 7px",
                    borderRadius: "9999px",
                    background: annActive ? "#ECFDF5" : "#F1F5F9",
                    color: annActive ? "#047857" : "#64748B",
                    flexShrink: 0,
                  }}
                >
                  {annActive ? "LIVE" : "DRAFT"}
                </span>
              </div>

              {/* Active Switch */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  padding: "10px 12px",
                  borderRadius: "10px",
                  border: "1px solid #E2E8F0",
                  background: "#F8FAFC",
                }}
              >
                <div>
                  <div style={{ fontSize: "0.84rem", fontWeight: 600, color: "#0F172A" }}>
                    Show Banner Live
                  </div>
                  <div style={{ fontSize: "0.73rem", color: "#64748B" }}>
                    Toggle off to hide without deleting your draft
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={annActive}
                  aria-label="Show Banner Live"
                  onClick={() => setAnnActive((v) => !v)}
                  style={{
                    position: "relative",
                    width: "44px",
                    height: "24px",
                    borderRadius: "9999px",
                    border: "none",
                    padding: "2px",
                    cursor: "pointer",
                    flexShrink: 0,
                    background: annActive ? "#0F172A" : "#CBD5E1",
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
                      transform: annActive ? "translateX(20px)" : "translateX(0)",
                      transition: "transform 150ms ease",
                    }}
                  />
                </button>
              </div>

              {/* Actions */}
              <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", paddingTop: "4px" }}>
                <button
                  type="button"
                  className="btn btn-outline whitespace-nowrap"
                  onClick={async () => {
                    setAnnActive(false);
                    setAnnMsg("");
                    await fetch("/api/admin/settings", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        announcement: { target: annTarget, message: "", active: false },
                      }),
                    });
                    setAnnounceModalOpen(false);
                    setBannerMsg("Announcement cleared.");
                  }}
                >
                  Clear Banner
                </button>
                <button
                  type="submit"
                  className="btn ops-btn-amber whitespace-nowrap"
                  style={{ flex: 1 }}
                >
                  Save &amp; Broadcast
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Order Modal */}
      <ManageOrderModal
        order={selectedOrder}
        busy={busyOrder}
        onClose={() => setSelectedOrder(null)}
        onAction={handleOrderAction}
        onDelete={handleDeleteOrder}
        onFilterCustomer={(phone) => {
          setOrderSearch(phone);
          switchTab("orders");
        }}
      />

      {/* Paystack Payments History Modal */}
      {paystackModalOpen && overview && (
        <div className="drawer-root" role="dialog" aria-modal="true">
          <div className="drawer-backdrop" onClick={() => setPaystackModalOpen(false)} />
          <div className="drawer-panel" style={{ maxWidth: "680px", maxHeight: "92svh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
              <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>
                Paystack Payments History
              </h2>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setPaystackModalOpen(false)}
              >
                Close
              </button>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Ref</th>
                    <th>Email</th>
                    <th>Package</th>
                    <th>Amount</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.paystackPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="mono" style={{ fontSize: "0.75rem" }}>{p.reference}</td>
                      <td style={{ fontSize: "0.78rem" }}>{p.customer_email}</td>
                      <td>{p.package_name}</td>
                      <td className="mono">GHS {(p.amount_pesewas / 100).toFixed(2)}</td>
                      <td><span className="status-pill">{p.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Wallet Ledger Modal */}
      {walletLedger && (
        <div className="drawer-root" role="dialog" aria-modal="true">
          <div className="drawer-backdrop" onClick={() => setWalletLedger(null)} />
          <div className="drawer-panel" style={{ maxWidth: "680px", maxHeight: "92svh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
              <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>
                Ledger · {walletLedger.wallet.full_name}
              </h2>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setWalletLedger(null)}
              >
                Close
              </button>
            </div>
            <div className="alert-warn" style={{ marginBottom: "10px" }}>
              Drift Check: Recorded GHS{" "}
              {(walletLedger.reconciliation.recordedBalancePesewas / 100).toFixed(2)} ·
              Ledger Sum GHS{" "}
              {(walletLedger.reconciliation.ledgerSumPesewas / 100).toFixed(2)} · Drift:{" "}
              <strong className="mono">
                GHS {(walletLedger.reconciliation.driftPesewas / 100).toFixed(2)}
              </strong>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Ref</th>
                    <th>Type</th>
                    <th>Amount</th>
                    <th>After</th>
                    <th>Description</th>
                  </tr>
                </thead>
                <tbody>
                  {walletLedger.transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="mono" style={{ fontSize: "0.75rem" }}>{tx.reference}</td>
                      <td>{tx.type}</td>
                      <td className="mono">
                        {tx.amount_pesewas >= 0 ? "+" : "-"}GHS{" "}
                        {(Math.abs(tx.amount_pesewas) / 100).toFixed(2)}
                      </td>
                      <td className="mono">
                        GHS {(tx.balance_after_pesewas / 100).toFixed(2)}
                      </td>
                      <td style={{ fontSize: "0.8rem" }}>{tx.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Wallet Credit/Debit Modal */}
      {walletAdjust && (
        <div className="drawer-root" role="dialog" aria-modal="true">
          <div className="drawer-backdrop" onClick={() => setWalletAdjust(null)} />
          <div className="drawer-panel" style={{ maxWidth: "420px" }}>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await fetch(
                  `/api/admin/wallets/${encodeURIComponent(walletAdjust.phone)}/adjust`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      direction: walletAdjust.direction,
                      amountGhs: Number(walletAdjust.amountGhs),
                      reason: walletAdjust.reason,
                    }),
                  }
                );
                if (res.ok) {
                  setWalletAdjust(null);
                  setBannerMsg("Wallet adjusted.");
                  await loadWallets(walletSearch);
                } else {
                  const j = (await res.json()) as { error?: string };
                  setBannerMsg(j.error || "Adjustment failed.");
                }
              }}
              style={{ display: "grid", gap: "12px" }}
            >
              <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>
                Adjust Wallet · {walletAdjust.phone}
              </h2>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    walletAdjust.direction === "credit" ? "btn-primary" : "btn-outline"
                  }`}
                  onClick={() =>
                    setWalletAdjust((p) => (p ? { ...p, direction: "credit" } : p))
                  }
                >
                  Credit (+)
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    walletAdjust.direction === "debit" ? "btn-dark" : "btn-outline"
                  }`}
                  onClick={() =>
                    setWalletAdjust((p) => (p ? { ...p, direction: "debit" } : p))
                  }
                >
                  Debit (-)
                </button>
              </div>
              <input
                type="number"
                step="0.01"
                min="0.01"
                className="input mono"
                value={walletAdjust.amountGhs}
                onChange={(e) =>
                  setWalletAdjust((p) => (p ? { ...p, amountGhs: e.target.value } : p))
                }
                required
              />
              <input
                className="input"
                placeholder="Reason note (required)"
                value={walletAdjust.reason}
                onChange={(e) =>
                  setWalletAdjust((p) => (p ? { ...p, reason: e.target.value } : p))
                }
                required
              />
              <button type="submit" className="btn btn-dark whitespace-nowrap">
                Apply Adjustment
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Agent Activity Modal */}
      {activityModal && (
        <div className="drawer-root" role="dialog" aria-modal="true">
          <div className="drawer-backdrop" onClick={() => setActivityModal(null)} />
          <div className="drawer-panel" style={{ maxWidth: "660px", maxHeight: "92svh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
              <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>
                Activity · {activityModal.agent.full_name}
              </h2>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setActivityModal(null)}
              >
                Close
              </button>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Package</th>
                    <th>Amount</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {activityModal.orders.slice(0, 15).map((o) => (
                    <tr key={o.id}>
                      <td className="mono">{o.id}</td>
                      <td>{o.package_name}</td>
                      <td className="mono">GHS {(o.amount_pesewas / 100).toFixed(2)}</td>
                      <td><span className="status-pill">{o.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Custom Dealer Prices Modal */}
      {dealerAgent && (
        <div className="drawer-root" role="dialog" aria-modal="true">
          <div className="drawer-backdrop" onClick={() => setDealerAgent(null)} />
          <div className="drawer-panel" style={{ maxWidth: "560px", maxHeight: "92svh", overflowY: "auto" }}>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const numeric: Record<string, number> = {};
                for (const [k, v] of Object.entries(dealerDraft)) {
                  const n = Number(v);
                  if (Number.isFinite(n) && n > 0) numeric[k] = n;
                }
                await handleAgentManage(dealerAgent.id, {
                  action: "set_dealer_prices",
                  dealerPrices: numeric,
                });
                setDealerAgent(null);
              }}
              style={{ display: "grid", gap: "10px" }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h2 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>
                  Dealer Base Prices · {dealerAgent.full_name}
                </h2>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setDealerAgent(null)}
                >
                  Close
                </button>
              </div>
              {DATA_PACKAGES.map((pkg) => (
                <div
                  key={pkg.bundleCode}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "10px",
                  }}
                >
                  <span style={{ fontSize: "0.84rem" }}>
                    {pkg.network} · {pkg.name}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    className="input mono"
                    style={{ maxWidth: "100px", padding: "6px 8px" }}
                    value={dealerDraft[pkg.bundleCode] ?? ""}
                    onChange={(e) =>
                      setDealerDraft((prev) => ({
                        ...prev,
                        [pkg.bundleCode]: e.target.value,
                      }))
                    }
                  />
                </div>
              ))}
              <button type="submit" className="btn btn-dark whitespace-nowrap">
                Save Dealer Prices
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}


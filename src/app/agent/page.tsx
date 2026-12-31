"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import {
  DATA_PACKAGES,
  type NetworkCode,
} from "@/lib/catalog";
import type {
  NetworkLockRow,
  PayoutRequestRow,
  ReferralCommissionRow,
  WalletTransactionRow,
} from "@/lib/db";

interface AgentUser {
  id: string;
  email: string;
  username: string | null;
  store_slug: string | null;
  store_name: string | null;
  store_logo_url: string | null;
  store_accent_color: string | null;
  storefront_unlocked: boolean;
  custom_dealer_prices_json: string | null;
  custom_selling_prices_json: string | null;
  full_name: string;
  phone: string;
  role: string;
  wallet_balance_pesewas: number;
  self_funded_pesewas: number;
  admin_funded_pesewas: number;
  unpaid_profit_pesewas: number;
  referral_code: string;
}

interface SanitizedAgentOrder {
  id: string;
  service_type: string;
  network: string | null;
  package_name: string;
  recipient_phone: string | null;
  amount_pesewas: number;
  agent_profit_pesewas: number;
  status: string;
  agent_refunded: boolean;
  failure_reason: string | null;
  created_at: string;
}

interface AgentDashboardData {
  user: AgentUser;
  storefrontUnlockFeeGhs: number;
  agentDepositFeePercent: number;
  networkLocks: NetworkLockRow[];
  orders: SanitizedAgentOrder[];
  transactions: WalletTransactionRow[];
  commissions: ReferralCommissionRow[];
  payouts: PayoutRequestRow[];
}

interface PasskeyItem {
  id: string;
  device_name: string;
  created_at: string;
}

type AgentTab = "dispatch" | "storefront" | "payouts" | "settings";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function AgentPortalPage() {
  const [data, setData] = useState<AgentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<AgentTab>("dispatch");

  // Auth states
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [regStep, setRegStep] = useState<1 | 2>(1);
  const [identifier, setIdentifier] = useState("");
  const [fullName, setFullName] = useState("");
  const [regStoreName, setRegStoreName] = useState("");
  const [regLogoDataUrl, setRegLogoDataUrl] = useState("");
  const [username, setUsername] = useState("");
  const [storeSlug, setStoreSlug] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [regRegion, setRegRegion] = useState("Greater Accra");
  const [regCity, setRegCity] = useState("");
  const [regPayoutNetwork, setRegPayoutNetwork] = useState<"MTN_MOMO" | "TELECEL_CASH" | "AT_MONEY">("MTN_MOMO");
  const [regPayoutNumber, setRegPayoutNumber] = useState("");
  const [regPayoutName, setRegPayoutName] = useState("");
  const [regGhanaCard, setRegGhanaCard] = useState("");
  const [regDailyVolume, setRegDailyVolume] = useState("New Reseller (1–10 orders/day)");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [referralCode, setReferralCode] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Deposit states
  const [topupGhs, setTopupGhs] = useState("50");
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [bannerType, setBannerType] = useState<"warn" | "error">("warn");

  // Single-order dispatch states
  const [dispatchNetwork, setDispatchNetwork] = useState<NetworkCode>("MTN");
  const [dispatchBundleCode, setDispatchBundleCode] = useState<string>(
    DATA_PACKAGES.find((p) => p.network === "MTN")?.bundleCode || ""
  );
  const [recipientPhone, setRecipientPhone] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [dispatching, setDispatching] = useState(false);
  const [dispatchFeedback, setDispatchFeedback] = useState<string | null>(null);

  // Storefront settings states
  const [storeNameInput, setStoreNameInput] = useState("");
  const [storeLogoInput, setStoreLogoInput] = useState("");
  const [storeAccentInput, setStoreAccentInput] = useState("#FFCC00");
  const [storePhoneInput, setStorePhoneInput] = useState("");
  const [sellingPrices, setSellingPrices] = useState<Record<string, string>>({});
  const [savingStorefront, setSavingStorefront] = useState(false);
  const [copiedStoreUrl, setCopiedStoreUrl] = useState(false);

  // Payout withdrawal states
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawMomo, setWithdrawMomo] = useState("");
  const [withdrawNetwork, setWithdrawNetwork] = useState("MTN");
  const [withdrawing, setWithdrawing] = useState(false);

  // Passkey & Push states
  const [passkeys, setPasskeys] = useState<PasskeyItem[]>([]);
  const [deviceName, setDeviceName] = useState("");
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);

  const loadPasskeys = useCallback(async () => {
    try {
      const res = await fetch("/api/agent/passkeys");
      if (res.ok) {
        const json = (await res.json()) as { passkeys?: PasskeyItem[] };
        setPasskeys(json.passkeys || []);
      }
    } catch {
      // ignore
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/agent/dashboard");
      if (!res.ok) {
        setData(null);
        return;
      }
      const json = (await res.json()) as AgentDashboardData;
      setData(json);

      // Hydrate storefront settings form
      setStoreNameInput(json.user.store_name || json.user.full_name);
      setStoreLogoInput(json.user.store_logo_url || "");
      setStoreAccentInput(json.user.store_accent_color || "#FFCC00");
      setStorePhoneInput(json.user.phone || "");

      let dealerMap: Record<string, number> = {};
      if (json.user.custom_dealer_prices_json) {
        try {
          dealerMap = JSON.parse(json.user.custom_dealer_prices_json) as Record<
            string,
            number
          >;
        } catch {
          dealerMap = {};
        }
      }
      let sellingMap: Record<string, number> = {};
      if (json.user.custom_selling_prices_json) {
        try {
          sellingMap = JSON.parse(
            json.user.custom_selling_prices_json
          ) as Record<string, number>;
        } catch {
          sellingMap = {};
        }
      }
      const initialPrices: Record<string, string> = {};
      for (const pkg of DATA_PACKAGES) {
        const base = dealerMap[pkg.bundleCode] ?? pkg.agentPriceGhs;
        const sell = sellingMap[pkg.bundleCode] ?? pkg.priceGhs;
        initialPrices[pkg.bundleCode] = Math.max(base, sell).toFixed(2);
      }
      setSellingPrices(initialPrices);
      setWithdrawMomo(json.user.phone || "");
      await loadPasskeys();
    } finally {
      setLoading(false);
    }
  }, [loadPasskeys]);

  useEffect(() => {
    // Register PWA service worker for static assets
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const params = new URLSearchParams(window.location.search);
    const depositRef = params.get("deposit_ref");
    const unlockRef = params.get("unlock_ref");
    const legacyRef = params.get("topup_ref") || params.get("reference");

    const run = async () => {
      if (depositRef || legacyRef) {
        const ref = depositRef || legacyRef || "";
        window.history.replaceState({}, "", window.location.pathname);
        const res = await fetch(
          `/api/agent/deposit/verify?reference=${encodeURIComponent(ref)}`
        );
        if (res.ok) {
          setBannerType("warn");
          setBannerMsg("Stock Wallet deposit confirmed and credited!");
        } else {
          const err = (await res.json()) as { error?: string };
          setBannerType("error");
          setBannerMsg(err.error || "Could not verify deposit yet.");
        }
      } else if (unlockRef) {
        window.history.replaceState({}, "", window.location.pathname);
        const res = await fetch(
          `/api/agent/storefront/unlock/verify?reference=${encodeURIComponent(unlockRef)}`
        );
        if (res.ok) {
          setBannerType("warn");
          setBannerMsg("Standalone Agent Storefront unlocked! Share your link now.");
          setActiveTab("storefront");
        } else {
          const err = (await res.json()) as { error?: string };
          setBannerType("error");
          setBannerMsg(err.error || "Storefront unlock verification failed.");
        }
      }
      await loadDashboard();
    };
    run();
  }, [loadDashboard]);

  // Dealer base prices map
  const customDealerJson = data?.user.custom_dealer_prices_json;
  const dealerPricesMap = useMemo(() => {
    if (!customDealerJson) return {} as Record<string, number>;
    try {
      return JSON.parse(customDealerJson) as Record<
        string,
        number
      >;
    } catch {
      return {} as Record<string, number>;
    }
  }, [customDealerJson]);

  const networkPackages = useMemo(
    () => DATA_PACKAGES.filter((p) => p.network === dispatchNetwork),
    [dispatchNetwork]
  );

  const activeNetworkLock = useMemo(
    () =>
      data?.networkLocks.find((l) => l.network === dispatchNetwork && l.is_locked) ||
      null,
    [data?.networkLocks, dispatchNetwork]
  );

  async function compressLogoFile(file: File): Promise<string> {
    if (!file.type.startsWith("image/")) {
      throw new Error("Please select a PNG, JPG, or WebP image file.");
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error("Logo file must be under 5MB.");
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read image file."));
      reader.onload = () => {
        const img = new window.Image();
        img.onerror = () => reject(new Error("Invalid image file."));
        img.onload = () => {
          const maxDim = 256;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("Canvas unavailable."));
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const out = canvas.toDataURL("image/webp", 0.86);
          resolve(out.startsWith("data:image/webp") ? out : canvas.toDataURL("image/jpeg", 0.85));
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    if (authMode === "register") {
      if (password !== confirmPassword) {
        setAuthError("Passwords do not match.");
        return;
      }
      if (!acceptedTerms) {
        setAuthError("Please accept the Agent Terms & Refund Policy to continue.");
        return;
      }
    }
    setSubmitting(true);
    try {
      const endpoint =
        authMode === "login" ? "/api/agent/login" : "/api/agent/register";
      const payload =
        authMode === "login"
          ? { identifier, password }
          : {
              full_name: fullName,
              store_name: regStoreName || `${fullName} Data`,
              store_logo_url: regLogoDataUrl || undefined,
              username,
              store_slug: storeSlug || username,
              email,
              phone,
              region: regRegion,
              city: regCity,
              payout_network: regPayoutNetwork,
              payout_number: regPayoutNumber || phone,
              payout_account_name: regPayoutName,
              ghana_card_number: regGhanaCard || undefined,
              daily_volume: regDailyVolume,
              accepted_terms: acceptedTerms,
              password,
              referralCode,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setAuthError(json.error || "Authentication failed.");
        return;
      }
      await loadDashboard();
    } catch {
      setAuthError("Network error.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePasskeySignIn() {
    setAuthError(null);
    setPasskeyBusy(true);
    try {
      const optRes = await fetch("/api/agent/passkeys/login-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier }),
      });
      const optJson = (await optRes.json()) as {
        options?: Parameters<typeof startAuthentication>[0]["optionsJSON"];
        error?: string;
      };
      if (!optRes.ok || !optJson.options) {
        setAuthError(optJson.error || "Could not start passkey sign-in.");
        return;
      }

      const authResponse = await startAuthentication({
        optionsJSON: optJson.options,
      });

      const verifyRes = await fetch("/api/agent/passkeys/login-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response: authResponse }),
      });
      const verifyJson = (await verifyRes.json()) as { error?: string };
      if (!verifyRes.ok) {
        setAuthError(verifyJson.error || "Passkey verification failed.");
        return;
      }
      await loadDashboard();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : "Passkey authentication cancelled."
      );
    } finally {
      setPasskeyBusy(false);
    }
  }

  async function handleRegisterPasskey() {
    setBannerMsg(null);
    setPasskeyBusy(true);
    try {
      const optRes = await fetch("/api/agent/passkeys/register-options", {
        method: "POST",
      });
      const optJson = (await optRes.json()) as {
        options?: Parameters<typeof startRegistration>[0]["optionsJSON"];
        error?: string;
      };
      if (!optRes.ok || !optJson.options) {
        setBannerType("error");
        setBannerMsg(optJson.error || "Could not initialize passkey.");
        return;
      }

      const regResponse = await startRegistration({
        optionsJSON: optJson.options,
      });

      const verifyRes = await fetch("/api/agent/passkeys/register-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          response: regResponse,
          deviceName: deviceName.trim() || "My Device",
        }),
      });
      const verifyJson = (await verifyRes.json()) as { error?: string };
      if (!verifyRes.ok) {
        setBannerType("error");
        setBannerMsg(verifyJson.error || "Failed to save passkey.");
        return;
      }

      setDeviceName("");
      setBannerType("warn");
      setBannerMsg("Passkey registered! You can now sign in with biometrics.");
      await loadPasskeys();
    } catch (err) {
      setBannerType("error");
      setBannerMsg(
        err instanceof Error ? err.message : "Passkey registration cancelled."
      );
    } finally {
      setPasskeyBusy(false);
    }
  }

  async function handleDeletePasskey(id: string) {
    const res = await fetch(`/api/agent/passkeys/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await loadPasskeys();
    }
  }

  async function handleEnablePush() {
    try {
      if (!("Notification" in window) || !("serviceWorker" in navigator)) {
        setBannerType("error");
        setBannerMsg("Push notifications are not supported in this browser.");
        return;
      }
      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidKey) {
        setBannerType("error");
        setBannerMsg("Push notifications are not configured on the server yet.");
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setBannerType("error");
        setBannerMsg("Notification permission was denied.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey) as BufferSource,
      });
      const res = await fetch("/api/agent/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
      if (res.ok) {
        setPushEnabled(true);
        setBannerType("warn");
        setBannerMsg("Push alerts enabled for deliveries & storefront sales!");
      }
    } catch {
      setBannerType("error");
      setBannerMsg("Could not enable push alerts.");
    }
  }

  async function handleDeposit(e: React.FormEvent) {
    e.preventDefault();
    setBannerMsg(null);
    try {
      const res = await fetch("/api/agent/deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountGhs: Number(topupGhs) }),
      });
      const json = (await res.json()) as {
        authorization_url?: string;
        error?: string;
      };
      if (!res.ok || !json.authorization_url) {
        setBannerType("error");
        setBannerMsg(json.error || "Could not start Paystack deposit.");
        return;
      }
      window.location.href = json.authorization_url;
    } catch {
      setBannerType("error");
      setBannerMsg("Network error starting deposit.");
    }
  }

  async function handleSingleDispatch(e: React.FormEvent) {
    e.preventDefault();
    setDispatchFeedback(null);
    setDispatching(true);
    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

      const res = await fetch("/api/agent/dispatch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          network: dispatchNetwork,
          bundleCode: dispatchBundleCode,
          recipientPhone,
          customerName,
          idempotencyKey,
        }),
      });
      const json = (await res.json()) as {
        orderId?: string;
        status?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setDispatchFeedback(json.error || "Order dispatch failed.");
        await loadDashboard();
        return;
      }
      setDispatchFeedback(
        `Order ${json.orderId} submitted (${json.status}). ${json.message || ""}`
      );
      setRecipientPhone("");
      setCustomerName("");
      await loadDashboard();
    } catch {
      setDispatchFeedback("Network error during dispatch.");
    } finally {
      setDispatching(false);
    }
  }

  async function handleUnlockStorefront() {
    setBannerMsg(null);
    const res = await fetch("/api/agent/storefront/unlock", { method: "POST" });
    const json = (await res.json()) as {
      authorization_url?: string;
      alreadyUnlocked?: boolean;
      error?: string;
    };
    if (json.alreadyUnlocked) {
      await loadDashboard();
      return;
    }
    if (!res.ok || !json.authorization_url) {
      setBannerType("error");
      setBannerMsg(json.error || "Could not start storefront unlock payment.");
      return;
    }
    window.location.href = json.authorization_url;
  }

  async function handleSaveStorefront(e: React.FormEvent) {
    e.preventDefault();
    setSavingStorefront(true);
    setBannerMsg(null);
    try {
      const numericPrices: Record<string, number> = {};
      for (const [code, val] of Object.entries(sellingPrices)) {
        const parsed = Number(val);
        if (Number.isFinite(parsed) && parsed > 0) {
          numericPrices[code] = parsed;
        }
      }

      const res = await fetch("/api/agent/storefront/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          store_name: storeNameInput,
          store_logo_url: storeLogoInput,
          store_accent_color: storeAccentInput,
          phone: storePhoneInput,
          customSellingPrices: numericPrices,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBannerType("error");
        setBannerMsg(json.error || "Could not save storefront settings.");
        return;
      }
      setBannerType("warn");
      setBannerMsg("Storefront branding & custom prices saved!");
      await loadDashboard();
    } finally {
      setSavingStorefront(false);
    }
  }

  async function handleWithdrawProfit(e: React.FormEvent) {
    e.preventDefault();
    setWithdrawing(true);
    setBannerMsg(null);
    try {
      const res = await fetch("/api/agent/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountGhs: Number(withdrawAmount),
          momoNumber: withdrawMomo,
          momoNetwork: withdrawNetwork,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setBannerType("error");
        setBannerMsg(json.error || "Withdrawal request failed.");
        return;
      }
      setWithdrawAmount("");
      setBannerType("warn");
      setBannerMsg("Profit withdrawal submitted for Admin verification!");
      await loadDashboard();
    } finally {
      setWithdrawing(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setData(null);
  }

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://swifthubdata.com";
  const storeUrl = data?.user.store_slug
    ? `${origin}/shop/${data.user.store_slug}`
    : "";

  const depositBase = Number(topupGhs) || 0;
  const feePercent = data?.agentDepositFeePercent ?? 4;
  const depositFee = Number(((depositBase * feePercent) / 100).toFixed(2));
  const depositTotal = Number((depositBase + depositFee).toFixed(2));

  const paidOutPesewas = useMemo(
    () =>
      (data?.payouts || [])
        .filter((p) => p.status === "APPROVED")
        .reduce((sum, p) => sum + p.amount_pesewas, 0),
    [data?.payouts]
  );

  const pendingPayoutPesewas = useMemo(
    () =>
      (data?.payouts || [])
        .filter((p) => p.status === "PENDING")
        .reduce((sum, p) => sum + p.amount_pesewas, 0),
    [data?.payouts]
  );

  const totalEarnedPesewas =
    (data?.user.unpaid_profit_pesewas || 0) +
    paidOutPesewas +
    pendingPayoutPesewas;

  return (
    <div
      style={{
        minHeight: "100svh",
        display: "flex",
        flexDirection: "column",
        overflowX: "hidden",
      }}
    >
      <header className="topbar">
        <div className="container topbar-inner">
          <Link href="/" className="brand">
            <Image
              src="/logo.jpg"
              alt="SWIFTHUB DATA"
              width={68}
              height={48}
              className="brand-logo"
            />
            <span>Swift Hub Data · Agent</span>
          </Link>
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <Link href="/" className="btn btn-outline btn-sm whitespace-nowrap">
              Storefront
            </Link>
            {data && (
              <button
                type="button"
                className="btn btn-dark btn-sm whitespace-nowrap"
                onClick={handleLogout}
              >
                Logout
              </button>
            )}
          </div>
        </div>
      </header>

      <main style={{ padding: "20px 0 92px", flex: 1 }}>
        <div className="container" style={{ minWidth: 0 }}>
          {loading ? (
            <div
              style={{
                display: "grid",
                placeItems: "center",
                minHeight: "55svh",
              }}
              aria-label="Loading"
            >
              <div className="shd-spinner" />
            </div>
          ) : !data ? (
            <div
              className="stat-box"
              style={{
                width: "100%",
                maxWidth: authMode === "register" ? "560px" : "440px",
                margin: "12px auto",
                padding: "20px",
                boxSizing: "border-box",
                overflow: "hidden",
              }}
            >
              <div style={{ display: "flex", gap: "8px", marginBottom: "16px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`btn btn-sm whitespace-nowrap ${
                    authMode === "login" ? "btn-dark" : "btn-outline"
                  }`}
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError(null);
                  }}
                >
                  Agent Sign In
                </button>
                <button
                  type="button"
                  className={`btn btn-sm whitespace-nowrap ${
                    authMode === "register" ? "btn-dark" : "btn-outline"
                  }`}
                  onClick={() => {
                    setAuthMode("register");
                    setRegStep(1);
                    setAuthError(null);
                  }}
                >
                  Register Free
                </button>
              </div>

              {authMode === "register" && (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "6px",
                    marginBottom: "14px",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setRegStep(1);
                      setAuthError(null);
                    }}
                    style={{
                      padding: "7px 10px",
                      borderRadius: "8px",
                      fontSize: "0.74rem",
                      fontWeight: 700,
                      border: regStep === 1 ? "1px solid #0F172A" : "1px solid var(--border)",
                      background: regStep === 1 ? "#FEF9C3" : "#F8FAFC",
                      color: "#0F172A",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    Step 1 · Account &amp; Store
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!fullName.trim() || !username.trim() || !phone.trim() || !email.trim() || !regStoreName.trim()) {
                        setAuthError("Complete Step 1 details before continuing.");
                        return;
                      }
                      setAuthError(null);
                      setRegStep(2);
                    }}
                    style={{
                      padding: "7px 10px",
                      borderRadius: "8px",
                      fontSize: "0.74rem",
                      fontWeight: 700,
                      border: regStep === 2 ? "1px solid #0F172A" : "1px solid var(--border)",
                      background: regStep === 2 ? "#FEF9C3" : "#F8FAFC",
                      color: "#0F172A",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    Step 2 · KYC &amp; Payout
                  </button>
                </div>
              )}

              <form onSubmit={handleAuthSubmit} style={{ display: "grid", gap: "12px", minWidth: 0 }}>
                {authMode === "login" ? (
                  <>
                    <div>
                      <label htmlFor="ag-id" className="field-label">
                        Email or Username
                      </label>
                      <input
                        id="ag-id"
                        className="input"
                        autoComplete="username webauthn"
                        placeholder="agent@example.com or kwame"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label htmlFor="ag-login-pass" className="field-label">
                        Password
                      </label>
                      <input
                        id="ag-login-pass"
                        type="password"
                        className="input"
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                      />
                    </div>
                  </>
                ) : (
                  <>
                  <div style={{ display: regStep === 1 ? "grid" : "none", gap: "12px", minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                        color: "var(--muted)",
                        marginTop: "2px",
                      }}
                    >
                      1. Personal &amp; Account Details
                    </div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                        gap: "10px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <label htmlFor="ag-name" className="field-label">
                          Full Name
                        </label>
                        <input
                          id="ag-name"
                          className="input"
                          placeholder="Kwame Boateng"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          required
                        />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <label htmlFor="ag-user" className="field-label">
                          Username
                        </label>
                        <input
                          id="ag-user"
                          className="input mono"
                          placeholder="kwame_data"
                          value={username}
                          onChange={(e) => {
                            const val = e.target.value
                              .toLowerCase()
                              .replace(/[^a-z0-9_-]/g, "");
                            setUsername(val);
                            if (!storeSlug) setStoreSlug(val.replace(/_/g, "-"));
                          }}
                          required
                        />
                      </div>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                        gap: "10px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <label htmlFor="ag-phone" className="field-label">
                          WhatsApp / Phone
                        </label>
                        <input
                          id="ag-phone"
                          className="input mono"
                          placeholder="0241234567"
                          maxLength={10}
                          value={phone}
                          onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                          required
                        />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <label htmlFor="ag-email" className="field-label">
                          Email
                        </label>
                        <input
                          id="ag-email"
                          type="email"
                          className="input"
                          placeholder="kwame@example.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                        color: "var(--muted)",
                        borderTop: "1px solid var(--border)",
                        paddingTop: "12px",
                        marginTop: "4px",
                      }}
                    >
                      2. Storefront Branding &amp; Logo
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                        gap: "10px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <label htmlFor="ag-store-name" className="field-label">
                          Business / Store Name
                        </label>
                        <input
                          id="ag-store-name"
                          className="input"
                          placeholder="Kwame Data Hub"
                          value={regStoreName}
                          onChange={(e) => setRegStoreName(e.target.value)}
                          required
                        />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <label htmlFor="ag-slug" className="field-label">
                          Store URL Slug (/shop/...)
                        </label>
                        <input
                          id="ag-slug"
                          className="input mono"
                          placeholder="kwame-data"
                          value={storeSlug}
                          onChange={(e) =>
                            setStoreSlug(
                              e.target.value
                                .toLowerCase()
                                .replace(/[^a-z0-9-]/g, "")
                            )
                          }
                          required
                        />
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "12px",
                        flexWrap: "wrap",
                        padding: "10px 12px",
                        borderRadius: "10px",
                        border: "1px solid var(--border)",
                        background: "#F8FAFC",
                      }}
                    >
                      {regLogoDataUrl ? (
                        <Image
                          src={regLogoDataUrl}
                          alt="Storefront logo preview"
                          width={48}
                          height={48}
                          style={{
                            width: "48px",
                            height: "48px",
                            borderRadius: "10px",
                            objectFit: "cover",
                            border: "1px solid var(--border)",
                          }}
                        />
                      ) : (
                        <span
                          style={{
                            width: "48px",
                            height: "48px",
                            borderRadius: "10px",
                            background: "#E2E8F0",
                            color: "#475569",
                            display: "grid",
                            placeItems: "center",
                            fontSize: "0.72rem",
                            fontWeight: 700,
                          }}
                        >
                          LOGO
                        </span>
                      )}
                      <div style={{ flex: 1, minWidth: "160px" }}>
                        <label htmlFor="ag-logo-file" className="field-label" style={{ marginBottom: "4px" }}>
                          Upload Storefront Logo (optional)
                        </label>
                        <input
                          id="ag-logo-file"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          style={{ fontSize: "0.78rem", maxWidth: "100%" }}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try {
                              setAuthError(null);
                              const dataUrl = await compressLogoFile(file);
                              setRegLogoDataUrl(dataUrl);
                            } catch (err) {
                              setAuthError(err instanceof Error ? err.message : "Failed to load logo.");
                            }
                          }}
                        />
                      </div>
                      {regLogoDataUrl && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm whitespace-nowrap"
                          onClick={() => setRegLogoDataUrl("")}
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    </div>

                    <div
                      style={{
                        display: regStep === 2 ? "grid" : "none",
                        gap: "12px",
                        minWidth: 0,
                      }}
                    >
                    <div
                      style={{
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                        color: "var(--muted)",
                        marginTop: "2px",
                      }}
                    >
                      3. Location &amp; Reseller KYC
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                        gap: "10px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <label htmlFor="ag-region" className="field-label">
                          Region
                        </label>
                        <select
                          id="ag-region"
                          className="input"
                          value={regRegion}
                          onChange={(e) => setRegRegion(e.target.value)}
                          required
                        >
                          {[
                            "Greater Accra",
                            "Ashanti",
                            "Western",
                            "Central",
                            "Eastern",
                            "Volta",
                            "Northern",
                            "Upper East",
                            "Upper West",
                            "Bono",
                            "Bono East",
                            "Ahafo",
                            "Western North",
                            "Oti",
                            "Savannah",
                            "North East",
                          ].map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <label htmlFor="ag-city" className="field-label">
                          City / Town
                        </label>
                        <input
                          id="ag-city"
                          className="input"
                          placeholder="Madina / Kumasi / Takoradi"
                          value={regCity}
                          onChange={(e) => setRegCity(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                        gap: "10px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <label htmlFor="ag-ghcard" className="field-label">
                          Ghana Card No. (optional)
                        </label>
                        <input
                          id="ag-ghcard"
                          className="input mono"
                          placeholder="GHA-123456789-0"
                          value={regGhanaCard}
                          onChange={(e) => setRegGhanaCard(e.target.value)}
                        />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <label htmlFor="ag-vol" className="field-label">
                          Estimated Daily Volume
                        </label>
                        <select
                          id="ag-vol"
                          className="input"
                          value={regDailyVolume}
                          onChange={(e) => setRegDailyVolume(e.target.value)}
                        >
                          <option value="New Reseller (1–10 orders/day)">
                            New Reseller (1–10 orders/day)
                          </option>
                          <option value="Growing (10–50 orders/day)">
                            Growing (10–50 orders/day)
                          </option>
                          <option value="High Volume (50+ orders/day)">
                            High Volume (50+ orders/day)
                          </option>
                        </select>
                      </div>
                    </div>

                    <div
                      style={{
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                        color: "var(--muted)",
                        borderTop: "1px solid var(--border)",
                        paddingTop: "12px",
                        marginTop: "4px",
                      }}
                    >
                      4. MoMo Payout Account
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                        gap: "10px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <label htmlFor="ag-paynet" className="field-label">
                          Payout Network
                        </label>
                        <select
                          id="ag-paynet"
                          className="input"
                          value={regPayoutNetwork}
                          onChange={(e) =>
                            setRegPayoutNetwork(
                              e.target.value as "MTN_MOMO" | "TELECEL_CASH" | "AT_MONEY"
                            )
                          }
                          required
                        >
                          <option value="MTN_MOMO">MTN MoMo</option>
                          <option value="TELECEL_CASH">Telecel Cash</option>
                          <option value="AT_MONEY">AT Money</option>
                        </select>
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <label htmlFor="ag-paynum" className="field-label" style={{ marginBottom: 0 }}>
                            MoMo Payout Number
                          </label>
                          {phone && (
                            <button
                              type="button"
                              onClick={() => setRegPayoutNumber(phone)}
                              style={{
                                border: "none",
                                background: "none",
                                color: "#2563EB",
                                fontSize: "0.72rem",
                                fontWeight: 600,
                                cursor: "pointer",
                                padding: 0,
                              }}
                            >
                              Same as WhatsApp
                            </button>
                          )}
                        </div>
                        <input
                          id="ag-paynum"
                          className="input mono"
                          placeholder="0241234567"
                          maxLength={10}
                          value={regPayoutNumber}
                          onChange={(e) => setRegPayoutNumber(e.target.value.replace(/\D/g, ""))}
                          required
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="ag-payname" className="field-label">
                        Registered MoMo Account Name
                      </label>
                      <input
                        id="ag-payname"
                        className="input"
                        placeholder="Name on MoMo wallet for payout verification"
                        value={regPayoutName}
                        onChange={(e) => setRegPayoutName(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  </>
                )}

                {authMode === "register" && (
                  <div
                    style={{
                      display: regStep === 2 ? "grid" : "none",
                      gap: "12px",
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                        gap: "10px",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <label htmlFor="ag-pass" className="field-label">
                          Password
                        </label>
                        <input
                          id="ag-pass"
                          type="password"
                          className="input"
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                        />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <label htmlFor="ag-pass2" className="field-label">
                          Confirm Password
                        </label>
                        <input
                          id="ag-pass2"
                          type="password"
                          className="input"
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="ag-ref" className="field-label">
                        Referral Code (optional)
                      </label>
                      <input
                        id="ag-ref"
                        className="input mono"
                        value={referralCode}
                        onChange={(e) => setReferralCode(e.target.value)}
                      />
                    </div>

                    <label
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: "8px",
                        fontSize: "0.8rem",
                        color: "var(--muted)",
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={acceptedTerms}
                        onChange={(e) => setAcceptedTerms(e.target.checked)}
                        style={{ marginTop: "3px" }}
                        required
                      />
                      <span>
                        I agree to the{" "}
                        <Link href="/terms" style={{ color: "var(--ink)", fontWeight: 600 }}>
                          Agent Terms
                        </Link>{" "}
                        and{" "}
                        <Link href="/refund-policy" style={{ color: "var(--ink)", fontWeight: 600 }}>
                          Wrong-Number &amp; Refund Policy
                        </Link>
                        .
                      </span>
                    </label>
                  </div>
                )}

                {authError && <div className="alert-error">{authError}</div>}

                {authMode === "register" && regStep === 1 ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-full whitespace-nowrap"
                    onClick={() => {
                      if (!fullName.trim() || !username.trim() || !phone.trim() || !email.trim() || !regStoreName.trim()) {
                        setAuthError("Please fill in your name, username, WhatsApp, email, and store name.");
                        return;
                      }
                      setAuthError(null);
                      setRegStep(2);
                    }}
                  >
                    Next: KYC &amp; Payout →
                  </button>
                ) : authMode === "register" && regStep === 2 ? (
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-outline whitespace-nowrap"
                      onClick={() => {
                        setRegStep(1);
                        setAuthError(null);
                      }}
                    >
                      ← Back
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary whitespace-nowrap"
                      style={{ flex: 1, minWidth: "180px" }}
                      disabled={submitting}
                    >
                      {submitting ? "Please wait..." : "Create Agent Account"}
                    </button>
                  </div>
                ) : (
                  <button
                    type="submit"
                    className="btn btn-primary btn-full whitespace-nowrap"
                    disabled={submitting}
                  >
                    {submitting ? "Please wait..." : "Sign In"}
                  </button>
                )}

                {authMode === "login" && (
                  <button
                    type="button"
                    className="btn btn-outline btn-full whitespace-nowrap"
                    onClick={handlePasskeySignIn}
                    disabled={passkeyBusy}
                  >
                    {passkeyBusy ? "Waiting for Passkey..." : "Sign in with Passkey"}
                  </button>
                )}
              </form>
            </div>
          ) : (
            <div style={{ display: "grid", gap: "20px", minWidth: 0 }}>
              {/* Header greeting */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "12px",
                }}
              >
                <div>
                  <h1 style={{ margin: 0, fontSize: "1.45rem", fontWeight: 800 }}>
                    {data.user.full_name}
                  </h1>
                  <p style={{ margin: "4px 0 0", color: "var(--muted)", fontSize: "0.85rem" }}>
                    Agent Console · @{data.user.username || "agent"} · Single-Order
                    Dispatch &amp; Standalone Storefront
                  </p>
                </div>
                {data.user.storefront_unlocked && storeUrl && (
                  <Link
                    href={`/shop/${data.user.store_slug}`}
                    className="btn btn-primary btn-sm whitespace-nowrap"
                  >
                    Open My Storefront
                  </Link>
                )}
              </div>

              {bannerMsg && (
                <div className={bannerType === "error" ? "alert-error" : "alert-warn"}>
                  {bannerMsg}
                </div>
              )}

              {/* 4-card Wallet & Profit Overview */}
              <div className="stats-row">
                <div
                  className="stat-box"
                  style={{
                    background: "var(--accent-soft)",
                    borderColor: "var(--accent-border)",
                  }}
                >
                  <div className="stat-label">Spendable Stock Wallet</div>
                  <div className="stat-val mono">
                    GHS {(data.user.wallet_balance_pesewas / 100).toFixed(2)}
                  </div>
                  <form
                    onSubmit={handleDeposit}
                    style={{ display: "flex", gap: "8px", marginTop: "10px" }}
                  >
                    <input
                      type="number"
                      min={5}
                      max={10000}
                      className="input mono"
                      value={topupGhs}
                      onChange={(e) => setTopupGhs(e.target.value)}
                      aria-label="Deposit Amount GHS"
                    />
                    <button
                      type="submit"
                      className="btn btn-dark btn-sm whitespace-nowrap"
                    >
                      Deposit
                    </button>
                  </form>
                  <div
                    className="mono"
                    style={{ fontSize: "0.75rem", color: "var(--muted)", marginTop: "6px" }}
                  >
                    +{feePercent}% fee (GHS {depositFee.toFixed(2)}) → Pay GHS{" "}
                    {depositTotal.toFixed(2)}
                  </div>
                </div>

                <div className="stat-box">
                  <div className="stat-label">Wallet Funding Split</div>
                  <div className="stat-val mono" style={{ fontSize: "1.1rem" }}>
                    Self: GHS {(data.user.self_funded_pesewas / 100).toFixed(2)}
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: "0.82rem", color: "var(--muted)", marginTop: "6px" }}
                  >
                    Admin Credited: GHS{" "}
                    {(data.user.admin_funded_pesewas / 100).toFixed(2)}
                  </div>
                </div>

                <div className="stat-box">
                  <div className="stat-label">Unpaid Storefront Profit</div>
                  <div className="stat-val mono">
                    GHS {(data.user.unpaid_profit_pesewas / 100).toFixed(2)}
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: "0.78rem", color: "var(--muted)", marginTop: "6px" }}
                  >
                    Earned: GHS {(totalEarnedPesewas / 100).toFixed(2)} · Paid: GHS{" "}
                    {(paidOutPesewas / 100).toFixed(2)}
                  </div>
                </div>

                <div className="stat-box">
                  <div className="stat-label">Standalone Storefront</div>
                  <div className="stat-val" style={{ fontSize: "1.15rem" }}>
                    {data.user.storefront_unlocked ? "Active & Live" : "Locked"}
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "var(--muted)", marginTop: "6px" }}>
                    Slug:{" "}
                    <span className="mono">/shop/{data.user.store_slug || "none"}</span>
                  </div>
                </div>
              </div>

              {/* Navigation Tabs */}
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {(
                  [
                    { id: "dispatch", label: "Single Dispatch" },
                    { id: "storefront", label: "My Storefront" },
                    { id: "payouts", label: "Profit & Payouts" },
                    { id: "settings", label: "Passkeys & Alerts" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`btn btn-sm whitespace-nowrap ${
                      activeTab === t.id ? "btn-dark" : "btn-outline"
                    }`}
                    onClick={() => setActiveTab(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* TAB 1: SINGLE-ORDER MANUAL DISPATCH */}
              {activeTab === "dispatch" && (
                <div style={{ display: "grid", gap: "24px", minWidth: 0 }}>
                  <div className="stat-box" style={{ padding: "20px" }}>
                    <h2 style={{ margin: "0 0 6px", fontSize: "1.1rem", fontWeight: 700 }}>
                      Single-Order Manual Dispatch
                    </h2>
                    <p style={{ margin: "0 0 16px", fontSize: "0.84rem", color: "var(--muted)" }}>
                      Debits your Stock Wallet atomically and dispatches a single data
                      order.
                    </p>

                    {activeNetworkLock && (
                      <div className="alert-error" style={{ marginBottom: "14px" }}>
                        <strong>{dispatchNetwork} Maintenance:</strong>{" "}
                        {activeNetworkLock.maintenance_message ||
                          "Temporarily unavailable. Please try again later."}
                      </div>
                    )}

                    <form
                      onSubmit={handleSingleDispatch}
                      style={{ display: "grid", gap: "12px", maxWidth: "560px" }}
                    >
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                        {(["MTN", "TELECEL", "AIRTELTIGO"] as NetworkCode[]).map(
                          (net) => {
                            const locked = data.networkLocks.some(
                              (l) => l.network === net && l.is_locked
                            );
                            return (
                              <button
                                key={net}
                                type="button"
                                className={`btn btn-sm whitespace-nowrap ${
                                  dispatchNetwork === net ? "btn-primary" : "btn-outline"
                                }`}
                                onClick={() => {
                                  setDispatchNetwork(net);
                                  const first = DATA_PACKAGES.find(
                                    (p) => p.network === net
                                  );
                                  if (first) setDispatchBundleCode(first.bundleCode);
                                }}
                              >
                                {net}
                                {locked ? " (Locked)" : ""}
                              </button>
                            );
                          }
                        )}
                      </div>

                      <div>
                        <label htmlFor="disp-pkg" className="field-label">
                          Package
                        </label>
                        <select
                          id="disp-pkg"
                          className="input"
                          value={dispatchBundleCode}
                          onChange={(e) => setDispatchBundleCode(e.target.value)}
                        >
                          {networkPackages.map((pkg) => {
                            const price =
                              dealerPricesMap[pkg.bundleCode] ?? pkg.agentPriceGhs;
                            return (
                              <option key={pkg.bundleCode} value={pkg.bundleCode}>
                                {pkg.label} ({pkg.validity}) — GHS {price.toFixed(2)}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr 1fr",
                          gap: "10px",
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <label htmlFor="disp-phone" className="field-label">
                            Recipient Phone (10 digits)
                          </label>
                          <input
                            id="disp-phone"
                            className="input mono"
                            placeholder="0241234567"
                            maxLength={10}
                            value={recipientPhone}
                            onChange={(e) =>
                              setRecipientPhone(e.target.value.replace(/\D/g, ""))
                            }
                            required
                          />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <label htmlFor="disp-name" className="field-label">
                            Customer Name (optional)
                          </label>
                          <input
                            id="disp-name"
                            className="input"
                            placeholder="Ama Mensah"
                            value={customerName}
                            onChange={(e) => setCustomerName(e.target.value)}
                          />
                        </div>
                      </div>

                      {dispatchFeedback && (
                        <div className="alert-warn">{dispatchFeedback}</div>
                      )}

                      <button
                        type="submit"
                        className="btn btn-dark whitespace-nowrap"
                        disabled={dispatching || Boolean(activeNetworkLock)}
                      >
                        {dispatching ? "Dispatching..." : "Dispatch Single Order"}
                      </button>
                    </form>
                  </div>

                  {/* Live Order Tracker */}
                  <div>
                    <h2 style={{ margin: "0 0 10px", fontSize: "1.05rem", fontWeight: 700 }}>
                      Recent Orders
                    </h2>
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Order ID</th>
                            <th>Package</th>
                            <th>Phone</th>
                            <th>Cost</th>
                            <th>Profit</th>
                            <th>Status</th>
                            <th>Time</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.orders.map((o) => (
                            <tr key={o.id}>
                              <td className="mono">{o.id}</td>
                              <td>{o.package_name}</td>
                              <td className="mono">{o.recipient_phone || "-"}</td>
                              <td className="mono">
                                GHS {(o.amount_pesewas / 100).toFixed(2)}
                              </td>
                              <td className="mono">
                                {o.agent_profit_pesewas > 0
                                  ? `+GHS ${(o.agent_profit_pesewas / 100).toFixed(2)}`
                                  : "-"}
                              </td>
                              <td>
                                <span className="status-pill">{o.status}</span>
                                {o.agent_refunded && (
                                  <span
                                    style={{
                                      display: "block",
                                      fontSize: "0.7rem",
                                      color: "var(--muted)",
                                    }}
                                  >
                                    Refunded
                                  </span>
                                )}
                              </td>
                              <td className="mono" style={{ fontSize: "0.78rem" }}>
                                {new Date(o.created_at).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                          {data.orders.length === 0 && (
                            <tr>
                              <td
                                colSpan={7}
                                style={{ textAlign: "center", padding: "18px", color: "var(--muted)" }}
                              >
                                No orders dispatched yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Stock Wallet Ledger */}
                  <div>
                    <h2 style={{ margin: "0 0 10px", fontSize: "1.05rem", fontWeight: 700 }}>
                      Stock Wallet Ledger
                    </h2>
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Reference</th>
                            <th>Type</th>
                            <th>Amount</th>
                            <th>Status</th>
                            <th>Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.transactions.map((t) => (
                            <tr key={t.id}>
                              <td className="mono">{t.id}</td>
                              <td>{t.type}</td>
                              <td className="mono">
                                GHS {(t.amount_pesewas / 100).toFixed(2)}
                              </td>
                              <td>
                                <span className="status-pill">{t.status}</span>
                              </td>
                              <td className="mono" style={{ fontSize: "0.78rem" }}>
                                {new Date(t.created_at).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                          {data.transactions.length === 0 && (
                            <tr>
                              <td
                                colSpan={5}
                                style={{ textAlign: "center", padding: "18px", color: "var(--muted)" }}
                              >
                                No wallet transactions yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: MY STOREFRONT */}
              {activeTab === "storefront" && (
                <div style={{ display: "grid", gap: "20px", minWidth: 0 }}>
                  {!data.user.storefront_unlocked ? (
                    <div
                      className="stat-box"
                      style={{
                        padding: "24px",
                        background: "var(--accent-soft)",
                        borderColor: "var(--accent-border)",
                      }}
                    >
                      <h2 style={{ margin: "0 0 8px", fontSize: "1.2rem", fontWeight: 800 }}>
                        Unlock Your Dedicated Agent Website
                      </h2>
                      <p style={{ margin: "0 0 14px", color: "var(--ink)", fontSize: "0.9rem" }}>
                        Get your own branded storefront at{" "}
                        <span className="mono">/shop/{data.user.store_slug}</span> with
                        custom retail prices, automatic Paystack checkout, and instant
                        profit crediting.
                      </p>
                      <button
                        type="button"
                        className="btn btn-dark whitespace-nowrap"
                        onClick={handleUnlockStorefront}
                      >
                        Pay One-Time Activation (GHS{" "}
                        {data.storefrontUnlockFeeGhs.toFixed(2)})
                      </button>
                    </div>
                  ) : (
                    <div className="stat-box" style={{ padding: "18px" }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: "10px",
                        }}
                      >
                        <div>
                          <div className="stat-label">Your Live Storefront URL</div>
                          <div className="mono" style={{ fontWeight: 700, marginTop: "4px" }}>
                            {storeUrl}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm whitespace-nowrap"
                          onClick={() => {
                            navigator.clipboard?.writeText(storeUrl);
                            setCopiedStoreUrl(true);
                            setTimeout(() => setCopiedStoreUrl(false), 2000);
                          }}
                        >
                          {copiedStoreUrl ? "Copied URL!" : "Copy Store Link"}
                        </button>
                      </div>
                    </div>
                  )}

                  <form
                    onSubmit={handleSaveStorefront}
                    className="stat-box"
                    style={{ display: "grid", gap: "14px", padding: "20px" }}
                  >
                    <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700 }}>
                      Branding &amp; Custom Selling Prices
                    </h3>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                        gap: "12px",
                      }}
                    >
                      <div>
                        <label htmlFor="st-name" className="field-label">
                          Store Name
                        </label>
                        <input
                          id="st-name"
                          className="input"
                          value={storeNameInput}
                          onChange={(e) => setStoreNameInput(e.target.value)}
                        />
                      </div>
                      <div>
                        <label htmlFor="st-phone" className="field-label">
                          Support WhatsApp Number
                        </label>
                        <input
                          id="st-phone"
                          className="input mono"
                          value={storePhoneInput}
                          onChange={(e) => setStorePhoneInput(e.target.value)}
                        />
                      </div>
                      <div>
                        <label htmlFor="st-logo" className="field-label">
                          Storefront Logo (Upload or URL)
                        </label>
                        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "6px" }}>
                          {storeLogoInput && (
                            <Image
                              src={storeLogoInput}
                              alt="Store logo"
                              width={40}
                              height={40}
                              style={{
                                width: "40px",
                                height: "40px",
                                borderRadius: "8px",
                                objectFit: "cover",
                                border: "1px solid var(--border)",
                              }}
                            />
                          )}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            style={{ fontSize: "0.78rem", maxWidth: "100%" }}
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              try {
                                const dataUrl = await compressLogoFile(file);
                                setStoreLogoInput(dataUrl);
                              } catch (err) {
                                setBannerType("error");
                                setBannerMsg(
                                  err instanceof Error ? err.message : "Failed to load logo."
                                );
                              }
                            }}
                          />
                        </div>
                        <input
                          id="st-logo"
                          className="input"
                          placeholder="Or paste https://... logo URL"
                          value={storeLogoInput.startsWith("data:") ? "" : storeLogoInput}
                          onChange={(e) => setStoreLogoInput(e.target.value)}
                        />
                      </div>
                      <div>
                        <label htmlFor="st-color" className="field-label">
                          Accent Color
                        </label>
                        <input
                          id="st-color"
                          type="color"
                          className="input"
                          style={{ height: "42px", padding: "4px" }}
                          value={storeAccentInput}
                          onChange={(e) => setStoreAccentInput(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Network</th>
                            <th>Package</th>
                            <th>Your Base Cost</th>
                            <th>Your Selling Price (GHS)</th>
                            <th>Est. Profit</th>
                          </tr>
                        </thead>
                        <tbody>
                          {DATA_PACKAGES.map((pkg) => {
                            const base =
                              dealerPricesMap[pkg.bundleCode] ?? pkg.agentPriceGhs;
                            const sell = Number(sellingPrices[pkg.bundleCode] || base);
                            const profit = sell - base;
                            return (
                              <tr key={pkg.bundleCode}>
                                <td>{pkg.network}</td>
                                <td>{pkg.label}</td>
                                <td className="mono">GHS {base.toFixed(2)}</td>
                                <td>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min={base}
                                    className="input mono"
                                    style={{ maxWidth: "120px", padding: "6px 10px" }}
                                    value={sellingPrices[pkg.bundleCode] ?? ""}
                                    onChange={(e) =>
                                      setSellingPrices((prev) => ({
                                        ...prev,
                                        [pkg.bundleCode]: e.target.value,
                                      }))
                                    }
                                  />
                                </td>
                                <td
                                  className="mono"
                                  style={{
                                    color: profit < 0 ? "#dc2626" : "#15803d",
                                    fontWeight: 700,
                                  }}
                                >
                                  {profit < 0
                                    ? "Below cost!"
                                    : `+GHS ${profit.toFixed(2)}`}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div>
                      <button
                        type="submit"
                        className="btn btn-dark whitespace-nowrap"
                        disabled={savingStorefront}
                      >
                        {savingStorefront ? "Saving..." : "Save Storefront Settings"}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* TAB 3: PROFIT & PAYOUTS */}
              {activeTab === "payouts" && (
                <div style={{ display: "grid", gap: "20px", minWidth: 0 }}>
                  <div className="stat-box" style={{ padding: "20px", maxWidth: "520px" }}>
                    <h2 style={{ margin: "0 0 8px", fontSize: "1.1rem", fontWeight: 700 }}>
                      Request Profit Withdrawal
                    </h2>
                    <p style={{ margin: "0 0 14px", fontSize: "0.85rem", color: "var(--muted)" }}>
                      Available Unpaid Profit:{" "}
                      <strong className="mono">
                        GHS {(data.user.unpaid_profit_pesewas / 100).toFixed(2)}
                      </strong>{" "}
                      (minimum GHS 5.00).
                    </p>
                    <form onSubmit={handleWithdrawProfit} style={{ display: "grid", gap: "12px" }}>
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr 1fr",
                          gap: "10px",
                        }}
                      >
                        <div>
                          <label htmlFor="wd-amt" className="field-label">
                            Amount (GHS)
                          </label>
                          <input
                            id="wd-amt"
                            type="number"
                            min={5}
                            step="0.01"
                            className="input mono"
                            value={withdrawAmount}
                            onChange={(e) => setWithdrawAmount(e.target.value)}
                            required
                          />
                        </div>
                        <div>
                          <label htmlFor="wd-net" className="field-label">
                            MoMo Network
                          </label>
                          <select
                            id="wd-net"
                            className="input"
                            value={withdrawNetwork}
                            onChange={(e) => setWithdrawNetwork(e.target.value)}
                          >
                            <option value="MTN">MTN MoMo</option>
                            <option value="TELECEL">Telecel Cash</option>
                            <option value="AIRTELTIGO">AT Money</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label htmlFor="wd-momo" className="field-label">
                          MoMo Number
                        </label>
                        <input
                          id="wd-momo"
                          className="input mono"
                          maxLength={10}
                          value={withdrawMomo}
                          onChange={(e) =>
                            setWithdrawMomo(e.target.value.replace(/\D/g, ""))
                          }
                          required
                        />
                      </div>
                      <button
                        type="submit"
                        className="btn btn-dark whitespace-nowrap"
                        disabled={withdrawing}
                      >
                        {withdrawing ? "Submitting..." : "Request Payout"}
                      </button>
                    </form>
                  </div>

                  <div>
                    <h2 style={{ margin: "0 0 10px", fontSize: "1.05rem", fontWeight: 700 }}>
                      Payout History
                    </h2>
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Payout Ref</th>
                            <th>MoMo</th>
                            <th>Amount</th>
                            <th>Status</th>
                            <th>Admin Note</th>
                            <th>Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.payouts.map((p) => (
                            <tr key={p.id}>
                              <td className="mono">{p.id}</td>
                              <td className="mono">
                                {p.momo_number} ({p.momo_network})
                              </td>
                              <td className="mono">
                                GHS {(p.amount_pesewas / 100).toFixed(2)}
                              </td>
                              <td>
                                <span className="status-pill">{p.status}</span>
                              </td>
                              <td>{p.admin_note || "-"}</td>
                              <td className="mono" style={{ fontSize: "0.78rem" }}>
                                {new Date(p.created_at).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                          {data.payouts.length === 0 && (
                            <tr>
                              <td
                                colSpan={6}
                                style={{ textAlign: "center", padding: "18px", color: "var(--muted)" }}
                              >
                                No payout requests yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: PASSKEYS & PUSH SETTINGS */}
              {activeTab === "settings" && (
                <div style={{ display: "grid", gap: "20px", minWidth: 0 }}>
                  <div className="stat-box" style={{ padding: "20px" }}>
                    <h2 style={{ margin: "0 0 8px", fontSize: "1.1rem", fontWeight: 700 }}>
                      WebAuthn Passkeys
                    </h2>
                    <p style={{ margin: "0 0 14px", fontSize: "0.85rem", color: "var(--muted)" }}>
                      Sign in with Face ID, Touch ID, or device PIN without typing your
                      password.
                    </p>
                    <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginBottom: "16px" }}>
                      <input
                        className="input"
                        style={{ maxWidth: "240px" }}
                        placeholder="Device name (e.g. iPhone 15)"
                        value={deviceName}
                        onChange={(e) => setDeviceName(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-dark whitespace-nowrap"
                        onClick={handleRegisterPasskey}
                        disabled={passkeyBusy}
                      >
                        {passkeyBusy ? "Registering..." : "Add Passkey"}
                      </button>
                    </div>

                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Device</th>
                            <th>Added</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {passkeys.map((pk) => (
                            <tr key={pk.id}>
                              <td>{pk.device_name}</td>
                              <td className="mono" style={{ fontSize: "0.78rem" }}>
                                {new Date(pk.created_at).toLocaleString()}
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm whitespace-nowrap"
                                  onClick={() => handleDeletePasskey(pk.id)}
                                >
                                  Remove
                                </button>
                              </td>
                            </tr>
                          ))}
                          {passkeys.length === 0 && (
                            <tr>
                              <td
                                colSpan={3}
                                style={{ textAlign: "center", padding: "16px", color: "var(--muted)" }}
                              >
                                No passkeys added yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="stat-box" style={{ padding: "20px" }}>
                    <h2 style={{ margin: "0 0 8px", fontSize: "1.1rem", fontWeight: 700 }}>
                      Push Notifications
                    </h2>
                    <p style={{ margin: "0 0 14px", fontSize: "0.85rem", color: "var(--muted)" }}>
                      Receive instant alerts when orders deliver, auto-refund, or when a
                      customer buys from your standalone storefront.
                    </p>
                    <button
                      type="button"
                      className="btn btn-primary whitespace-nowrap"
                      onClick={handleEnablePush}
                    >
                      {pushEnabled ? "Push Alerts Enabled" : "Enable Push Alerts"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  CustomerWalletModal,
  type CustomerWalletProfile,
  type CustomerWalletTx,
} from "@/components/CustomerWalletModal";
import type {
  CheckerProduct,
  DataPackage,
  NetworkCode,
  PriceTier,
  ServiceType,
  SubscriptionProduct,
} from "@/lib/catalog";
import { calculateCheckoutBreakdown } from "@/lib/pricing";
import {
  getExistingPushSubscription,
  isPushSupported,
  subscribeBrowserToPush,
  unsubscribeBrowserFromPush,
} from "@/lib/webPushClient";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type CategoryTab = "DATA" | "AFA" | "CHECKER" | "SUBSCRIPTION";

interface CatalogUser {
  id: string;
  email: string;
  full_name: string;
  role: string;
  wallet_balance_pesewas: number;
  referral_code: string;
}

interface CatalogResponse {
  mode: string;
  paystackFeePercent: number;
  supportHours: string;
  priceTier: PriceTier;
  networkLocks?: Array<{
    network: string;
    is_locked: boolean;
    maintenance_message: string | null;
  }>;
  user: CatalogUser | null;
  dataPackages: DataPackage[];
  checkers: CheckerProduct[];
  subscriptions: SubscriptionProduct[];
  afa: {
    bundleCode: string;
    name: string;
    priceGhs: number;
    agentPriceGhs: number;
    description: string;
  };
  airtime: {
    minGhs: number;
    maxGhs: number;
    agentDiscountPercent: number;
  };
}

interface CheckoutSelection {
  serviceType: ServiceType;
  bundleCode: string;
  network?: NetworkCode;
  name: string;
  unitPriceGhs: number;
}

interface TrackedOrder {
  id: string;
  service_type: string;
  network: NetworkCode | null;
  package_name: string;
  recipient_phone: string | null;
  subtotal_pesewas?: number;
  fee_pesewas?: number;
  amount_pesewas: number;
  status: string;
  credentials?: {
    vouchers?: Array<{ serial_number: string; pin: string }>;
    voucher_code?: string;
  } | null;
  credentialsLocked?: boolean;
  failure_reason?: string | null;
  created_at?: string;
}

const PREFIX_MAP: Record<NetworkCode, string[]> = {
  MTN: ["024", "054", "055", "059", "053", "025"],
  TELECEL: ["020", "050"],
  AIRTELTIGO: ["027", "057", "026", "056"],
};

const STORAGE_IDS_KEY = "swift_hub_recent_order_ids_v1";
const REF_STORAGE_KEY = "swift_hub_ref_code_v1";

function detectNetwork(phone: string): NetworkCode | null {
  if (!phone || phone.length < 3) return null;
  const prefix = phone.slice(0, 3);
  for (const [net, prefixes] of Object.entries(PREFIX_MAP) as Array<
    [NetworkCode, string[]]
  >) {
    if (prefixes.includes(prefix)) return net;
  }
  return null;
}

function networkName(net: NetworkCode | null | undefined): string {
  if (net === "MTN") return "MTN";
  if (net === "TELECEL") return "Telecel";
  if (net === "AIRTELTIGO") return "AirtelTigo";
  return "";
}

function networkCardClass(net: NetworkCode): string {
  if (net === "MTN") return "ncard ncard-mtn";
  if (net === "TELECEL") return "ncard ncard-telecel";
  return "ncard ncard-at";
}

function tabActiveClass(key: NetworkCode, activeNet: NetworkCode): string {
  if (activeNet !== key) return "seg-btn";
  if (key === "MTN") return "seg-btn active-mtn";
  if (key === "TELECEL") return "seg-btn active-telecel";
  return "seg-btn active-at";
}

function formatGhanaCard(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!clean.startsWith("GHA")) return clean;
  const rest = clean.slice(3, 13);
  let out = "GHA";
  if (rest.length > 0) out += "-" + rest.slice(0, 9);
  if (rest.length > 9) out += "-" + rest.slice(9, 10);
  return out;
}

function mapStatusToStage(status: string): "Received" | "Processing" | "Delivered" {
  if (status === "DELIVERED") return "Delivered";
  if (status === "PAID_PROCESSING" || status === "PROCESSING_SUPPLIER") {
    return "Processing";
  }
  return "Received";
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `IDEM-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function SwiftHubStorefront() {
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [categoryTab, setCategoryTab] = useState<CategoryTab>("DATA");
  const [activeNetwork, setActiveNetwork] = useState<NetworkCode>("MTN");
  const [tvProvider, setTvProvider] = useState<string>("ALL");

  // Checkout Bottom Sheet
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [selection, setSelection] = useState<CheckoutSelection | null>(null);
  const [coPhone, setCoPhone] = useState("");
  const [savedCustomerName, setSavedCustomerName] = useState("");
  const [coNameInput, setCoNameInput] = useState("");
  const [menuNameDraft, setMenuNameDraft] = useState("");
  const [menuNameSavedMsg, setMenuNameSavedMsg] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [smartcardNumber, setSmartcardNumber] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"PAYSTACK" | "WALLET">("PAYSTACK");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [coError, setCoError] = useState<string | null>(null);
  const [coSubmitting, setCoSubmitting] = useState(false);
  const [portedOverride, setPortedOverride] = useState(false);
  const [previousSelection, setPreviousSelection] = useState<CheckoutSelection | null>(null);
  const [prefixRedirectNote, setPrefixRedirectNote] = useState<string | null>(null);
  const [coVerifyLoading, setCoVerifyLoading] = useState(false);
  const [coVerifyResult, setCoVerifyResult] = useState<{
    verified: boolean;
    servable: boolean;
    network?: string;
    account_name?: string | null;
    message?: string;
  } | null>(null);

  // Storefront Number Checker
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [verifyInput, setVerifyInput] = useState("");
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<{
    verified: boolean;
    servable: boolean;
    network?: string;
    account_name?: string | null;
    message?: string;
  } | null>(null);
  const [deliverySpeed, setDeliverySpeed] = useState<
    Array<{
      network: "MTN" | "TELECEL" | "AIRTELTIGO";
      label: string;
      avgSeconds: number | null;
      lastSeconds: number | null;
      sampleCount: number;
      status: "ONLINE" | "PAUSED";
      formatted: string;
    }>
  >([]);
  const [showPolicyModal, setShowPolicyModal] = useState(false);

  // AFA Fields
  const [afaName, setAfaName] = useState("");
  const [afaPhone, setAfaPhone] = useState("");
  const [afaCard, setAfaCard] = useState("");
  const [afaDob, setAfaDob] = useState("");
  const [afaTown, setAfaTown] = useState("");
  const [afaOccupation, setAfaOccupation] = useState("");

  // Receipt Drawer
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptOrder, setReceiptOrder] = useState<TrackedOrder | null>(null);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  // Tracker Drawer
  const [trackerOpen, setTrackerOpen] = useState(false);
  const [trackerMode, setTrackerMode] = useState<"reference" | "phone">("reference");
  const [trackerInput, setTrackerInput] = useState("");
  const [trackerEmail, setTrackerEmail] = useState("");
  const [trackerResult, setTrackerResult] = useState<TrackedOrder | null>(null);
  const [trackerList, setTrackerList] = useState<TrackedOrder[]>([]);
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const [trackerLoading, setTrackerLoading] = useState(false);
  const [recentIds, setRecentIds] = useState<string[]>([]);

  // Customer Wallet
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [customerWallet, setCustomerWallet] =
    useState<CustomerWalletProfile | null>(null);
  const [customerWalletTxs, setCustomerWalletTxs] = useState<CustomerWalletTx[]>([]);
  const [confettiDeposit, setConfettiDeposit] = useState<{
    creditedPesewas: number;
    newBalancePesewas: number;
  } | null>(null);

  // Navbar Features: Dark Mode, Announcements, Order Notifications, Hamburger Menu
  const [darkMode, setDarkMode] = useState(false);
  const [announcement, setAnnouncement] = useState<{
    id: string;
    message: string;
    createdAt: string;
  } | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifTab, setNotifTab] = useState<"orders" | "announcements">("orders");
  const [pushSupported, setPushSupported] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNote, setPushNote] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installNote, setInstallNote] = useState<string | null>(null);
  const [heroSlide, setHeroSlide] = useState(0);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  useEffect(() => {
    if (!isPushSupported()) return;
    getExistingPushSubscription().then((sub) => {
      setPushSupported(true);
      setPushEnabled(Boolean(sub));
    });
  }, [notifOpen]);

  useEffect(() => {
    let cancelled = false;
    const loadSpeed = () => {
      fetch("/api/services/delivery-speed")
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { carriers?: typeof deliverySpeed } | null) => {
          if (!cancelled && Array.isArray(data?.carriers)) {
            setDeliverySpeed(data.carriers);
          }
        })
        .catch(() => {});
    };
    loadSpeed();
    const timer = setInterval(loadSpeed, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);
  const [scrollProgress, setScrollProgress] = useState(0);

  const anyOverlayOpen =
    checkoutOpen ||
    showPolicyModal ||
    receiptOpen ||
    trackerOpen ||
    walletModalOpen ||
    Boolean(confettiDeposit) ||
    notifOpen ||
    menuOpen;

  useEffect(() => {
    if (anyOverlayOpen) {
      document.body.style.overflow = "hidden";
      document.documentElement.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
      document.documentElement.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
      document.documentElement.style.overflow = "";
    };
  }, [anyOverlayOpen]);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const scrollable = doc.scrollHeight - doc.clientHeight;
      if (scrollable <= 0) {
        setScrollProgress(0);
        return;
      }
      setScrollProgress(Math.min(1, Math.max(0, window.scrollY / scrollable)));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setHeroSlide((prev) => (prev + 1) % 3);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    fetch("/api/services/catalog")
      .then((r) => (r.ok ? (r.json() as Promise<CatalogResponse>) : null))
      .then((data) => {
        if (!data || !Array.isArray(data.dataPackages)) return;
        setCatalog(data);
        if (data.user?.full_name) {
          try {
            if (!localStorage.getItem("shd_customer_name")) {
              setSavedCustomerName(data.user.full_name);
              setMenuNameDraft(data.user.full_name);
            }
          } catch {
            // ignore
          }
        }
      })
      .catch(() => null);

    Promise.resolve().then(() => {
      try {
        const storedName = localStorage.getItem("shd_customer_name") || "";
        if (storedName) {
          setSavedCustomerName(storedName);
          setMenuNameDraft(storedName);
        }
        const saved = localStorage.getItem(STORAGE_IDS_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as string[];
          if (Array.isArray(parsed)) setRecentIds(parsed);
        }
      } catch {
        // ignore storage errors
      }
    });

    const params = new URLSearchParams(window.location.search);
    const refParam = params.get("ref");
    if (refParam) {
      try {
        localStorage.setItem(REF_STORAGE_KEY, refParam.trim().toUpperCase());
      } catch {
        // ignore
      }
    }

    fetch("/api/announcements/public")
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (d: {
          announcement?: { id: string; message: string; createdAt: string } | null;
        } | null) => {
          if (d?.announcement) setAnnouncement(d.announcement);
        }
      )
      .catch(() => null);

    try {
      const savedTheme = localStorage.getItem("shd_theme");
      if (savedTheme === "dark") {
        document.documentElement.setAttribute("data-theme", "dark");
        Promise.resolve().then(() => setDarkMode(true));
      }
    } catch {
      // ignore
    }

    fetch("/api/wallet/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((wData: { wallet?: CustomerWalletProfile; transactions?: CustomerWalletTx[] } | null) => {
        if (wData?.wallet) {
          setCustomerWallet(wData.wallet);
          setCustomerWalletTxs(wData.transactions || []);
        }
      })
      .catch(() => null);

    const wdepRef = params.get("wdep_ref");
    if (wdepRef) {
      window.history.replaceState({}, "", window.location.pathname);
      fetch("/api/wallet/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: wdepRef }),
      })
        .then((r) => r.json())
        .then(
          (vData: {
            ok?: boolean;
            creditedPesewas?: number;
            newBalancePesewas?: number;
            wallet?: CustomerWalletProfile;
            transactions?: CustomerWalletTx[];
          }) => {
            if (vData.ok && vData.wallet) {
              setCustomerWallet(vData.wallet);
              setCustomerWalletTxs(vData.transactions || []);
              setConfettiDeposit({
                creditedPesewas: vData.creditedPesewas || 0,
                newBalancePesewas: vData.newBalancePesewas || vData.wallet.balance_pesewas,
              });
            }
          }
        )
        .catch(() => null);
      return;
    }

    const paystackRef = params.get("reference") || params.get("trxref");
    if (!paystackRef) return;

    window.history.replaceState({}, "", window.location.pathname);
    let cancelled = false;

    fetch(`/api/orders/verify/${encodeURIComponent(paystackRef)}`)
      .then(async (res) => {
        const data = (await res.json()) as TrackedOrder & { error?: string };
        if (cancelled) return;
        setReceiptOpen(true);
        if (!res.ok) {
          setReceiptError(data.error || "Payment could not be verified.");
        } else {
          setReceiptOrder(data);
          try {
            const existing = JSON.parse(
              localStorage.getItem(STORAGE_IDS_KEY) || "[]"
            ) as string[];
            const next = [data.id, ...existing.filter((x) => x !== data.id)].slice(
              0,
              6
            );
            localStorage.setItem(STORAGE_IDS_KEY, JSON.stringify(next));
            setRecentIds(next);
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setReceiptOpen(true);
          setReceiptError("Network error while confirming payment.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const isAgent = catalog?.priceTier === "AGENT";

  function openSelection(sel: CheckoutSelection) {
    setSelection(sel);
    setCoPhone("");
    setQuantity(1);
    setSmartcardNumber("");
    setPaymentMethod("PAYSTACK");
    setIdempotencyKey(makeIdempotencyKey());
    setCoError(null);
    setPortedOverride(false);
    setPreviousSelection(null);
    setPrefixRedirectNote(null);
    setCoVerifyResult(null);
    setCoVerifyLoading(false);
    setCheckoutOpen(true);
  }

  useEffect(() => {
    if (!checkoutOpen || selection?.serviceType !== "DATA" || coPhone.length !== 10) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setCoVerifyLoading(true);
      try {
        const res = await fetch("/api/verify-phone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phone_number: coPhone,
            network: selection.network || detectNetwork(coPhone) || "MTN",
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          verified?: boolean;
          servable?: boolean;
          network?: string;
          account_name?: string | null;
          message?: string;
        };
        if (!cancelled && res.ok) {
          setCoVerifyResult({
            verified: Boolean(data.verified),
            servable: data.servable !== undefined ? Boolean(data.servable) : Boolean(data.verified),
            network: data.network,
            account_name: data.account_name,
            message: data.message,
          });
        }
      } catch {
        // non-blocking
      } finally {
        if (!cancelled) setCoVerifyLoading(false);
      }
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [checkoutOpen, selection?.serviceType, selection?.network, coPhone]);

  async function handleStorefrontVerify(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = verifyInput.replace(/\D/g, "");
    if (cleaned.length !== 10 || !cleaned.startsWith("0")) {
      setVerifyError("Enter a valid 10-digit Ghana phone number (e.g. 0241234567).");
      setVerifyResult(null);
      return;
    }
    setVerifyLoading(true);
    setVerifyError(null);
    setVerifyResult(null);
    try {
      const detected = detectNetwork(cleaned) || "MTN";
      const res = await fetch("/api/verify-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone_number: cleaned, network: detected }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        verified?: boolean;
        servable?: boolean;
        network?: string;
        account_name?: string | null;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setVerifyError(data.error || "Unable to verify number right now.");
      } else {
        setVerifyResult({
          verified: Boolean(data.verified),
          servable: data.servable !== undefined ? Boolean(data.servable) : Boolean(data.verified),
          network: data.network || detected,
          account_name: data.account_name,
          message: data.message,
        });
      }
    } catch {
      setVerifyError("Network error while checking number.");
    } finally {
      setVerifyLoading(false);
    }
  }

  function handleCoPhoneChange(raw: string) {
    const nextPhone = raw.replace(/\D/g, "").slice(0, 10);
    setCoPhone(nextPhone);

    if (
      !selection ||
      selection.serviceType !== "DATA" ||
      !selection.network ||
      portedOverride ||
      nextPhone.length < 3
    ) {
      return;
    }

    const detected = detectNetwork(nextPhone);
    if (!detected || detected === selection.network) return;

    const currentPkg = catalog?.dataPackages.find(
      (b) => b.bundleCode === selection.bundleCode && b.network === selection.network
    );
    const targetVolume = (
      currentPkg?.volume ||
      selection.name.match(/\d+\s*(?:GB|MB)/i)?.[0] ||
      ""
    )
      .replace(/\s+/g, "")
      .toUpperCase();

    const matchingPkg = targetVolume
      ? catalog?.dataPackages.find(
          (b) =>
            b.network === detected &&
            b.volume.replace(/\s+/g, "").toUpperCase() === targetVolume
        )
      : undefined;

    setCategoryTab("DATA");
    setActiveNetwork(detected);

    if (matchingPkg) {
      const nextPrice = isAgent ? matchingPkg.agentPriceGhs : matchingPkg.priceGhs;
      const nextName = `${matchingPkg.label || networkName(detected)} ${matchingPkg.volume}`;
      setPreviousSelection(selection);
      setSelection({
        serviceType: "DATA",
        bundleCode: matchingPkg.bundleCode,
        network: detected,
        name: nextName,
        unitPriceGhs: nextPrice,
      });
      setPrefixRedirectNote(
        `Prefix ${nextPhone.slice(0, 3)} belongs to ${networkName(detected)} — switched to ${nextName}.`
      );
    } else {
      (document.activeElement as HTMLElement | null)?.blur?.();
      setCheckoutOpen(false);
      setPrefixRedirectNote(
        `Prefix ${nextPhone.slice(0, 3)} belongs to ${networkName(detected)} — redirected to ${networkName(detected)} bundles.`
      );
      setTimeout(() => {
        document
          .getElementById("network-tabs")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
    }
  }

  function openAfaCheckout() {
    const afaPrice = isAgent
      ? catalog?.afa.agentPriceGhs ?? 17.5
      : catalog?.afa.priceGhs ?? 20;
    openSelection({
      serviceType: "AFA",
      bundleCode: catalog?.afa.bundleCode || "MTN-AFA",
      network: "MTN",
      name: "MTN AFA Registration",
      unitPriceGhs: afaPrice,
    });
  }

  async function handleCustomerWalletPay() {
    if (!selection || !customerWallet) return;
    setCoError(null);
    setCoSubmitting(true);
    try {
      let storedRef: string | undefined;
      try {
        storedRef = localStorage.getItem(REF_STORAGE_KEY) || undefined;
      } catch {
        storedRef = undefined;
      }

      const effectiveName = (savedCustomerName || coNameInput).trim();
      if (!effectiveName) {
        setCoError("Please enter your name to continue.");
        return;
      }
      if (!savedCustomerName) {
        setSavedCustomerName(effectiveName);
        setMenuNameDraft(effectiveName);
        try {
          localStorage.setItem("shd_customer_name", effectiveName);
        } catch {
          // ignore
        }
      }

      const payload =
        selection.serviceType === "AFA"
          ? {
              serviceType: "AFA",
              bundleCode: selection.bundleCode,
              network: "MTN",
              recipientPhone: afaPhone,
              customerName: effectiveName,
              customerEmail: catalog?.user?.email || undefined,
              referralCode: storedRef,
              idempotencyKey,
              afaDetails: {
                full_name: afaName,
                id_number: afaCard,
                dob: afaDob,
                town: afaTown,
                occupation: afaOccupation,
              },
            }
          : {
              serviceType: selection.serviceType,
              bundleCode: selection.bundleCode,
              network: selection.network,
              recipientPhone: coPhone || undefined,
              customerName: effectiveName,
              customerEmail: catalog?.user?.email || undefined,
              quantity: selection.serviceType === "CHECKER" ? quantity : 1,
              smartcardNumber:
                selection.serviceType === "SUBSCRIPTION"
                  ? smartcardNumber
                  : undefined,
              referralCode: storedRef,
              idempotencyKey,
            };

      const res = await fetch("/api/wallet/spend", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        orderId?: string;
        order?: TrackedOrder;
        wallet?: CustomerWalletProfile;
        transactions?: CustomerWalletTx[];
        error?: string;
      };

      if (!res.ok || !data.orderId) {
        setCoError(data.error || "Unable to complete wallet payment.");
        return;
      }

      if (data.wallet) setCustomerWallet(data.wallet);
      if (data.transactions) setCustomerWalletTxs(data.transactions);
      const nextIds = [
        data.orderId,
        ...recentIds.filter((x) => x !== data.orderId),
      ].slice(0, 6);
      setRecentIds(nextIds);
      try {
        localStorage.setItem(STORAGE_IDS_KEY, JSON.stringify(nextIds));
      } catch {
        // ignore
      }
      setCheckoutOpen(false);
      if (data.order) {
        setReceiptOrder(data.order);
        setReceiptOpen(true);
      }
    } catch {
      setCoError("Network error while processing wallet payment.");
    } finally {
      setCoSubmitting(false);
    }
  }

  async function submitCheckout() {
    if (!selection || coSubmitting) return;
    setCoError(null);

    if (selection.serviceType === "DATA" || selection.serviceType === "AIRTIME") {
      if (!/^0\d{9}$/.test(coPhone)) {
        setCoError("Please enter a valid 10-digit Ghana phone number (e.g. 0241234567).");
        return;
      }
    }

    const effectiveName = (savedCustomerName || coNameInput).trim();
    if (!effectiveName) {
      setCoError("Please enter your name to continue.");
      return;
    }
    if (!savedCustomerName) {
      setSavedCustomerName(effectiveName);
      setMenuNameDraft(effectiveName);
      try {
        localStorage.setItem("shd_customer_name", effectiveName);
      } catch {
        // ignore
      }
    }

    setCoSubmitting(true);
    try {
      let storedRef: string | undefined;
      try {
        storedRef = localStorage.getItem(REF_STORAGE_KEY) || undefined;
      } catch {
        storedRef = undefined;
      }

      const payload =
        selection.serviceType === "AFA"
          ? {
              serviceType: "AFA",
              bundleCode: selection.bundleCode,
              network: "MTN",
              recipientPhone: afaPhone,
              customerName: effectiveName,
              customerEmail: catalog?.user?.email || undefined,
              paymentMethod,
              referralCode: storedRef,
              idempotencyKey,
              afaDetails: {
                full_name: afaName,
                id_number: afaCard,
                dob: afaDob,
                town: afaTown,
                occupation: afaOccupation,
              },
            }
          : {
              serviceType: selection.serviceType,
              bundleCode: selection.bundleCode,
              network: selection.network,
              recipientPhone: coPhone || undefined,
              customerName: effectiveName,
              customerEmail: catalog?.user?.email || undefined,
              quantity: selection.serviceType === "CHECKER" ? quantity : 1,
              smartcardNumber:
                selection.serviceType === "SUBSCRIPTION"
                  ? smartcardNumber
                  : undefined,
              paymentMethod,
              referralCode: storedRef,
              idempotencyKey,
            };

      const res = await fetch("/api/orders/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        orderId?: string;
        paidWithWallet?: boolean;
        authorization_url?: string;
        error?: string;
      };

      if (!res.ok) {
        setCoError(data.error || "Unable to complete checkout.");
        return;
      }

      if (data.paidWithWallet && data.orderId) {
        setCheckoutOpen(false);
        const verifyRes = await fetch(
          `/api/orders/verify/${encodeURIComponent(data.orderId)}`
        );
        const receipt = (await verifyRes.json()) as TrackedOrder;
        setReceiptOrder(receipt);
        setReceiptOpen(true);
        return;
      }

      if (!data.authorization_url) {
        setCoError("Paystack did not return a checkout URL.");
        return;
      }

      window.location.href = data.authorization_url;
    } catch {
      setCoError("Network error while starting checkout.");
    } finally {
      setCoSubmitting(false);
    }
  }

  async function performTrackerSearch(
    query: string,
    modeOverride?: "reference" | "phone"
  ) {
    const q = query.trim();
    if (!q) return;
    const activeMode = modeOverride ?? trackerMode;
    setTrackerLoading(true);
    setTrackerError(null);
    setTrackerResult(null);
    setTrackerList([]);

    try {
      if (activeMode === "phone") {
        const res = await fetch(
          `/api/orders/track?mode=phone&q=${encodeURIComponent(q)}`
        );
        const data = (await res.json()) as {
          orders?: TrackedOrder[];
          error?: string;
        };
        if (!res.ok) {
          setTrackerError(data.error || "No orders found for this number.");
        } else {
          const orders = data.orders ?? [];
          setTrackerList(orders);
          if (orders.length === 1) {
            setTrackerResult(orders[0]);
          } else if (orders.length === 0) {
            setTrackerError("No orders found for this phone number.");
          }
        }
      } else {
        const qs = trackerEmail.trim()
          ? `?email=${encodeURIComponent(trackerEmail.trim())}`
          : "";
        const res = await fetch(`/api/orders/track/${encodeURIComponent(q)}${qs}`);
        const data = (await res.json()) as TrackedOrder & { error?: string };
        if (!res.ok) {
          setTrackerError(data.error || "Order not found.");
        } else {
          setTrackerResult(data);
        }
      }
    } catch {
      setTrackerError("Failed to look up order.");
    } finally {
      setTrackerLoading(false);
    }
  }

  const allBundles = catalog?.dataPackages || [];
  const filteredBundles = allBundles.filter((b) => b.network === activeNetwork);
  const activeNetworkLock = catalog?.networkLocks?.find(
    (l) => l.network === activeNetwork && l.is_locked
  );
  const activeTabIndex = (["MTN", "TELECEL", "AIRTELTIGO"] as NetworkCode[]).indexOf(
    activeNetwork
  );
  const indicatorClass =
    activeNetwork === "MTN"
      ? "seg-indicator seg-indicator-mtn"
      : activeNetwork === "TELECEL"
      ? "seg-indicator seg-indicator-telecel"
      : "seg-indicator seg-indicator-at";

  const coDetected = detectNetwork(coPhone);
  const afaPrice = isAgent
    ? catalog?.afa.agentPriceGhs ?? 17.5
    : catalog?.afa.priceGhs ?? 20;

  const subtotalGhs = selection
    ? selection.serviceType === "CHECKER"
      ? selection.unitPriceGhs * quantity
      : selection.unitPriceGhs
    : 0;
  const breakdown = calculateCheckoutBreakdown(
    Math.round(subtotalGhs * 100),
    catalog?.paystackFeePercent ?? 1.95,
    paymentMethod
  );

  return (
    <div style={{ minHeight: "100svh", display: "flex", flexDirection: "column" }}>
      {/* Top Bar */}
      <header className="topbar">
        <div className="container topbar-inner">
          <Link href="/" className="brand">
            <Image
              src="/logo.jpg"
              alt="SWIFTHUB DATA"
              width={68}
              height={48}
              className="brand-logo"
              priority
            />
            <span>Swift Hub Data</span>
          </Link>

          <nav className="nav" aria-label="Primary navigation">
            <a href="#bundles" onClick={() => setCategoryTab("DATA")}>
              Bundles
            </a>
            <a href="#afa">AFA Registration</a>
            <Link href="/agent">
              {catalog?.user ? `Agent (${catalog.user.full_name.split(" ")[0]})` : "Agent Portal"}
            </Link>
          </nav>

          <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
            <button
              type="button"
              className="icon-nav-btn"
              onClick={() => setNotifOpen(true)}
              aria-label="Notifications & Announcements"
              title="Notifications & Announcements"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
              </svg>
              {recentIds.length > 0 ? (
                <span className="icon-nav-badge">{recentIds.length}</span>
              ) : (
                announcement && <span className="icon-nav-dot" />
              )}
            </button>

            <button
              type="button"
              className="icon-nav-btn"
              onClick={() => {
                const next = !darkMode;
                setDarkMode(next);
                if (next) {
                  document.documentElement.setAttribute("data-theme", "dark");
                  try {
                    localStorage.setItem("shd_theme", "dark");
                  } catch {
                    // ignore
                  }
                } else {
                  document.documentElement.removeAttribute("data-theme");
                  try {
                    localStorage.setItem("shd_theme", "light");
                  } catch {
                    // ignore
                  }
                }
              }}
              aria-label="Toggle Dark Mode"
              title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              {darkMode ? (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2" />
                  <path d="M12 20v2" />
                  <path d="m4.93 4.93 1.41 1.41" />
                  <path d="m17.66 17.66 1.41 1.41" />
                  <path d="M2 12h2" />
                  <path d="M20 12h2" />
                  <path d="m6.34 17.66-1.41 1.41" />
                  <path d="m19.07 4.93-1.41 1.41" />
                </svg>
              ) : (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                </svg>
              )}
            </button>

            <button
              type="button"
              className="icon-nav-btn"
              onClick={() => setMenuOpen(true)}
              aria-label="Open Navigation Menu"
              title="Menu"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="4" x2="20" y1="6" y2="6" />
                <line x1="4" x2="20" y1="12" y2="12" />
                <line x1="4" x2="20" y1="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>
        <div className="scroll-progress-track" aria-hidden="true">
          <div
            className="scroll-progress-bar"
            style={{ transform: `scaleX(${scrollProgress})` }}
          />
        </div>
      </header>

      <main style={{ flex: 1 }}>
        {/* Hero Carousel Banner */}
        <section className="intro" aria-label="Featured highlights">
          <div className="container">
            <div className="hero-banner-shell">
              <div
                style={{
                  display: "flex",
                  transform: `translateX(-${heroSlide * 100}%)`,
                  transition: "transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              >
                {[
                  {
                    src: "/carousel-instant.jpg",
                    alt: "Buy Data & Airtime Instantly — Fast. Secure. Affordable.",
                    badge: "Instant Delivery",
                    title: "90-Day Data & Airtime, Delivered Fast",
                    desc: "Checkout MTN, Telecel & AirtelTigo bundles in seconds with 1-tap Wallet or MoMo.",
                    href: "#bundles",
                    cta: "Buy Data Now →",
                    onClick: undefined as (() => void) | undefined,
                  },
                  {
                    src: "/carousel-agent.jpg",
                    alt: "Become an Agent — Sell Data, Airtime & Mobile Money",
                    badge: "Agent Program",
                    title: "Become an Agent & Earn Daily",
                    desc: "Access wholesale reseller rates, your own branded storefront link & MoMo payouts.",
                    href: "/agent",
                    cta: "Register as Agent →",
                    onClick: undefined as (() => void) | undefined,
                  },
                  {
                    src: "/carousel-checkers.jpg",
                    alt: "Checkers & TV — WAEC & BECE Result Checkers and TV Subscriptions",
                    badge: "Digital Services",
                    title: "WAEC, BECE Checkers & TV Subs",
                    desc: "Get instant result checker PINs plus DStv, GOtv & StarTimes renewals anytime.",
                    href: "#bundles",
                    cta: "Checkers & TV →",
                    onClick: () => setCategoryTab("CHECKER"),
                  },
                ].map((slide, idx) => (
                  <div key={slide.src} className="hero-banner-slide">
                    <div className="hero-banner-copy">
                      <span className="hero-banner-kicker">{slide.badge}</span>
                      <h2 className="hero-banner-title">{slide.title}</h2>
                      <p className="hero-banner-desc">{slide.desc}</p>
                      <div>
                        {slide.href === "/agent" ? (
                          <Link
                            href="/agent"
                            className="btn btn-sm whitespace-nowrap"
                            style={{
                              background: "#FFCC00",
                              color: "#0F172A",
                              border: "1px solid #EAB308",
                              fontWeight: 700,
                            }}
                          >
                            {slide.cta}
                          </Link>
                        ) : (
                          <a
                            href={slide.href}
                            onClick={slide.onClick}
                            className="btn btn-sm whitespace-nowrap"
                            style={{
                              background: "#FFCC00",
                              color: "#0F172A",
                              border: "1px solid #EAB308",
                              fontWeight: 700,
                            }}
                          >
                            {slide.cta}
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="hero-banner-media">
                      <Image
                        src={slide.src}
                        alt={slide.alt}
                        width={1200}
                        height={800}
                        priority={idx === 0}
                        className="hero-banner-img"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Compact Slide Indicator Dots */}
            <div
              className="hero-dots"
              role="tablist"
              aria-label="Banner slides"
              style={{
                justifyContent: "center",
                marginTop: "10px",
                paddingBottom: "8px",
              }}
            >
              {[0, 1, 2].map((idx) => (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={heroSlide === idx}
                  aria-label={`Slide ${idx + 1}`}
                  className={`hero-dot ${heroSlide === idx ? "active" : ""}`}
                  onClick={() => setHeroSlide(idx)}
                />
              ))}
            </div>
          </div>
        </section>

        {/* Quick Actions Strip */}
        <section className="quick-strip" aria-label="Quick actions">
          <div className="container">
            <div className="quick-grid">
              <button
                type="button"
                className="quick-tile"
                onClick={() => setTrackerOpen(true)}
              >
                <span className="quick-icon quick-icon-blue">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="11" cy="11" r="8" />
                    <path d="m21 21-4.3-4.3" />
                  </svg>
                </span>
                <span style={{ minWidth: 0 }}>
                  <span className="quick-title">Track Order</span>
                  <span className="quick-sub">
                    {recentIds.length > 0 ? `${recentIds.length} saved` : "Status lookup"}
                  </span>
                </span>
              </button>

              <Link href="/agent" className="quick-tile">
                <span className="quick-icon quick-icon-yellow">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M20 12v10H4V12" />
                    <path d="M2 7h20v5H2z" />
                    <path d="M12 22V7" />
                    <path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z" />
                    <path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z" />
                  </svg>
                </span>
                <span style={{ minWidth: 0 }}>
                  <span className="quick-title">Earn Free Data</span>
                  <span className="quick-sub">Referral rewards</span>
                </span>
              </Link>

              <button
                type="button"
                className="quick-tile"
                onClick={() => setWalletModalOpen(true)}
              >
                <span className="quick-icon quick-icon-dark">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="2" y="5" width="20" height="14" rx="2" />
                    <path d="M16 12h4" />
                  </svg>
                </span>
                <span style={{ minWidth: 0 }}>
                  <span className="quick-title">Customer Wallet</span>
                  <span
                    className="quick-sub"
                    style={{ fontVariantNumeric: "tabular-nums slashed-zero" }}
                  >
                    {customerWallet
                      ? `GHS ${(customerWallet.balance_pesewas / 100).toFixed(2)}`
                      : "1-tap instant pay"}
                  </span>
                </span>
              </button>

              <button
                type="button"
                className="quick-tile"
                onClick={() => {
                  setVerifyError(null);
                  setVerifyResult(null);
                  setVerifyModalOpen(true);
                }}
              >
                <span className="quick-icon quick-icon-green">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                </span>
                <span style={{ minWidth: 0 }}>
                  <span className="quick-title">Verify Number</span>
                  <span className="quick-sub">Check if verified</span>
                </span>
              </button>
            </div>

            {/* Live Delivery Speed Strip */}
            {deliverySpeed.length > 0 && (
              <div
                style={{
                  marginTop: "10px",
                  padding: "8px 12px",
                  borderRadius: "10px",
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                  flexWrap: "wrap",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "0.74rem",
                    fontWeight: 700,
                    color: "var(--ink)",
                    whiteSpace: "nowrap",
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: "7px",
                      height: "7px",
                      borderRadius: "999px",
                      background: "#10b981",
                      boxShadow: "0 0 0 3px rgba(16, 185, 129, 0.18)",
                    }}
                  />
                  Delivery Speed
                </span>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    flexWrap: "wrap",
                  }}
                >
                  {deliverySpeed.map((c) => {
                    const dotColor =
                      c.status === "PAUSED"
                        ? "#ef4444"
                        : c.network === "MTN"
                        ? "#eab308"
                        : c.network === "TELECEL"
                        ? "#ef4444"
                        : "#2563eb";
                    const titleText =
                      c.sampleCount > 0
                        ? `Avg of last ${c.sampleCount} delivered orders${c.lastSeconds ? ` · Last: ${c.lastSeconds}s` : ""}`
                        : "Live status";
                    return (
                      <span
                        key={c.network}
                        title={titleText}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                          padding: "3px 8px",
                          borderRadius: "999px",
                          background: "var(--bg)",
                          border: "1px solid var(--border)",
                          fontSize: "0.72rem",
                          fontWeight: 600,
                          color: "var(--ink)",
                          whiteSpace: "nowrap",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: "6px",
                            height: "6px",
                            borderRadius: "999px",
                            background: dotColor,
                            flexShrink: 0,
                          }}
                        />
                        <span>{c.label}:</span>
                        <span style={{ color: c.status === "PAUSED" ? "#b91c1c" : "var(--muted)", fontWeight: 700 }}>
                          {c.formatted}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Catalog */}
        <section id="bundles" className="catalog-section">
          <div className="container">
            {/* Service Switcher */}
            <div className="service-bar" role="tablist" aria-label="Product categories">
              {(
                [
                  { key: "DATA", label: "Data" },
                  { key: "AFA", label: "AFA" },
                  { key: "CHECKER", label: "Checkers" },
                  { key: "SUBSCRIPTION", label: "TV" },
                ] as Array<{ key: CategoryTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={categoryTab === tab.key}
                  className={`service-tab ${categoryTab === tab.key ? "active" : ""}`}
                  onClick={() => setCategoryTab(tab.key)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {categoryTab === "DATA" && (
              <>
                <div id="network-tabs" className="filter-bar" style={{ scrollMarginTop: "80px" }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 700 }}>
                      90-Day Data Bundles
                    </h2>
                    <p style={{ margin: "2px 0 0", fontSize: "0.875rem", color: "var(--muted)" }}>
                      {isAgent
                        ? "Showing discounted Agent reseller rates."
                        : "Select a network and package to pay."}
                    </p>
                  </div>

                  <div role="tablist" aria-label="Filter by network" className="segmented">
                    <span
                      aria-hidden="true"
                      className={indicatorClass}
                      style={{ transform: `translateX(${activeTabIndex * 100}%)` }}
                    />
                    {(
                      [
                        { key: "MTN", label: "MTN" },
                        { key: "TELECEL", label: "Telecel" },
                        { key: "AIRTELTIGO", label: "AirtelTigo" },
                      ] as Array<{ key: NetworkCode; label: string }>
                    ).map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        role="tab"
                        aria-selected={activeNetwork === t.key}
                        className={tabActiveClass(t.key, activeNetwork)}
                        onClick={() => setActiveNetwork(t.key)}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {activeNetworkLock && (
                  <div className="alert-warn" style={{ marginBottom: "16px" }}>
                    <strong>Maintenance Lock:</strong>{" "}
                    {activeNetworkLock.maintenance_message ||
                      `${networkName(activeNetwork)} is temporarily locked for maintenance.`}
                  </div>
                )}

                {prefixRedirectNote && !checkoutOpen && (
                  <div
                    className="alert-warn"
                    style={{
                      marginBottom: "14px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "10px",
                    }}
                  >
                    <span>{prefixRedirectNote}</span>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm whitespace-nowrap"
                      onClick={() => setPrefixRedirectNote(null)}
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                <div key={activeNetwork} className="bundle-grid">
                  {filteredBundles.map((b) => {
                    const displayPrice = isAgent ? b.agentPriceGhs : b.priceGhs;
                    return (
                      <div
                        key={b.code}
                        className={`${networkCardClass(b.network)}${
                          checkoutOpen && selection?.bundleCode === b.bundleCode
                            ? " ncard-selected"
                            : ""
                        }`}
                        style={
                          activeNetworkLock
                            ? { opacity: 0.55, pointerEvents: "none" }
                            : undefined
                        }
                        onClick={() =>
                          !activeNetworkLock &&
                          openSelection({
                            serviceType: "DATA",
                            bundleCode: b.bundleCode,
                            network: b.network,
                            name: `${b.label || networkName(b.network)} ${b.volume}`,
                            unitPriceGhs: displayPrice,
                          })
                        }
                      >
                        <div className="ncard-body">
                          <div className="ncard-top">
                            <span className="ncard-pill">
                              <span className="ncard-dot" />
                              {b.label || networkName(b.network)}
                            </span>
                            <span className="ncard-validity">{b.validity}</span>
                          </div>

                          <div className="ncard-mid">
                            <p className="ncard-size mono">{b.volume}</p>
                          </div>
                        </div>

                        <div className="ncard-footer">
                          <div>
                            <p className="ncard-price-label">Price</p>
                            <p className="ncard-price mono">
                              <span className="ncard-cur">GHS</span>
                              {displayPrice.toFixed(2)}
                            </p>
                          </div>

                          <button
                            type="button"
                            className="ncard-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              openSelection({
                                serviceType: "DATA",
                                bundleCode: b.bundleCode,
                                network: b.network,
                                name: `${b.label || networkName(b.network)} ${b.volume}`,
                                unitPriceGhs: displayPrice,
                              });
                            }}
                          >
                            Buy
                            <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                              <path
                                fillRule="evenodd"
                                d="M3 10a.75.75 0 01.75-.75h10.638L10.23 5.29a.75.75 0 111.04-1.08l5.5 5.25a.75.75 0 010 1.08l-5.5 5.25a.75.75 0 11-1.04-1.08l4.158-3.96H3.75A.75.75 0 013 10z"
                                clipRule="evenodd"
                              />
                            </svg>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {categoryTab === "AFA" && (
              <div className="afa-panel" style={{ marginTop: 0 }}>
                <div style={{ maxWidth: "560px" }}>
                  <h2 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 700 }}>
                    MTN AFA Registration
                  </h2>
                  <p style={{ margin: "6px 0 0", fontSize: "0.9rem", color: "var(--muted)" }}>
                    Register your MTN SIM with your Ghana Card details for discounted
                    call rates and affordable data packages.
                  </p>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                  <span className="mono" style={{ fontSize: "1.25rem", fontWeight: 700 }}>
                    GHS {afaPrice.toFixed(2)}
                  </span>
                  <button type="button" className="btn btn-dark" onClick={openAfaCheckout}>
                    Register
                  </button>
                </div>
              </div>
            )}

            {categoryTab === "CHECKER" && (
              <div className="service-grid">
                {(catalog?.checkers || []).map((chk) => {
                  const displayPrice = isAgent ? chk.agentPriceGhs : chk.priceGhs;
                  return (
                    <div
                      key={chk.code}
                      className="ncard ncard-mtn ncard-checker"
                      onClick={() =>
                        openSelection({
                          serviceType: "CHECKER",
                          bundleCode: chk.code,
                          name: chk.name,
                          unitPriceGhs: displayPrice,
                        })
                      }
                    >
                      <div className="ncard-body">
                        <div className="ncard-top">
                          <span className="ncard-pill">
                            <span className="ncard-dot" />
                            {chk.code}
                          </span>
                          <span className="ncard-validity">Instant PIN</span>
                        </div>
                        <div>
                          <h3 className="service-card-title">{chk.name}</h3>
                          <p className="service-card-desc">{chk.description}</p>
                        </div>
                      </div>

                      <div className="ncard-footer">
                        <div>
                          <p className="ncard-price-label">Price</p>
                          <p className="ncard-price mono">
                            <span className="ncard-cur">GHS</span>
                            {displayPrice.toFixed(2)}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="ncard-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            openSelection({
                              serviceType: "CHECKER",
                              bundleCode: chk.code,
                              name: chk.name,
                              unitPriceGhs: displayPrice,
                            });
                          }}
                        >
                          Buy Checker
                          <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                            <path
                              fillRule="evenodd"
                              d="M3 10a.75.75 0 01.75-.75h10.638L10.23 5.29a.75.75 0 111.04-1.08l5.5 5.25a.75.75 0 010 1.08l-5.5 5.25a.75.75 0 11-1.04-1.08l4.158-3.96H3.75A.75.75 0 013 10z"
                              clipRule="evenodd"
                            />
                          </svg>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {categoryTab === "SUBSCRIPTION" && (() => {
              const allSubs = catalog?.subscriptions || [];
              const preferredOrder = ["DStv", "GOtv", "StarTimes"];
              const providerSet = Array.from(
                new Set([
                  ...preferredOrder.filter((p) =>
                    allSubs.some((s) => s.provider.toLowerCase() === p.toLowerCase())
                  ),
                  ...allSubs.map((s) => s.provider),
                ])
              );
              const visibleProviders =
                tvProvider === "ALL"
                  ? providerSet
                  : providerSet.filter(
                      (p) => p.toLowerCase() === tvProvider.toLowerCase()
                    );

              const getTone = (provider: string) => {
                const k = provider.toLowerCase();
                if (k.includes("gotv")) return { card: "ncard-telecel", dot: "#e60000" };
                if (k.includes("startimes")) return { card: "ncard-mtn", dot: "#eab308" };
                return { card: "ncard-at", dot: "#0057b8" };
              };

              return (
                <div style={{ display: "grid", gap: "18px" }}>
                  <div className="alert-warn" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                    <span>
                      <strong>Out of Stock:</strong> TV subscriptions (DStv, GOtv &amp; StarTimes) are temporarily unavailable. Please check back shortly.
                    </span>
                  </div>
                  {/* TV Provider Selector */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(128px, 1fr))",
                      gap: "8px",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setTvProvider("ALL")}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        width: "100%",
                        padding: "9px 12px",
                        borderRadius: "10px",
                        border:
                          tvProvider === "ALL"
                            ? "1.5px solid var(--navy)"
                            : "1px solid var(--border)",
                        background: tvProvider === "ALL" ? "var(--navy)" : "var(--surface)",
                        color: tvProvider === "ALL" ? "#ffffff" : "var(--ink)",
                        fontSize: "0.8125rem",
                        fontWeight: 700,
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                        transition: "background 0.15s ease, color 0.15s ease",
                      }}
                    >
                      All Providers ({allSubs.length})
                    </button>
                    {providerSet.map((provider) => {
                      const count = allSubs.filter(
                        (s) => s.provider.toLowerCase() === provider.toLowerCase()
                      ).length;
                      const active = tvProvider.toLowerCase() === provider.toLowerCase();
                      const tone = getTone(provider);
                      return (
                        <button
                          key={provider}
                          type="button"
                          onClick={() => setTvProvider(provider)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: "100%",
                            gap: "7px",
                            padding: "9px 12px",
                            borderRadius: "10px",
                            border: active
                              ? "1.5px solid var(--navy)"
                              : "1px solid var(--border)",
                            background: active ? "var(--navy)" : "var(--surface)",
                            color: active ? "#ffffff" : "var(--ink)",
                            fontSize: "0.8125rem",
                            fontWeight: 700,
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                            transition: "background 0.15s ease, color 0.15s ease",
                          }}
                        >
                          <span
                            aria-hidden="true"
                            style={{
                              width: "8px",
                              height: "8px",
                              borderRadius: "999px",
                              background: tone.dot,
                              flexShrink: 0,
                            }}
                          />
                          {provider} ({count})
                        </button>
                      );
                    })}
                  </div>

                  {/* Grouped Provider Packages */}
                  {visibleProviders.map((provider) => {
                    const groupSubs = allSubs.filter(
                      (s) => s.provider.toLowerCase() === provider.toLowerCase()
                    );
                    const tone = getTone(provider);
                    return (
                      <div key={provider} style={{ display: "grid", gap: "10px" }}>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "10px",
                            paddingBottom: "4px",
                            borderBottom: "1px solid var(--border)",
                          }}
                        >
                          <div
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "8px",
                            }}
                          >
                            <span
                              aria-hidden="true"
                              style={{
                                width: "10px",
                                height: "10px",
                                borderRadius: "999px",
                                background: tone.dot,
                              }}
                            />
                            <h3
                              style={{
                                margin: 0,
                                fontSize: "1rem",
                                fontWeight: 800,
                                color: "var(--ink)",
                              }}
                            >
                              {provider} Packages
                            </h3>
                          </div>
                          <span
                            style={{
                              fontSize: "0.75rem",
                              fontWeight: 600,
                              color: "var(--muted)",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {groupSubs.length}{" "}
                            {groupSubs.length === 1 ? "plan" : "plans"}
                          </span>
                        </div>

                        <div className="service-grid">
                          {groupSubs.map((sub) => {
                            const displayPrice = isAgent
                              ? sub.agentPriceGhs
                              : sub.priceGhs;
                            return (
                              <div
                                key={sub.id}
                                className={`ncard ${tone.card}`}
                                aria-disabled="true"
                                style={{ opacity: 0.72, cursor: "not-allowed" }}
                              >
                                <div className="ncard-body">
                                  <div className="ncard-top">
                                    <span className="ncard-pill">
                                      <span className="ncard-dot" />
                                      {sub.provider}
                                    </span>
                                    <span
                                      className="ncard-validity"
                                      style={{
                                        background: "#FEE2E2",
                                        color: "#991B1B",
                                        borderColor: "#FECACA",
                                      }}
                                    >
                                      Out of Stock
                                    </span>
                                  </div>
                                  <div>
                                    <h4 className="service-card-title">{sub.name}</h4>
                                    <p className="service-card-desc">
                                      {sub.description}
                                    </p>
                                  </div>
                                </div>

                                <div className="ncard-footer">
                                  <div>
                                    <p className="ncard-price-label">Price</p>
                                    <p className="ncard-price mono">
                                      <span className="ncard-cur">GHS</span>
                                      {displayPrice.toFixed(2)}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    className="ncard-btn"
                                    disabled
                                    style={{
                                      background: "#E2E8F0",
                                      color: "#64748B",
                                      cursor: "not-allowed",
                                    }}
                                  >
                                    Out of Stock
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            {/* Notice / Docs Card: TV Guide on TV tab, Checker Guide on Checkers tab, Before You Order otherwise */}
            {categoryTab === "SUBSCRIPTION" ? (
              <section className="notice-card" aria-label="How to renew and redeem TV subscriptions">
                <div className="notice-head">
                  <div className="notice-title-wrap">
                    <span className="notice-icon" aria-hidden="true">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="2" y="7" width="20" height="15" rx="2" ry="2" />
                        <polyline points="17 2 12 7 7 2" />
                      </svg>
                    </span>
                    <div>
                      <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700 }}>
                        How to Renew &amp; Redeem TV Subscriptions
                      </h2>
                      <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--muted)" }}>
                        Quick guide for DStv, GOtv &amp; StarTimes activations
                      </p>
                    </div>
                  </div>
                  <span className="notice-pill">TV Guide</span>
                </div>

                <ul className="notice-list">
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">1</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Find Your Smartcard / IUC Number:</strong>{" "}
                      Check the label under your decoder, press <span className="mono">INFO</span> on
                      your remote, or dial <span className="mono">*759#</span> (DStv / GOtv).
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">2</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Select Provider &amp; Bouquet:</strong>{" "}
                      Filter by <strong>DStv</strong>, <strong>GOtv</strong>, or{" "}
                      <strong>StarTimes</strong> above and tap the package you want to renew.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">3</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Verify Card Number Before Paying:</strong>{" "}
                      Enter your exact Smartcard / IUC digits with no spaces and a reachable phone
                      number for confirmation.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">4</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Keep Decoder Powered On:</strong>{" "}
                      Leave your decoder switched <strong>ON</strong> after payment so the signal
                      activates automatically within 1–5 minutes.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">5</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Clearing E16 / E30 Errors:</strong>{" "}
                      If channels remain scrambled after renewal, keep the decoder tuned to a paid
                      channel for 5–10 minutes or send a reset via MyDStv / MyGOtv or support.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">6</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Live Renewal Tracking:</strong>{" "}
                      Track your subscription status anytime in <strong>Track Order</strong> using
                      your <span className="mono">SHD-...</span> reference or phone number.
                    </span>
                  </li>
                </ul>
              </section>
            ) : categoryTab === "CHECKER" ? (
              <section className="notice-card" aria-label="How to redeem WAEC and BECE result checkers">
                <div className="notice-head">
                  <div className="notice-title-wrap">
                    <span className="notice-icon" aria-hidden="true">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                        <line x1="16" y1="13" x2="8" y2="13" />
                        <line x1="16" y1="17" x2="8" y2="17" />
                      </svg>
                    </span>
                    <div>
                      <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700 }}>
                        How to Redeem WAEC &amp; BECE Checkers
                      </h2>
                      <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--muted)" }}>
                        Step-by-step guide to check your results online
                      </p>
                    </div>
                  </div>
                  <span className="notice-pill">Checker Guide</span>
                </div>

                <ul className="notice-list">
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">1</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Get Your Instant Serial &amp; PIN:</strong>{" "}
                      After payment, your <strong>Serial Number</strong> and <strong>PIN</strong>{" "}
                      appear immediately on screen and on your receipt.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">2</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Open the Official WAEC Portal:</strong>{" "}
                      Visit <span className="mono">ghana.waecdirect.org</span> for WASSCE / NOVDEC,
                      or <span className="mono">eresults.waecgh.org</span> for BECE results.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">3</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Enter Your Exam Details:</strong>{" "}
                      Type your <strong>Index Number</strong>, choose your{" "}
                      <strong>Examination Type</strong>, and select the <strong>Exam Year</strong>.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">4</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Input Serial Number &amp; PIN:</strong>{" "}
                      Enter the Serial Number and PIN exactly as shown on your Swift Hub receipt
                      without extra spaces.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">5</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>View &amp; Print Your Slip:</strong>{" "}
                      Click <strong>Submit</strong> to view or print your result slip. Each PIN is
                      locked to one Index Number and supports multiple checks.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">6</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Retrieve PIN Anytime:</strong>{" "}
                      Misplaced your code? Open <strong>Track Order</strong> and search with your{" "}
                      <span className="mono">SHD-...</span> order reference to view it again.
                    </span>
                  </li>
                </ul>
              </section>
            ) : categoryTab === "AFA" ? (
              <section className="notice-card" aria-label="How MTN AFA registration works">
                <div className="notice-head">
                  <div className="notice-title-wrap">
                    <span className="notice-icon" aria-hidden="true">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="4" width="18" height="16" rx="2" />
                        <circle cx="9" cy="10" r="2" />
                        <path d="M15 8h2" />
                        <path d="M15 12h2" />
                        <path d="M7 16h10" />
                      </svg>
                    </span>
                    <div>
                      <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700 }}>
                        How MTN AFA Registration Works
                      </h2>
                      <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--muted)" }}>
                        Requirements, activation time &amp; how to use AFA
                      </p>
                    </div>
                  </div>
                  <span className="notice-pill">AFA Guide</span>
                </div>

                <ul className="notice-list">
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">1</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>What You Need:</strong>{" "}
                      An active <strong>MTN Ghana SIM</strong> (registered in your name) and a
                      valid <strong>Ghana Card</strong> (<span className="mono">GHA-XXXXXXXXX-X</span>),
                      plus your full name, date of birth, town, and occupation.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">2</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Submit Exact Details:</strong>{" "}
                      Click <strong>Register for AFA</strong> above and enter your Ghana Card
                      details and MTN number accurately before completing payment.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">3</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Processing Time:</strong>{" "}
                      Registrations are processed during working hours (typically{" "}
                      <strong>10 mins – 24 hrs</strong>). Late-evening submissions complete the
                      next business morning.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">4</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Confirm Activation:</strong>{" "}
                      Once approved, you will receive an MTN confirmation SMS—or dial{" "}
                      <span className="mono">*1848#</span> on your MTN line to check your AFA menu.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">5</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>AFA Benefits:</strong>{" "}
                      Enjoy discounted MTN-to-MTN call rates and affordable community voice &amp;
                      data packages directly via <span className="mono">*1848#</span>.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">6</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Track Registration Anytime:</strong>{" "}
                      Check live approval status in <strong>Track Order</strong> using your{" "}
                      <span className="mono">SHD-...</span> order reference or phone number.
                    </span>
                  </li>
                </ul>
              </section>
            ) : (
              <section className="notice-card" aria-label="Before you order">
                <div className="notice-head">
                  <div className="notice-title-wrap">
                    <span className="notice-icon" aria-hidden="true">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                        <path d="M12 8v4" />
                        <path d="M12 16h.01" />
                      </svg>
                    </span>
                    <div>
                      <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700 }}>
                        Before You Order
                      </h2>
                      <p style={{ margin: "2px 0 0", fontSize: "0.8125rem", color: "var(--muted)" }}>
                        Quick guidelines for smooth delivery
                      </p>
                    </div>
                  </div>
                  <span className="notice-pill">Must Read</span>
                </div>

                <ul className="notice-list">
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">✓</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>90-Day Validity:</strong> All
                      mobile data packages remain valid for 90 days and start dispatching
                      right after payment confirmation.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">✓</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Clear Loan Balances:</strong>{" "}
                      Confirm the recipient SIM has no unpaid airtime or data loan before
                      checkout.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">✓</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Standard SIMs Only:</strong>{" "}
                      Bundles are not compatible with Turbonet, Broadband router SIMs, or
                      EVD/Merchant lines.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">✓</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Avoid Duplicate Orders:</strong>{" "}
                      Allow an in-progress order on a phone number to complete before
                      placing another for that same number.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">✓</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Check Number &amp; Network:</strong>{" "}
                      Verify all 10 digits (including ported numbers) before paying.
                      Completed deliveries to a wrong number cannot be reversed.
                    </span>
                  </li>
                  <li className="notice-item">
                    <span className="notice-check" aria-hidden="true">✓</span>
                    <span>
                      <strong style={{ color: "var(--ink)" }}>Live Tracking:</strong>{" "}
                      Peak network traffic can occasionally add a few minutes—track any
                      order anytime with your <span className="mono">SHD-...</span> ID.
                    </span>
                  </li>
                </ul>
              </section>
            )}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="footer">
        <div className="container">
          <div className="footer-grid">
            <div>
              <div className="brand" style={{ color: "#ffffff", marginBottom: "10px" }}>
                <Image
                  src="/logo.jpg"
                  alt="SWIFTHUB DATA"
                  width={48}
                  height={34}
                  className="brand-logo"
                />
                <span>SWIFTHUB DATA</span>
              </div>
              <p className="footer-desc">
                90-day MTN, Telecel, and AirtelTigo data bundles, result
                checkers, TV subscriptions, and MTN AFA registration in Ghana.
              </p>
            </div>

            <div>
              <h3 className="footer-heading">Services</h3>
              <ul className="footer-list">
                <li>
                  <a
                    href="#bundles"
                    className="footer-link"
                    onClick={() => {
                      setCategoryTab("DATA");
                      setActiveNetwork("MTN");
                    }}
                  >
                    MTN 90-Day Bundles
                  </a>
                </li>
                <li>
                  <a
                    href="#bundles"
                    className="footer-link"
                    onClick={() => {
                      setCategoryTab("DATA");
                      setActiveNetwork("TELECEL");
                    }}
                  >
                    Telecel 90-Day Bundles
                  </a>
                </li>
                <li>
                  <a
                    href="#bundles"
                    className="footer-link"
                    onClick={() => setCategoryTab("AFA")}
                  >
                    MTN AFA Registration
                  </a>
                </li>
                <li>
                  <a
                    href="#bundles"
                    className="footer-link"
                    onClick={() => setCategoryTab("CHECKER")}
                  >
                    WAEC / BECE Checkers
                  </a>
                </li>
                <li>
                  <a
                    href="#bundles"
                    className="footer-link"
                    onClick={() => setCategoryTab("SUBSCRIPTION")}
                  >
                    TV Subscriptions (DStv / GOtv)
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="footer-heading">Support</h3>
              <ul className="footer-list">
                <li>
                  <a
                    href="https://wa.me/233246309543"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="footer-link mono"
                  >
                    WhatsApp: 0246309543
                  </a>
                </li>
                <li>
                  <a
                    href="https://wa.me/233246947549"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="footer-link mono"
                  >
                    WhatsApp: 0246947549
                  </a>
                </li>
                <li>
                  <a href="mailto:support@swifthubdata.com" className="footer-link">
                    support@swifthubdata.com
                  </a>
                </li>
                <li style={{ color: "#94a3b8" }}>
                  {catalog?.supportHours || "Daily: 7:00 AM – 10:00 PM GMT"}
                </li>
              </ul>
            </div>

            <div>
              <h3 className="footer-heading">Portals</h3>
              <ul className="footer-list">
                <li>
                  <Link href="/agent" className="footer-link">
                    Agent / Reseller Portal →
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    className="footer-link"
                    onClick={() => setTrackerOpen(true)}
                  >
                    Track Order
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="footer-link"
                    onClick={() => setWalletModalOpen(true)}
                  >
                    Customer Wallet →
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} SWIFTHUB DATA. All rights reserved.</span>
            <div style={{ display: "flex", gap: "18px", flexWrap: "wrap" }}>
              <Link href="/refund-policy" className="footer-link">
                Refund &amp; Wrong-Number Policy
              </Link>
              <Link href="/terms" className="footer-link">
                Terms of Service
              </Link>
              <Link href="/privacy" className="footer-link">
                Privacy Policy
              </Link>
            </div>
          </div>
        </div>
      </footer>

      {/* Slide-Up Bottom-Sheet Checkout Modal */}
      {checkoutOpen && selection && (
        <div className="drawer-root checkout-drawer-root" role="dialog" aria-modal="true">
          <div className="drawer-backdrop" onClick={() => setCheckoutOpen(false)} />
          <div className="drawer-panel checkout-drawer-panel">
            <div className="drawer-header">
              <div>
                <div style={{ fontSize: "0.75rem", color: "var(--muted)", fontWeight: 600 }}>
                  {selection.serviceType} · {isAgent ? "Agent Tier" : "Retail Tier"}
                </div>
                <h3 style={{ margin: 0, fontSize: "1.125rem", fontWeight: 700 }}>
                  {selection.name}
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setCheckoutOpen(false)}
              >
                Close
              </button>
            </div>

            <div className="drawer-body">
              {/* Fee Breakdown */}
              <div
                style={{
                  padding: "14px",
                  borderRadius: "10px",
                  background: "var(--bg)",
                  border: "1px solid var(--border)",
                  display: "grid",
                  gap: "6px",
                  fontSize: "0.875rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--muted)" }}>Subtotal</span>
                  <span className="mono">GHS {(breakdown.subtotalPesewas / 100).toFixed(2)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--muted)" }}>
                    Paystack Fee ({breakdown.feePercent}%)
                  </span>
                  <span className="mono">GHS {(breakdown.feePesewas / 100).toFixed(2)}</span>
                </div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    paddingTop: "6px",
                    borderTop: "1px solid var(--border)",
                    fontWeight: 700,
                    fontSize: "1rem",
                  }}
                >
                  <span>Total</span>
                  <span className="mono">GHS {(breakdown.totalPesewas / 100).toFixed(2)}</span>
                </div>
              </div>

              <div style={{ display: "grid", gap: "12px" }}>
                {selection.serviceType === "CHECKER" && (
                  <div>
                    <label htmlFor="chk-qty" className="field-label">Quantity (1–10)</label>
                    <input
                      id="chk-qty"
                      type="number"
                      min={1}
                      max={10}
                      className="input mono"
                      value={quantity}
                      onChange={(e) =>
                        setQuantity(Math.min(10, Math.max(1, Number(e.target.value) || 1)))
                      }
                    />
                  </div>
                )}

                {selection.serviceType === "SUBSCRIPTION" && (
                  <div>
                    <label htmlFor="tv-iuc" className="field-label">
                      Smartcard / IUC Number
                    </label>
                    <input
                      id="tv-iuc"
                      className="input mono"
                      placeholder="Enter decoder IUC / Smartcard"
                      value={smartcardNumber}
                      onChange={(e) => setSmartcardNumber(e.target.value)}
                    />
                  </div>
                )}

                {selection.serviceType === "AFA" ? (
                  <>
                    <div>
                      <label htmlFor="afa-name" className="field-label">Full Name (Ghana Card)</label>
                      <input
                        id="afa-name"
                        className="input"
                        placeholder="Kwame Mensah"
                        value={afaName}
                        onChange={(e) => setAfaName(e.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="afa-phone" className="field-label">MTN Phone Number</label>
                      <input
                        id="afa-phone"
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        placeholder="0241234567"
                        value={afaPhone}
                        onChange={(e) =>
                          setAfaPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
                        }
                        className="input mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="afa-card" className="field-label">Ghana Card Number</label>
                      <input
                        id="afa-card"
                        maxLength={15}
                        placeholder="GHA-XXXXXXXXX-X"
                        value={afaCard}
                        onChange={(e) => setAfaCard(formatGhanaCard(e.target.value))}
                        className="input mono"
                      />
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                      <div>
                        <label htmlFor="afa-dob" className="field-label">Date of Birth</label>
                        <input
                          id="afa-dob"
                          type="date"
                          className="input"
                          value={afaDob}
                          onChange={(e) => setAfaDob(e.target.value)}
                        />
                      </div>
                      <div>
                        <label htmlFor="afa-town" className="field-label">Town / City</label>
                        <input
                          id="afa-town"
                          className="input"
                          placeholder="Accra"
                          value={afaTown}
                          onChange={(e) => setAfaTown(e.target.value)}
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="afa-occ" className="field-label">Occupation</label>
                      <input
                        id="afa-occ"
                        className="input"
                        placeholder="Trader"
                        value={afaOccupation}
                        onChange={(e) => setAfaOccupation(e.target.value)}
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label htmlFor="co-phone" className="field-label">
                      Recipient Phone Number (10 digits)
                    </label>
                    <input
                      id="co-phone"
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="0241234567"
                      value={coPhone}
                      onChange={(e) => {
                        setCoVerifyResult(null);
                        handleCoPhoneChange(e.target.value);
                      }}
                      className="input mono"
                    />
                    {selection.serviceType === "DATA" &&
                      coPhone.length === 10 &&
                      (coVerifyLoading || coVerifyResult) && (
                        <div
                          style={{
                            marginTop: "6px",
                            padding: "6px 10px",
                            borderRadius: "8px",
                            fontSize: "0.76rem",
                            fontWeight: 600,
                            background: coVerifyLoading
                              ? "var(--bg)"
                              : coVerifyResult?.verified && coVerifyResult?.servable
                              ? "var(--success-bg)"
                              : "var(--warn-bg)",
                            color: coVerifyLoading
                              ? "var(--muted)"
                              : coVerifyResult?.verified && coVerifyResult?.servable
                              ? "var(--success-fg)"
                              : "var(--warn-fg)",
                          }}
                        >
                          {coVerifyLoading
                            ? "Checking number eligibility..."
                            : coVerifyResult?.verified && coVerifyResult?.servable
                            ? `✓ ${coVerifyResult.message || "Verified to receive data."}`
                            : `⚠ ${coVerifyResult?.message || "Could not verify number — double-check before paying."}`}
                        </div>
                      )}
                    {prefixRedirectNote && previousSelection && (
                      <div
                        className="alert-warn"
                        style={{
                          marginTop: "8px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "8px",
                          flexWrap: "wrap",
                        }}
                      >
                        <span>{prefixRedirectNote}</span>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm whitespace-nowrap"
                          onClick={() => {
                            setPortedOverride(true);
                            setSelection(previousSelection);
                            if (previousSelection.network) {
                              setActiveNetwork(previousSelection.network);
                            }
                            setPreviousSelection(null);
                            setPrefixRedirectNote(null);
                          }}
                        >
                          Ported SIM? Keep {networkName(previousSelection.network)}
                        </button>
                      </div>
                    )}
                    {coDetected &&
                      selection.network &&
                      coDetected !== selection.network && (
                        <div className="alert-warn" style={{ marginTop: "8px" }}>
                          Prefix <span className="mono">{coPhone.slice(0, 3)}</span> is
                          usually <strong>{networkName(coDetected)}</strong>, but you
                          chose <strong>{networkName(selection.network)}</strong>.
                          Ported numbers are fine—please confirm before paying.
                        </div>
                      )}
                  </div>
                )}

                {!savedCustomerName ? (
                  <div>
                    <label htmlFor="co-name" className="field-label">
                      Your Name (saved for future orders)
                    </label>
                    <input
                      id="co-name"
                      type="text"
                      className="input"
                      placeholder="e.g. Kwame Boateng"
                      value={coNameInput}
                      onChange={(e) => setCoNameInput(e.target.value)}
                    />
                  </div>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "10px",
                      padding: "10px 12px",
                      borderRadius: "10px",
                      border: "1px solid var(--border)",
                      background: "var(--bg)",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>
                        Customer Name
                      </div>
                      <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "var(--ink)" }}>
                        {savedCustomerName}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm whitespace-nowrap"
                      onClick={() => {
                        setCheckoutOpen(false);
                        setMenuOpen(true);
                      }}
                    >
                      Change in Menu
                    </button>
                  </div>
                )}

                {catalog?.user && (
                  <div>
                    <span className="field-label">Payment Method</span>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${
                          paymentMethod === "PAYSTACK" ? "btn-dark" : "btn-outline"
                        }`}
                        onClick={() => setPaymentMethod("PAYSTACK")}
                      >
                        Paystack
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${
                          paymentMethod === "WALLET" ? "btn-primary" : "btn-outline"
                        }`}
                        onClick={() => setPaymentMethod("WALLET")}
                      >
                        Agent Wallet (No Fee)
                      </button>
                    </div>
                  </div>
                )}

                <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                  By paying, you agree to our{" "}
                  <button
                    type="button"
                    className="nav-link-btn"
                    style={{ textDecoration: "underline", color: "var(--ink)" }}
                    onClick={() => setShowPolicyModal(true)}
                  >
                    Refund &amp; Wrong-Number Policy
                  </button>
                  .
                </div>

                {coError && <div className="alert-error">{coError}</div>}

                <button
                  type="button"
                  className="btn btn-primary btn-full whitespace-nowrap"
                  disabled={coSubmitting}
                  onClick={submitCheckout}
                >
                  {coSubmitting
                    ? "Processing..."
                    : paymentMethod === "WALLET"
                    ? `Pay GHS ${(breakdown.totalPesewas / 100).toFixed(2)} from Wallet`
                    : `Pay GHS ${(breakdown.totalPesewas / 100).toFixed(2)}`}
                </button>

                {!catalog?.user && (
                  customerWallet ? (
                    customerWallet.balance_pesewas >= breakdown.subtotalPesewas ? (
                      <button
                        type="button"
                        className="btn btn-dark btn-full whitespace-nowrap"
                        disabled={coSubmitting}
                        onClick={handleCustomerWalletPay}
                      >
                        {coSubmitting
                          ? "Processing..."
                          : `Pay with Wallet · GHS ${(breakdown.subtotalPesewas / 100).toFixed(2)} (1-Tap)`}
                      </button>
                    ) : (
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "10px",
                          padding: "10px 12px",
                          borderRadius: "10px",
                          background: "var(--accent-soft)",
                          border: "1px solid var(--accent-border)",
                          fontSize: "0.82rem",
                        }}
                      >
                        <span>
                          Wallet balance:{" "}
                          <strong className="mono">
                            GHS {(customerWallet.balance_pesewas / 100).toFixed(2)}
                          </strong>
                        </span>
                        <button
                          type="button"
                          className="btn btn-dark btn-sm whitespace-nowrap"
                          onClick={() => {
                            setCheckoutOpen(false);
                            setWalletModalOpen(true);
                          }}
                        >
                          Top Up Wallet
                        </button>
                      </div>
                    )
                  ) : (
                    <button
                      type="button"
                      className="btn btn-outline btn-full whitespace-nowrap"
                      onClick={() => {
                        setCheckoutOpen(false);
                        setWalletModalOpen(true);
                      }}
                    >
                      Sign in to Customer Wallet (1-Tap Pay)
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Verify Number Modal */}
      {verifyModalOpen && (
        <div className="cw-modal-root" role="dialog" aria-modal="true" aria-label="Verify number for data">
          <div className="cw-modal-backdrop" onClick={() => setVerifyModalOpen(false)} />
          <div className="cw-modal-card" style={{ maxWidth: "420px" }}>
            <div className="cw-hero-header" style={{ padding: "18px 20px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800 }}>
                    Verify Number for Data
                  </h2>
                  <p style={{ margin: "3px 0 0", fontSize: "0.78rem", opacity: 0.85 }}>
                    Check if a Ghana SIM can receive data bundles before paying.
                  </p>
                </div>
                <button
                  type="button"
                  className="cw-close-btn"
                  onClick={() => setVerifyModalOpen(false)}
                  aria-label="Close verify modal"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="cw-body" style={{ display: "grid", gap: "12px" }}>
              <form onSubmit={handleStorefrontVerify} style={{ display: "grid", gap: "10px" }}>
                <div>
                  <label htmlFor="verify-phone-input" className="field-label">
                    Phone Number (10 digits)
                  </label>
                  <input
                    id="verify-phone-input"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    className="input"
                    style={{ fontVariantNumeric: "tabular-nums" }}
                    placeholder="e.g. 0241234567"
                    value={verifyInput}
                    onChange={(e) => {
                      const v = e.target.value.replace(/\D/g, "").slice(0, 10);
                      setVerifyInput(v);
                      setVerifyError(null);
                      if (v.length < 10) setVerifyResult(null);
                    }}
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-dark btn-full whitespace-nowrap"
                  disabled={verifyLoading}
                >
                  {verifyLoading ? "Checking..." : "Check Verification"}
                </button>
              </form>

              {verifyError && (
                <div className="alert-error" style={{ fontSize: "0.84rem" }}>
                  {verifyError}
                </div>
              )}

              {verifyResult && (
                <div
                  style={{
                    padding: "12px 14px",
                    borderRadius: "10px",
                    fontSize: "0.85rem",
                    fontWeight: 600,
                    background:
                      verifyResult.verified && verifyResult.servable
                        ? "var(--success-bg)"
                        : "var(--warn-bg)",
                    color:
                      verifyResult.verified && verifyResult.servable
                        ? "var(--success-fg)"
                        : "var(--warn-fg)",
                    display: "grid",
                    gap: "4px",
                  }}
                >
                  <div style={{ fontWeight: 800 }}>
                    {verifyResult.verified && verifyResult.servable
                      ? "✓ Verified to Receive Data"
                      : "⚠ Not Verified / Needs Review"}
                  </div>
                  <div style={{ fontSize: "0.8rem", fontWeight: 500 }}>
                    {verifyResult.message ||
                      (verifyResult.verified && verifyResult.servable
                        ? `Number is eligible for ${verifyResult.network || ""} data bundles.`
                        : "Could not confirm this number can receive data.")}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Pre-Checkout Refund & Wrong-Number Policy Modal */}
      {showPolicyModal && (
        <div className="drawer-root" role="dialog" aria-modal="true">
          <div className="drawer-backdrop" onClick={() => setShowPolicyModal(false)} />
          <div className="drawer-panel">
            <div className="drawer-header">
              <h3 style={{ margin: 0, fontSize: "1.125rem", fontWeight: 700 }}>
                Refund &amp; Wrong-Number Policy
              </h3>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setShowPolicyModal(false)}
              >
                Close
              </button>
            </div>
            <div className="drawer-body" style={{ fontSize: "0.9rem", color: "var(--muted)" }}>
              <p style={{ margin: 0 }}>
                <strong style={{ color: "var(--ink)" }}>Wrong Numbers:</strong> Data
                bundles and airtime are dispatched automatically and cannot be
                reversed once delivered. Double-check your 10-digit recipient number
                before paying.
              </p>
              <p style={{ margin: 0 }}>
                <strong style={{ color: "var(--ink)" }}>Failed Deliveries:</strong>{" "}
                If your Paystack payment succeeded but delivery failed, contact
                WhatsApp <span className="mono">0246309543</span> /{" "}
                <span className="mono">0246947549</span> with your Order ID for an
                immediate retry or refund.
              </p>
              <Link href="/refund-policy" className="btn btn-outline btn-sm">
                Read Full Policy Page →
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Receipt Drawer */}
      {receiptOpen && (
        <div className="drawer-root" role="dialog" aria-modal="true">
          <div className="drawer-backdrop" onClick={() => setReceiptOpen(false)} />
          <div className="drawer-panel">
            <div className="drawer-header">
              <h3 style={{ margin: 0, fontSize: "1.125rem", fontWeight: 700 }}>
                Order Receipt
              </h3>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setReceiptOpen(false)}
              >
                Close
              </button>
            </div>

            <div className="drawer-body">
              {receiptError && <div className="alert-error">{receiptError}</div>}
              {receiptOrder && (
                <>
                  <div
                    style={{
                      padding: "16px",
                      borderRadius: "10px",
                      background: "var(--bg)",
                      border: "1px solid var(--border)",
                      display: "grid",
                      gap: "8px",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span className="mono" style={{ fontWeight: 700 }}>
                        {receiptOrder.id}
                      </span>
                      <span
                        className={`status-pill ${
                          receiptOrder.status === "DELIVERED"
                            ? "status-delivered"
                            : receiptOrder.status.startsWith("FAILED")
                            ? "status-failed"
                            : ""
                        }`}
                      >
                        {receiptOrder.status}
                      </span>
                    </div>
                    <div style={{ fontWeight: 600 }}>{receiptOrder.package_name}</div>
                    <div style={{ fontSize: "0.875rem", color: "var(--muted)" }}>
                      {receiptOrder.recipient_phone || ""} ·{" "}
                      <span className="mono">
                        GHS {(receiptOrder.amount_pesewas / 100).toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {receiptOrder.credentials?.vouchers && (
                    <div className="alert-warn">
                      <strong>Result Checker PIN(s):</strong>
                      {receiptOrder.credentials.vouchers.map((v, idx) => (
                        <div key={idx} className="mono" style={{ marginTop: "6px" }}>
                          #{idx + 1} Serial: <strong>{v.serial_number}</strong> | PIN:{" "}
                          <strong>{v.pin}</strong>
                        </div>
                      ))}
                    </div>
                  )}

                  {receiptOrder.credentials?.voucher_code && (
                    <div className="alert-warn">
                      <strong>Voucher / Token:</strong>{" "}
                      <span className="mono">{receiptOrder.credentials.voucher_code}</span>
                    </div>
                  )}

                  {receiptOrder.failure_reason && (
                    <div className="alert-error">{receiptOrder.failure_reason}</div>
                  )}

                  <a
                    href={`/api/orders/${encodeURIComponent(receiptOrder.id)}/receipt`}
                    className="btn btn-dark btn-full"
                  >
                    Download PDF Receipt
                  </a>

                  <a
                    href={`https://wa.me/233246309543?text=${encodeURIComponent(
                      `Hello SWIFTHUB DATA Support, I need help with Order ${receiptOrder.id} (${receiptOrder.package_name}).`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary btn-full"
                  >
                    WhatsApp Support with Order ID
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Order Tracker Drawer */}
      {trackerOpen && (
        <div className="drawer-root" role="dialog" aria-modal="true">
          <div className="drawer-backdrop" onClick={() => setTrackerOpen(false)} />
          <div className="drawer-panel">
            <div className="drawer-header">
              <h3 style={{ margin: 0, fontSize: "1.125rem", fontWeight: 700 }}>
                Track Order
              </h3>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setTrackerOpen(false)}
              >
                Close
              </button>
            </div>

            <div className="drawer-body">
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "6px",
                  padding: "4px",
                  borderRadius: "10px",
                  background: "var(--bg)",
                  border: "1px solid var(--border)",
                }}
              >
                {(
                  [
                    { id: "reference", label: "Order Reference" },
                    { id: "phone", label: "Phone Number" },
                  ] as const
                ).map((m) => {
                  const active = trackerMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setTrackerMode(m.id);
                        setTrackerInput("");
                        setTrackerError(null);
                        setTrackerResult(null);
                        setTrackerList([]);
                      }}
                      style={{
                        padding: "8px 10px",
                        borderRadius: "7px",
                        border: "none",
                        cursor: "pointer",
                        fontSize: "0.8125rem",
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                        background: active ? "var(--navy)" : "transparent",
                        color: active ? "#ffffff" : "var(--muted)",
                        transition: "background 0.15s ease, color 0.15s ease",
                      }}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  performTrackerSearch(trackerInput);
                }}
                style={{ display: "grid", gap: "10px" }}
              >
                <input
                  type={trackerMode === "phone" ? "tel" : "text"}
                  inputMode={trackerMode === "phone" ? "tel" : "text"}
                  className="input mono"
                  style={{ fontVariantNumeric: "tabular-nums slashed-zero" }}
                  placeholder={
                    trackerMode === "phone"
                      ? "Phone number (e.g. 0241234567)"
                      : "Order reference (e.g. SHD-...)"
                  }
                  value={trackerInput}
                  onChange={(e) => setTrackerInput(e.target.value)}
                  required
                />
                {trackerMode === "reference" && (
                  <input
                    type="email"
                    className="input"
                    placeholder="Checkout email (optional, unlocks PINs)"
                    value={trackerEmail}
                    onChange={(e) => setTrackerEmail(e.target.value)}
                  />
                )}
                <button
                  type="submit"
                  className="btn btn-dark btn-full"
                  style={{ whiteSpace: "nowrap" }}
                  disabled={trackerLoading}
                >
                  {trackerLoading
                    ? "Searching..."
                    : trackerMode === "phone"
                    ? "Find Orders by Number"
                    : "Search Order"}
                </button>
              </form>

              {trackerError && <div className="alert-error">{trackerError}</div>}

              {trackerList.length > 1 && (
                <div style={{ display: "grid", gap: "8px" }}>
                  <div
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      color: "var(--muted)",
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                    }}
                  >
                    {trackerList.length} Matching Orders — Tap to view
                  </div>
                  {trackerList.map((item) => {
                    const selected = trackerResult?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setTrackerResult(item)}
                        style={{
                          width: "100%",
                          minWidth: 0,
                          textAlign: "left",
                          padding: "10px 12px",
                          borderRadius: "10px",
                          background: selected ? "var(--surface)" : "var(--bg)",
                          border: selected
                            ? "1.5px solid var(--navy)"
                            : "1px solid var(--border)",
                          cursor: "pointer",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "10px",
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div
                            className="mono"
                            style={{
                              fontSize: "0.8125rem",
                              fontWeight: 700,
                              fontVariantNumeric: "tabular-nums slashed-zero",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {item.id}
                          </div>
                          <div
                            style={{
                              fontSize: "0.8125rem",
                              color: "var(--text)",
                              fontWeight: 600,
                              marginTop: "2px",
                            }}
                          >
                            {item.package_name}
                          </div>
                          <div
                            className="mono"
                            style={{
                              fontSize: "0.75rem",
                              color: "var(--muted)",
                              fontVariantNumeric: "tabular-nums slashed-zero",
                              marginTop: "2px",
                            }}
                          >
                            GHS {(item.amount_pesewas / 100).toFixed(2)}
                            {item.created_at
                              ? ` · ${new Date(item.created_at).toLocaleDateString()}`
                              : ""}
                          </div>
                        </div>
                        <span
                          className={`status-pill ${
                            item.status === "DELIVERED"
                              ? "status-delivered"
                              : item.status.startsWith("FAILED")
                              ? "status-failed"
                              : ""
                          }`}
                          style={{ flexShrink: 0, whiteSpace: "nowrap" }}
                        >
                          {item.status}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {trackerResult && (
                <div
                  style={{
                    padding: "16px",
                    borderRadius: "10px",
                    background: "var(--bg)",
                    border: "1px solid var(--border)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                    <span className="mono" style={{ fontWeight: 700 }}>
                      {trackerResult.id}
                    </span>
                    <span
                      className={`status-pill ${
                        trackerResult.status === "DELIVERED"
                          ? "status-delivered"
                          : trackerResult.status.startsWith("FAILED")
                          ? "status-failed"
                          : ""
                      }`}
                    >
                      {trackerResult.status}
                    </span>
                  </div>
                  <div style={{ fontWeight: 600, fontSize: "0.9375rem" }}>
                    {trackerResult.package_name}
                  </div>
                  <div style={{ fontSize: "0.8125rem", color: "var(--muted)", marginTop: "4px" }}>
                    {trackerResult.recipient_phone || "-"} ·{" "}
                    <span className="mono">
                      GHS {(trackerResult.amount_pesewas / 100).toFixed(2)}
                    </span>
                  </div>

                  <div
                    style={{
                      marginTop: "14px",
                      paddingTop: "12px",
                      borderTop: "1px solid var(--border)",
                      display: "flex",
                      gap: "8px",
                    }}
                  >
                    {(["Received", "Processing", "Delivered"] as const).map(
                      (stage, idx) => {
                        const stageIdx = ["Received", "Processing", "Delivered"].indexOf(
                          mapStatusToStage(trackerResult.status)
                        );
                        const done = idx <= stageIdx;
                        return (
                          <div key={stage} style={{ flex: 1, textAlign: "center" }}>
                            <div
                              style={{
                                height: "5px",
                                borderRadius: "999px",
                                marginBottom: "6px",
                                background: done ? "var(--accent-hover)" : "var(--border)",
                              }}
                            />
                            <span
                              style={{
                                fontSize: "0.75rem",
                                fontWeight: done ? 600 : 400,
                                color: done ? "var(--ink)" : "var(--muted)",
                              }}
                            >
                              {stage}
                            </span>
                          </div>
                        );
                      }
                    )}
                  </div>

                  <a
                    href={`/api/orders/${encodeURIComponent(trackerResult.id)}/receipt`}
                    className="btn btn-outline btn-sm btn-full"
                    style={{ marginTop: "12px" }}
                  >
                    Download PDF Receipt
                  </a>
                </div>
              )}

              {recentIds.length > 0 && (
                <div>
                  <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--muted)", marginBottom: "8px" }}>
                    Recent Orders
                  </div>
                  <div style={{ display: "grid", gap: "8px" }}>
                    {recentIds.map((id) => (
                      <button
                        key={id}
                        type="button"
                        className="btn btn-outline btn-sm mono"
                        style={{ justifyContent: "space-between" }}
                        onClick={() => {
                          setTrackerMode("reference");
                          setTrackerInput(id);
                          performTrackerSearch(id, "reference");
                        }}
                      >
                        <span>{id}</span>
                        <span>View</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <CustomerWalletModal
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        wallet={customerWallet}
        transactions={customerWalletTxs}
        onWalletUpdated={(w, txs) => {
          setCustomerWallet(w);
          setCustomerWalletTxs(txs);
        }}
        confettiDeposit={confettiDeposit}
        onDismissConfetti={() => setConfettiDeposit(null)}
      />

      {/* Notifications & Announcements Modal */}
      {notifOpen && (
        <div className="cw-modal-root" role="dialog" aria-modal="true">
          <div className="cw-modal-backdrop" onClick={() => setNotifOpen(false)} />
          <div className="cw-modal-card" style={{ maxWidth: "420px" }}>
            <div className="cw-hero-header" style={{ padding: "18px 20px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800 }}>
                  Notifications
                </h2>
                <button
                  type="button"
                  className="cw-close-btn"
                  onClick={() => setNotifOpen(false)}
                  aria-label="Close notifications"
                >
                  ✕
                </button>
              </div>
              <div className="cw-tabs" style={{ marginTop: "12px" }} role="tablist" aria-label="Notification sections">
                <button
                  type="button"
                  role="tab"
                  aria-selected={notifTab === "orders"}
                  className={`cw-tab ${notifTab === "orders" ? "active" : ""}`}
                  onClick={() => setNotifTab("orders")}
                >
                  Orders ({recentIds.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={notifTab === "announcements"}
                  className={`cw-tab ${notifTab === "announcements" ? "active" : ""}`}
                  onClick={() => setNotifTab("announcements")}
                >
                  Announcements{announcement ? " •" : ""}
                </button>
              </div>
            </div>

            <div className="cw-body">
              {pushSupported && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                    padding: "10px 12px",
                    marginBottom: "12px",
                    borderRadius: "10px",
                    background: "var(--bg)",
                    border: "1px solid var(--border)",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: "0.8125rem", fontWeight: 700, color: "var(--ink)" }}>
                      {pushEnabled ? "Push Alerts Active" : "Web App Push Alerts"}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                      {pushNote ||
                        (pushEnabled
                          ? "Receive instant order & promo alerts on this device."
                          : "Get notified when orders deliver or promos drop.")}
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-sm whitespace-nowrap ${
                      pushEnabled ? "btn-outline" : "btn-primary"
                    }`}
                    disabled={pushBusy}
                    onClick={async () => {
                      setPushBusy(true);
                      setPushNote(null);
                      if (pushEnabled) {
                        await unsubscribeBrowserFromPush("/api/push/subscribe");
                        setPushEnabled(false);
                        setPushNote("Push alerts turned off.");
                      } else {
                        const res = await subscribeBrowserToPush(
                          "/api/push/subscribe",
                          "customer"
                        );
                        if (res.ok) {
                          setPushEnabled(true);
                          setPushNote("Subscribed on this device.");
                        } else {
                          setPushNote(res.error || "Could not enable push.");
                        }
                      }
                      setPushBusy(false);
                    }}
                  >
                    {pushBusy
                      ? "Saving..."
                      : pushEnabled
                      ? "Disable"
                      : "Enable Push"}
                  </button>
                </div>
              )}

              {notifTab === "orders" ? (
                recentIds.length > 0 ? (
                  <div style={{ display: "grid", gap: "8px" }}>
                    {recentIds.map((id) => (
                      <div key={id} className="cw-tx-row">
                        <div>
                          <div className="mono" style={{ fontWeight: 700, fontSize: "0.85rem" }}>
                            {id}
                          </div>
                          <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                            Tap to check live delivery status
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm whitespace-nowrap"
                          onClick={() => {
                            setNotifOpen(false);
                            setTrackerMode("reference");
                            setTrackerInput(id);
                            setTrackerOpen(true);
                            performTrackerSearch(id, "reference");
                          }}
                        >
                          Track
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.86rem" }}>
                    No recent orders on this device yet.
                  </p>
                )
              ) : announcement ? (
                <div className="alert-warn" style={{ display: "grid", gap: "6px" }}>
                  <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                    {announcement.message}
                  </div>
                  <div style={{ fontSize: "0.72rem", opacity: 0.8, fontVariantNumeric: "tabular-nums" }}>
                    Posted {new Date(announcement.createdAt).toLocaleString()}
                  </div>
                </div>
              ) : (
                <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.86rem" }}>
                  All networks are running normally. No active announcements right now.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Hamburger Navigation Drawer */}
      {menuOpen && (
        <div className="drawer-root" role="dialog" aria-modal="true">
          <div className="drawer-backdrop" onClick={() => setMenuOpen(false)} />
          <div className="drawer-panel" style={{ maxWidth: "360px", padding: "20px", gap: "14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontWeight: 800, fontSize: "1.05rem" }}>Menu</span>
              <button
                type="button"
                className="btn btn-outline btn-sm whitespace-nowrap"
                onClick={() => setMenuOpen(false)}
              >
                Close
              </button>
            </div>

            {/* Customer Wallet Balance Card */}
            <div
              className="cw-balance-card"
              style={{ padding: "16px", cursor: "pointer" }}
              onClick={() => {
                setMenuOpen(false);
                setWalletModalOpen(true);
              }}
            >
              <div style={{ fontSize: "0.72rem", textTransform: "uppercase", letterSpacing: "0.05em", color: "#cbd5e1", fontWeight: 700 }}>
                Customer Wallet
              </div>
              {customerWallet ? (
                <>
                  <div className="mono" style={{ fontSize: "1.45rem", fontWeight: 800, color: "#FFCC00", marginTop: "4px", fontVariantNumeric: "slashed-zero tabular-nums" }}>
                    GHS {(customerWallet.balance_pesewas / 100).toFixed(2)}
                  </div>
                  <div style={{ fontSize: "0.78rem", color: "#cbd5e1", marginTop: "4px" }}>
                    {customerWallet.full_name} · {customerWallet.phone_number}
                  </div>
                </>
              ) : (
                <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "#FFCC00", marginTop: "6px" }}>
                  Sign In / Create Wallet →
                </div>
              )}
            </div>

            {/* Customer Name Profile Editor */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = menuNameDraft.trim();
                if (!trimmed) return;
                setSavedCustomerName(trimmed);
                setCoNameInput(trimmed);
                try {
                  localStorage.setItem("shd_customer_name", trimmed);
                } catch {
                  // ignore
                }
                setMenuNameSavedMsg(true);
                setTimeout(() => setMenuNameSavedMsg(false), 2000);
              }}
              className="stat-box"
              style={{ padding: "12px 14px", display: "grid", gap: "8px" }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <label htmlFor="menu-cust-name" className="field-label" style={{ margin: 0 }}>
                  Your Name
                </label>
                {menuNameSavedMsg && (
                  <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "#059669" }}>
                    Saved
                  </span>
                )}
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  id="menu-cust-name"
                  className="input"
                  placeholder="Enter your name"
                  value={menuNameDraft}
                  onChange={(e) => setMenuNameDraft(e.target.value)}
                />
                <button type="submit" className="btn btn-dark btn-sm whitespace-nowrap">
                  Save
                </button>
              </div>
            </form>

            {/* Agent Portal Link */}
            <Link
              href="/agent"
              className="stat-box"
              style={{ padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", textDecoration: "none" }}
              onClick={() => setMenuOpen(false)}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>
                  {catalog?.user ? "Agent Console" : "Agent Login"}
                </div>
                <div className="mono" style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                  {catalog?.user
                    ? `Balance: GHS ${(catalog.user.wallet_balance_pesewas / 100).toFixed(2)}`
                    : "Reseller portal & dedicated store"}
                </div>
              </div>
              <span>→</span>
            </Link>

            {/* Quick Navigation Links */}
            <div style={{ display: "grid", gap: "8px" }}>
              <button
                type="button"
                className="btn btn-outline whitespace-nowrap"
                style={{ justifyContent: "flex-start" }}
                onClick={() => {
                  setCategoryTab("DATA");
                  setMenuOpen(false);
                }}
              >
                Data Bundles (90-Day)
              </button>
              <button
                type="button"
                className="btn btn-outline whitespace-nowrap"
                style={{ justifyContent: "flex-start" }}
                onClick={() => {
                  setCategoryTab("AFA");
                  setMenuOpen(false);
                }}
              >
                MTN AFA Registration
              </button>
              <button
                type="button"
                className="btn btn-outline whitespace-nowrap"
                style={{ justifyContent: "flex-start" }}
                onClick={() => {
                  setCategoryTab("CHECKER");
                  setMenuOpen(false);
                }}
              >
                WAEC / BECE Checkers
              </button>
              <button
                type="button"
                className="btn btn-outline whitespace-nowrap"
                style={{ justifyContent: "flex-start" }}
                onClick={() => {
                  setCategoryTab("SUBSCRIPTION");
                  setMenuOpen(false);
                }}
              >
                TV Subscriptions
              </button>
              <button
                type="button"
                className="btn btn-outline whitespace-nowrap"
                style={{ justifyContent: "flex-start" }}
                onClick={() => {
                  setMenuOpen(false);
                  setTrackerOpen(true);
                }}
              >
                Track Order ({recentIds.length})
              </button>
            </div>

            <div style={{ borderTop: "1px solid var(--border)", paddingTop: "12px", display: "grid", gap: "8px" }}>
              <button
                type="button"
                className="btn btn-primary btn-full whitespace-nowrap"
                onClick={async () => {
                  if (installPrompt) {
                    await installPrompt.prompt();
                    const choice = await installPrompt.userChoice;
                    if (choice.outcome === "accepted") {
                      setInstallPrompt(null);
                      setMenuOpen(false);
                    }
                  } else {
                    setInstallNote(
                      "To install: open your browser menu (⋮ or Share) and tap 'Add to Home Screen' or 'Install App'."
                    );
                  }
                }}
              >
                Install Web App
              </button>
              {installNote && (
                <div className="alert-warn" style={{ fontSize: "0.78rem" }}>
                  {installNote}
                </div>
              )}
              <button
                type="button"
                className="btn btn-dark btn-full whitespace-nowrap"
                onClick={() => {
                  const next = !darkMode;
                  setDarkMode(next);
                  if (next) {
                    document.documentElement.setAttribute("data-theme", "dark");
                    try {
                      localStorage.setItem("shd_theme", "dark");
                    } catch {
                      // ignore
                    }
                  } else {
                    document.documentElement.removeAttribute("data-theme");
                    try {
                      localStorage.setItem("shd_theme", "light");
                    } catch {
                      // ignore
                    }
                  }
                }}
              >
                {darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
              </button>
              <a
                href="https://wa.me/233246309543"
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline btn-full whitespace-nowrap"
              >
                WhatsApp Support (0246309543)
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
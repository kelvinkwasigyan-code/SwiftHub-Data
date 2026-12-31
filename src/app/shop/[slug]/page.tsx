"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { NetworkCode } from "@/lib/catalog";
import { calculateCheckoutBreakdown } from "@/lib/pricing";

interface ShopPackage {
  code: string;
  bundleCode: string;
  network: NetworkCode;
  label?: string;
  name: string;
  volume: string;
  validity: string;
  priceGhs: number;
}

interface ShopResponse {
  store: {
    slug: string;
    name: string;
    logoUrl: string | null;
    accentColor: string;
    whatsappPhone: string;
  };
  paystackFeePercent: number;
  networkLocks: Array<{
    network: string;
    is_locked: boolean;
    maintenance_message: string | null;
  }>;
  packages: ShopPackage[];
  error?: string;
}

interface ReceiptOrder {
  id: string;
  package_name: string;
  recipient_phone: string | null;
  amount_pesewas: number;
  status: string;
  failure_reason?: string | null;
}

export default function AgentStorefrontPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug || "";

  const [shop, setShop] = useState<ShopResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeNetwork, setActiveNetwork] = useState<NetworkCode>("MTN");

  const [selected, setSelected] = useState<ShopPackage | null>(null);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [coError, setCoError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [receipt, setReceipt] = useState<ReceiptOrder | null>(null);
  const [receiptErr, setReceiptErr] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    fetch(`/api/shop/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        const json = (await res.json()) as ShopResponse;
        if (!res.ok) {
          setError(json.error || "Storefront unavailable.");
        } else {
          setShop(json);
        }
      })
      .catch(() => setError("Failed to load storefront."));

    const qs = new URLSearchParams(window.location.search);
    const ref = qs.get("reference") || qs.get("trxref");
    if (!ref) return;
    window.history.replaceState({}, "", window.location.pathname);

    fetch(`/api/orders/verify/${encodeURIComponent(ref)}`)
      .then(async (res) => {
        const data = (await res.json()) as ReceiptOrder & { error?: string };
        if (!res.ok) {
          setReceiptErr(data.error || "Could not verify payment.");
        } else {
          setReceipt(data);
        }
      })
      .catch(() => setReceiptErr("Network error verifying payment."));
  }, [slug]);

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || submitting) return;
    setCoError(null);
    setSubmitting(true);

    try {
      const res = await fetch(`/api/shop/${encodeURIComponent(slug)}/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bundleCode: selected.bundleCode,
          recipientPhone: phone,
          customerEmail: email,
          idempotencyKey: `${slug}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        }),
      });
      const data = (await res.json()) as { authorization_url?: string; error?: string };
      if (!res.ok || !data.authorization_url) {
        setCoError(data.error || "Checkout failed.");
        return;
      }
      window.location.href = data.authorization_url;
    } catch {
      setCoError("Network error.");
    } finally {
      setSubmitting(false);
    }
  }

  if (error) {
    return (
      <div style={{ minHeight: "100svh", display: "grid", placeItems: "center", padding: "24px" }}>
        <div className="stat-box" style={{ maxWidth: "420px", textAlign: "center", padding: "28px" }}>
          <h1 style={{ margin: "0 0 8px", fontSize: "1.25rem" }}>Storefront Unavailable</h1>
          <p style={{ margin: "0 0 18px", color: "var(--muted)" }}>{error}</p>
          <Link href="/" className="btn btn-primary btn-sm">
            Go to SWIFTHUB DATA
          </Link>
        </div>
      </div>
    );
  }

  if (!shop) {
    return (
      <div style={{ minHeight: "100svh", display: "grid", placeItems: "center" }}>
        <p style={{ color: "var(--muted)" }}>Loading storefront...</p>
      </div>
    );
  }

  const filtered = shop.packages.filter((p) => p.network === activeNetwork);
  const lock = shop.networkLocks.find((l) => l.network === activeNetwork && l.is_locked);
  const breakdown = selected
    ? calculateCheckoutBreakdown(
        Math.round(selected.priceGhs * 100),
        shop.paystackFeePercent,
        "PAYSTACK"
      )
    : null;
  const waDigits = shop.store.whatsappPhone.replace(/^0/, "233");

  return (
    <div style={{ minHeight: "100svh", display: "flex", flexDirection: "column" }}>
      <header className="topbar" style={{ borderTopColor: shop.store.accentColor }}>
        <div className="container topbar-inner">
          <div className="brand">
            <Image
              src={shop.store.logoUrl || "/logo.jpg"}
              alt={shop.store.name}
              width={64}
              height={44}
              className="brand-logo"
            />
            <span>{shop.store.name}</span>
          </div>
          <a
            href={`https://wa.me/${waDigits}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary btn-sm"
            style={{ background: shop.store.accentColor }}
          >
            WhatsApp Support
          </a>
        </div>
      </header>

      <section
        className="intro"
        style={{
          background: `linear-gradient(125deg, ${shop.store.accentColor} 0%, #FFD633 55%, #93C5FD 88%, #3B82F6 100%)`,
        }}
      >
        <div className="container">
          <h1 className="intro-title">{shop.store.name}</h1>
          <p className="intro-sub">
            Fast 90-day MTN, Telecel &amp; AirtelTigo data bundles. Instant MoMo &amp;
            Card checkout.
          </p>
        </div>
      </section>

      <main className="catalog-section" style={{ flex: 1 }}>
        <div className="container">
          <div className="filter-bar">
            <h2 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 700 }}>
              Select Network
            </h2>
            <div className="segmented">
              {(["MTN", "TELECEL", "AIRTELTIGO"] as NetworkCode[]).map((net) => (
                <button
                  key={net}
                  type="button"
                  className={`seg-btn ${
                    activeNetwork === net
                      ? net === "MTN"
                        ? "active-mtn"
                        : net === "TELECEL"
                        ? "active-telecel"
                        : "active-at"
                      : ""
                  }`}
                  onClick={() => setActiveNetwork(net)}
                >
                  {net === "AIRTELTIGO" ? "AirtelTigo" : net === "TELECEL" ? "Telecel" : "MTN"}
                </button>
              ))}
            </div>
          </div>

          {lock && (
            <div className="alert-warn" style={{ marginBottom: "16px" }}>
              <strong>Maintenance:</strong>{" "}
              {lock.maintenance_message || `${activeNetwork} is temporarily locked.`}
            </div>
          )}

          <div className="bundle-grid">
            {filtered.map((pkg) => (
              <div
                key={pkg.code}
                className={`ncard ${
                  pkg.network === "MTN"
                    ? "ncard-mtn"
                    : pkg.network === "TELECEL"
                    ? "ncard-telecel"
                    : "ncard-at"
                }`}
                style={lock ? { opacity: 0.55, pointerEvents: "none" } : undefined}
                onClick={() => !lock && setSelected(pkg)}
              >
                <span aria-hidden="true" className="ncard-bar" />
                <div className="ncard-top">
                  <span className="ncard-pill">
                    <span className="ncard-dot" />
                    {pkg.label || pkg.network}
                  </span>
                  <span className="ncard-validity">{pkg.validity}</span>
                </div>
                <div className="ncard-mid">
                  <p className="ncard-size mono">{pkg.volume}</p>
                  <div>
                    <p className="ncard-price-label">Price</p>
                    <p className="ncard-price mono">
                      <span className="ncard-cur">GHS</span>
                      {pkg.priceGhs.toFixed(2)}
                    </p>
                  </div>
                </div>
                <button type="button" className="ncard-btn">
                  Buy Package →
                </button>
              </div>
            ))}
          </div>
        </div>
      </main>

      <footer className="footer">
        <div className="container footer-bottom" style={{ marginTop: 0, borderTop: "none", paddingTop: 0 }}>
          <span>© {new Date().getFullYear()} {shop.store.name}</span>
          <span>Powered by SWIFTHUB DATA</span>
        </div>
      </footer>

      {selected && breakdown && (
        <div className="drawer-root" role="dialog" aria-modal="true">
          <div className="drawer-backdrop" onClick={() => setSelected(null)} />
          <div className="drawer-panel">
            <div className="drawer-header">
              <h3 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700 }}>
                {selected.name}
              </h3>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setSelected(null)}
              >
                Close
              </button>
            </div>
            <form onSubmit={handleCheckout} className="drawer-body">
              <div className="stat-box" style={{ background: "var(--bg)", padding: "12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.875rem" }}>
                  <span>Subtotal</span>
                  <span className="mono">GHS {(breakdown.subtotalPesewas / 100).toFixed(2)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.875rem", marginTop: "4px" }}>
                  <span>Paystack Fee ({breakdown.feePercent}%)</span>
                  <span className="mono">GHS {(breakdown.feePesewas / 100).toFixed(2)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, marginTop: "8px", paddingTop: "8px", borderTop: "1px solid var(--border)" }}>
                  <span>Total</span>
                  <span className="mono">GHS {(breakdown.totalPesewas / 100).toFixed(2)}</span>
                </div>
              </div>

              <div>
                <label htmlFor="shop-phone" className="field-label">Recipient Phone (10 digits)</label>
                <input
                  id="shop-phone"
                  className="input mono"
                  maxLength={10}
                  placeholder="0241234567"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  required
                />
              </div>
              <div>
                <label htmlFor="shop-email" className="field-label">Receipt Email</label>
                <input
                  id="shop-email"
                  type="email"
                  className="input"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              {coError && <div className="alert-error">{coError}</div>}
              <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
                {submitting ? "Redirecting..." : `Pay GHS ${(breakdown.totalPesewas / 100).toFixed(2)}`}
              </button>
            </form>
          </div>
        </div>
      )}

      {(receipt || receiptErr) && (
        <div className="drawer-root" role="dialog" aria-modal="true">
          <div className="drawer-backdrop" onClick={() => { setReceipt(null); setReceiptErr(null); }} />
          <div className="drawer-panel">
            <div className="drawer-header">
              <h3 style={{ margin: 0 }}>Order Receipt</h3>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => { setReceipt(null); setReceiptErr(null); }}
              >
                Close
              </button>
            </div>
            <div className="drawer-body">
              {receiptErr && <div className="alert-error">{receiptErr}</div>}
              {receipt && (
                <>
                  <div className="stat-box">
                    <div className="mono" style={{ fontWeight: 700 }}>{receipt.id}</div>
                    <div>{receipt.package_name}</div>
                    <div className="mono" style={{ color: "var(--muted)", fontSize: "0.875rem" }}>
                      {receipt.recipient_phone} · {receipt.status}
                    </div>
                  </div>
                  <a
                    href={`/api/orders/${encodeURIComponent(receipt.id)}/receipt`}
                    className="btn btn-dark btn-full"
                  >
                    Download PDF Receipt
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
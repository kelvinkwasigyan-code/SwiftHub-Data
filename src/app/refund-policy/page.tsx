import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Refund & Wrong-Number Policy — SWIFTHUB DATA",
  description:
    "Refund and wrong-number policy for data bundles, airtime, result checkers, TV subscriptions, and MTN AFA on SWIFTHUB DATA.",
};

export default function RefundPolicyPage() {
  return (
    <div style={{ minHeight: "100svh", display: "flex", flexDirection: "column" }}>
      <header className="topbar">
        <div className="container topbar-inner">
          <Link href="/" className="brand">
            <Image
              src="/logo.jpg"
              alt="SWIFTHUB DATA"
              width={48}
              height={34}
              className="brand-logo"
            />
            <span>Swift Hub Data</span>
          </Link>
          <Link href="/" className="btn btn-outline btn-sm">
            Back to Storefront
          </Link>
        </div>
      </header>

      <main style={{ padding: "44px 0", flex: 1 }}>
        <div className="container" style={{ maxWidth: "760px" }}>
          <div className="stat-box" style={{ padding: "32px" }}>
            <h1 style={{ margin: "0 0 8px", fontSize: "1.75rem", fontWeight: 700 }}>
              Refund &amp; Wrong-Number Policy
            </h1>
            <p style={{ margin: "0 0 24px", color: "var(--muted)", fontSize: "0.875rem" }}>
              Please review carefully before completing checkout.
            </p>

            <div style={{ display: "grid", gap: "20px", fontSize: "0.9375rem", lineHeight: 1.65 }}>
              <section>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 700 }}>
                  1. Wrong Recipient Phone Number or Network
                </h2>
                <p style={{ margin: 0, color: "var(--muted)" }}>
                  Telecom data bundles and airtime top-ups are dispatched
                  automatically and cannot be reversed once delivered to a valid
                  number. Please double-check the 10-digit recipient number and
                  target network before sliding to pay.
                </p>
              </section>

              <section>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 700 }}>
                  2. Failed or Undelivered Orders
                </h2>
                <p style={{ margin: 0, color: "var(--muted)" }}>
                  If your Paystack payment succeeded but delivery failed due to
                  network maintenance or supplier downtime, SWIFTHUB DATA will either
                  retry the order immediately or issue a full refund of the package
                  amount (or credit your Agent Wallet).
                </p>
              </section>

              <section>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 700 }}>
                  3. Result Checkers &amp; TV Subscriptions
                </h2>
                <p style={{ margin: 0, color: "var(--muted)" }}>
                  Once a WAEC/BECE PIN or TV voucher/renewal is generated and
                  displayed, it is final and non-refundable.
                </p>
              </section>

              <section>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 700 }}>
                  4. How to Request Help
                </h2>
                <p style={{ margin: 0, color: "var(--muted)" }}>
                  Send your Order ID (<span className="mono">SHD-...</span>) via
                  WhatsApp to <span className="mono">0246309543</span> or{" "}
                  <span className="mono">0246947549</span>, or email{" "}
                  <a href="mailto:support@swifthubdata.com" style={{ color: "var(--ink)", textDecoration: "underline" }}>
                    support@swifthubdata.com
                  </a>
                  .
                </p>
              </section>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
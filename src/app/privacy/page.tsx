import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy — Swift Hub Data",
  description:
    "Privacy Policy explaining how Swift Hub Data collects and protects customer order information.",
};

export default function PrivacyPage() {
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
              Privacy Policy
            </h1>
            <p style={{ margin: "0 0 24px", color: "var(--muted)", fontSize: "0.875rem" }}>
              Last updated: December 2026
            </p>

            <div style={{ display: "grid", gap: "20px", fontSize: "0.9375rem", lineHeight: 1.65 }}>
              <section>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 700 }}>
                  1. Information We Collect
                </h2>
                <p style={{ margin: 0, color: "var(--muted)" }}>
                  When you place an order on Swift Hub Data, we collect only the
                  details required to fulfill your order: recipient phone number,
                  your email address (for payment receipts and order lookup), and—for
                  MTN AFA registrations only—your full name, Ghana Card number, date
                  of birth, town, and occupation.
                </p>
              </section>

              <section>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 700 }}>
                  2. Payment Security
                </h2>
                <p style={{ margin: 0, color: "var(--muted)" }}>
                  All Mobile Money and Card payments are handled directly by Paystack.
                  Swift Hub Data does not store your Mobile Money PIN or card
                  details.
                </p>
              </section>

              <section>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 700 }}>
                  3. How We Use Your Data
                </h2>
                <p style={{ margin: 0, color: "var(--muted)" }}>
                  Your order details are used strictly to process payments, dispatch
                  data bundles or AFA registrations through our fulfillment partner,
                  and provide customer support. We do not sell or rent customer data
                  to third parties.
                </p>
              </section>

              <section>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 700 }}>
                  4. Order Tracking Privacy
                </h2>
                <p style={{ margin: 0, color: "var(--muted)" }}>
                  Public order tracking masks recipient phone numbers and hides
                  sensitive order credentials unless the matching checkout email is
                  provided.
                </p>
              </section>

              <section>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 700 }}>
                  5. Contact Us
                </h2>
                <p style={{ margin: 0, color: "var(--muted)" }}>
                  For privacy questions or data removal requests, email{" "}
                  <a href="mailto:support@swifthubdata.com" style={{ color: "var(--ink)", textDecoration: "underline" }}>
                    support@swifthubdata.com
                  </a>{" "}
                  or message WhatsApp <span className="mono">0246309543</span>.
                </p>
              </section>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
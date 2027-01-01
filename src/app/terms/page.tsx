import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service — Swift Hub Data",
  description:
    "Terms of Service for purchasing Ghanaian data bundles and MTN AFA registration on Swift Hub Data.",
};

export default function TermsPage() {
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
              Terms of Service
            </h1>
            <p style={{ margin: "0 0 24px", color: "var(--muted)", fontSize: "0.875rem" }}>
              Last updated: December 2026
            </p>

            <div style={{ display: "grid", gap: "20px", fontSize: "0.9375rem", lineHeight: 1.65 }}>
              <section>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 700 }}>
                  1. Services Provided
                </h2>
                <p style={{ margin: 0, color: "var(--muted)" }}>
                  Swift Hub Data provides non-expiry mobile data bundles for MTN,
                  Telecel, and AirtelTigo in Ghana, as well as MTN AFA SIM
                  registration. All prices are displayed in Ghana Cedis (GHS).
                </p>
              </section>

              <section>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 700 }}>
                  2. Recipient Phone Number Accuracy
                </h2>
                <p style={{ margin: 0, color: "var(--muted)" }}>
                  You are responsible for verifying the recipient phone number and
                  selecting the correct target network before completing payment.
                  Ported numbers are supported when the correct destination network
                  is selected. Data bundles sent to a wrong number cannot be
                  reversed once delivered.
                </p>
              </section>

              <section>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 700 }}>
                  3. Payments &amp; Failed Deliveries
                </h2>
                <p style={{ margin: 0, color: "var(--muted)" }}>
                  Payments are processed securely in GHS through Paystack (Mobile
                  Money and Card). If a paid order fails to deliver due to network
                  maintenance or supplier downtime, please contact support with your
                  Order ID (<span className="mono">SHD-...</span>) for a retry or
                  refund.
                </p>
              </section>

              <section>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 700 }}>
                  4. MTN AFA Registration
                </h2>
                <p style={{ margin: 0, color: "var(--muted)" }}>
                  MTN AFA registration requires accurate Ghana Card details matching
                  the subscriber. Incomplete or mismatched details may delay or
                  prevent activation.
                </p>
              </section>

              <section>
                <h2 style={{ margin: "0 0 6px", fontSize: "1.05rem", fontWeight: 700 }}>
                  5. Support Contact
                </h2>
                <p style={{ margin: 0, color: "var(--muted)" }}>
                  Reach us daily from 7:00 AM to 10:00 PM GMT via WhatsApp (
                  <span className="mono">0246309543</span> /{" "}
                  <span className="mono">0246947549</span>) or email at{" "}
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
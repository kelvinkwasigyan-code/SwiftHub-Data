import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "SWIFTHUB DATA — Ghana Telecom Bundles & Digital Services";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OgImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px",
          background:
            "linear-gradient(125deg, #FFCC00 0%, #FFD633 54%, #93C5FD 85%, #3B82F6 100%)",
          color: "#0F172A",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
            fontSize: "28px",
            fontWeight: 800,
          }}
        >
          <div
            style={{
              width: "56px",
              height: "56px",
              borderRadius: "14px",
              background: "#0F172A",
              color: "#FFCC00",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "24px",
              fontWeight: 900,
            }}
          >
            SH
          </div>
          <span>SWIFTHUB DATA</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div style={{ fontSize: "64px", fontWeight: 900, lineHeight: 1.08 }}>
            90-Day Data Bundles &amp; Digital Services
          </div>
          <div style={{ fontSize: "28px", fontWeight: 600, color: "#1E293B" }}>
            MTN · Telecel · AirtelTigo · Airtime · WAEC/BECE Checkers · TV · AFA
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: "22px",
            fontWeight: 700,
            borderTop: "2px solid rgba(15,23,42,0.2)",
            paddingTop: "24px",
          }}
        >
          <span>Instant MoMo &amp; Card Checkout</span>
          <span>WhatsApp: 0246309543 / 0246947549</span>
        </div>
      </div>
    ),
    size
  );
}
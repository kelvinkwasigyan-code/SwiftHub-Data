/* eslint-disable @next/next/no-page-custom-font */
import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { SplashScreen } from "@/components/SplashScreen";
import { SwiftCareWidget } from "@/components/SwiftCareWidget";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0f172a" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL("https://swifthubdata.com"),
  title: "Swift Hub Data — Ghana Data Bundles & AFA Registration",
  description:
    "Affordable non-expiry MTN, Telecel, and AirtelTigo data bundles plus MTN AFA registration in Ghana with Paystack MoMo & Card checkout.",
  openGraph: {
    title: "Swift Hub Data — Ghana Data Bundles & AFA Registration",
    description:
      "Fast, non-expiry MTN, Telecel & AirtelTigo data bundles plus MTN AFA Registration in Ghana.",
    url: "https://swifthubdata.com",
    siteName: "Swift Hub Data",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Swift Hub Data — Ghana Data Bundles & AFA Registration",
    description:
      "Instant MTN, Telecel & AirtelTigo data bundles and MTN AFA registration in Ghana.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="manifest" href="/manifest.json" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..800;1,9..40,400..800&family=JetBrains+Mono:wght@500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className={plusJakarta.className}>
        <SplashScreen />
        {children}
        <SwiftCareWidget />
      </body>
    </html>
  );
}
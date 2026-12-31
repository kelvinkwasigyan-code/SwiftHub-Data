import type { Metadata } from "next";
import { getUserByStoreSlug } from "@/lib/db";
import { getAppUrl, getEnv } from "@/lib/env";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const agent = await getUserByStoreSlug(slug).catch(() => null);
  const appUrl = getAppUrl(getEnv());
  const storeName = agent?.store_name || `${slug.toUpperCase()} Data Store`;
  const storeUrl = `${appUrl}/shop/${encodeURIComponent(slug)}`;
  const ogImage = agent?.store_logo_url || `${appUrl}/opengraph-image`;

  return {
    title: `${storeName} — 90-Day Data Bundles`,
    description: `Buy fast 90-day MTN, Telecel, and AirtelTigo data bundles from ${storeName}. Instant MoMo & Card checkout.`,
    openGraph: {
      title: `${storeName} — Fast Ghana Data Bundles`,
      description: `Order 90-day MTN, Telecel, and AirtelTigo bundles directly from ${storeName}.`,
      url: storeUrl,
      siteName: storeName,
      images: [{ url: ogImage }],
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${storeName} — Fast Ghana Data Bundles`,
      description: `Instant MTN, Telecel & AirtelTigo data bundles from ${storeName}.`,
      images: [ogImage],
    },
  };
}

export default function AgentShopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
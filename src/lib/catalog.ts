export type NetworkCode = "MTN" | "TELECEL" | "AIRTELTIGO";
export type ServiceType = "DATA" | "AIRTIME" | "CHECKER" | "SUBSCRIPTION" | "AFA";
export type PriceTier = "RETAIL" | "AGENT";

export interface DataPackage {
  code: string;
  network: NetworkCode;
  label?: string;
  name: string;
  volume: string;
  gb: number;
  validity: string;
  priceGhs: number;
  agentPriceGhs: number;
  bundleCode: string;
}

export interface CheckerProduct {
  code: string;
  name: string;
  description: string;
  priceGhs: number;
  agentPriceGhs: number;
}

export interface SubscriptionProduct {
  id: string;
  provider: "DStv" | "GOtv" | "StarTimes";
  name: string;
  duration: string;
  description: string;
  priceGhs: number;
  agentPriceGhs: number;
}

export const MARKUP_GHS = {
  CHECKER: 3.0,
  SUBSCRIPTION: 5.0,
} as const;

export const AFA_CONFIG = {
  bundleCode: "MTN-AFA",
  name: "MTN AFA Registration",
  priceGhs: 20.0,
  agentPriceGhs: 17.5,
  description:
    "Register your MTN SIM on the AFA package using your Ghana Card details for discounted call rates and data.",
} as const;

export const AIRTIME_CONFIG = {
  minGhs: 1,
  maxGhs: 500,
  agentDiscountPercent: 2.0,
} as const;

export const DATA_PACKAGES: DataPackage[] = [
  // MTN — 90-Day Validity
  { code: "mtn-1", network: "MTN", name: "MTN 1GB", volume: "1GB", gb: 1, validity: "90 Days", priceGhs: 5.5, agentPriceGhs: 5.0, bundleCode: "MTN-1GB" },
  { code: "mtn-2", network: "MTN", name: "MTN 2GB", volume: "2GB", gb: 2, validity: "90 Days", priceGhs: 10.5, agentPriceGhs: 9.8, bundleCode: "MTN-2GB" },
  { code: "mtn-3", network: "MTN", name: "MTN 3GB", volume: "3GB", gb: 3, validity: "90 Days", priceGhs: 15.5, agentPriceGhs: 14.5, bundleCode: "MTN-3GB" },
  { code: "mtn-4", network: "MTN", name: "MTN 4GB", volume: "4GB", gb: 4, validity: "90 Days", priceGhs: 20.5, agentPriceGhs: 19.2, bundleCode: "MTN-4GB" },
  { code: "mtn-5", network: "MTN", name: "MTN 5GB", volume: "5GB", gb: 5, validity: "90 Days", priceGhs: 25.0, agentPriceGhs: 23.5, bundleCode: "MTN-5GB" },
  { code: "mtn-6", network: "MTN", name: "MTN 6GB", volume: "6GB", gb: 6, validity: "90 Days", priceGhs: 29.5, agentPriceGhs: 27.8, bundleCode: "MTN-6GB" },
  { code: "mtn-8", network: "MTN", name: "MTN 8GB", volume: "8GB", gb: 8, validity: "90 Days", priceGhs: 38.5, agentPriceGhs: 36.0, bundleCode: "MTN-8GB" },
  { code: "mtn-10", network: "MTN", name: "MTN 10GB", volume: "10GB", gb: 10, validity: "90 Days", priceGhs: 47.0, agentPriceGhs: 44.0, bundleCode: "MTN-10GB" },
  { code: "mtn-15", network: "MTN", name: "MTN 15GB", volume: "15GB", gb: 15, validity: "90 Days", priceGhs: 69.0, agentPriceGhs: 65.0, bundleCode: "MTN-15GB" },
  { code: "mtn-20", network: "MTN", name: "MTN 20GB", volume: "20GB", gb: 20, validity: "90 Days", priceGhs: 90.0, agentPriceGhs: 85.0, bundleCode: "MTN-20GB" },
  { code: "mtn-25", network: "MTN", name: "MTN 25GB", volume: "25GB", gb: 25, validity: "90 Days", priceGhs: 112.0, agentPriceGhs: 106.0, bundleCode: "MTN-25GB" },
  { code: "mtn-30", network: "MTN", name: "MTN 30GB", volume: "30GB", gb: 30, validity: "90 Days", priceGhs: 133.0, agentPriceGhs: 126.0, bundleCode: "MTN-30GB" },
  // Telecel — 90-Day Validity
  { code: "tel-5", network: "TELECEL", name: "Telecel 5GB", volume: "5GB", gb: 5, validity: "90 Days", priceGhs: 23.0, agentPriceGhs: 21.5, bundleCode: "TELECEL-5GB" },
  { code: "tel-10", network: "TELECEL", name: "Telecel 10GB", volume: "10GB", gb: 10, validity: "90 Days", priceGhs: 44.0, agentPriceGhs: 41.5, bundleCode: "TELECEL-10GB" },
  { code: "tel-15", network: "TELECEL", name: "Telecel 15GB", volume: "15GB", gb: 15, validity: "90 Days", priceGhs: 65.0, agentPriceGhs: 61.5, bundleCode: "TELECEL-15GB" },
  { code: "tel-20", network: "TELECEL", name: "Telecel 20GB", volume: "20GB", gb: 20, validity: "90 Days", priceGhs: 85.0, agentPriceGhs: 80.5, bundleCode: "TELECEL-20GB" },
  { code: "tel-30", network: "TELECEL", name: "Telecel 30GB", volume: "30GB", gb: 30, validity: "90 Days", priceGhs: 125.0, agentPriceGhs: 118.0, bundleCode: "TELECEL-30GB" },
  // AirtelTigo (AT iShare) — 90-Day Validity
  { code: "at-1", network: "AIRTELTIGO", label: "AT iShare", name: "AirtelTigo 1GB", volume: "1GB", gb: 1, validity: "90 Days", priceGhs: 4.8, agentPriceGhs: 4.4, bundleCode: "AT-1GB" },
  { code: "at-2", network: "AIRTELTIGO", label: "AT iShare", name: "AirtelTigo 2GB", volume: "2GB", gb: 2, validity: "90 Days", priceGhs: 9.5, agentPriceGhs: 8.8, bundleCode: "AT-2GB" },
  { code: "at-3", network: "AIRTELTIGO", label: "AT iShare", name: "AirtelTigo 3GB", volume: "3GB", gb: 3, validity: "90 Days", priceGhs: 14.0, agentPriceGhs: 13.0, bundleCode: "AT-3GB" },
  { code: "at-5", network: "AIRTELTIGO", label: "AT iShare", name: "AirtelTigo 5GB", volume: "5GB", gb: 5, validity: "90 Days", priceGhs: 22.5, agentPriceGhs: 21.0, bundleCode: "AT-5GB" },
  { code: "at-10", network: "AIRTELTIGO", label: "AT iShare", name: "AirtelTigo 10GB", volume: "10GB", gb: 10, validity: "90 Days", priceGhs: 43.0, agentPriceGhs: 40.5, bundleCode: "AT-10GB" },
  { code: "at-15", network: "AIRTELTIGO", label: "AT iShare", name: "AirtelTigo 15GB", volume: "15GB", gb: 15, validity: "90 Days", priceGhs: 63.0, agentPriceGhs: 59.5, bundleCode: "AT-15GB" },
  { code: "at-20", network: "AIRTELTIGO", label: "AT iShare", name: "AirtelTigo 20GB", volume: "20GB", gb: 20, validity: "90 Days", priceGhs: 82.0, agentPriceGhs: 77.5, bundleCode: "AT-20GB" },
];

export const SIMULATED_CHECKERS: CheckerProduct[] = [
  { code: "WAEC", name: "WAEC Result Checker", description: "Instant Serial & PIN for WASSCE / NOVDEC.", priceGhs: 18.0, agentPriceGhs: 16.5 },
  { code: "BECE", name: "BECE Result Checker", description: "Instant Serial & PIN for BECE / CSSPS placement.", priceGhs: 18.0, agentPriceGhs: 16.5 },
];

export const SIMULATED_SUBSCRIPTIONS: SubscriptionProduct[] = [
  { id: "DSTV-PADI", provider: "DStv", name: "DStv Padi (1 Month)", duration: "30 Days", description: "DStv Padi monthly TV bouquet renewal.", priceGhs: 65.0, agentPriceGhs: 62.0 },
  { id: "DSTV-COMPACT", provider: "DStv", name: "DStv Compact (1 Month)", duration: "30 Days", description: "DStv Compact monthly TV bouquet renewal.", priceGhs: 215.0, agentPriceGhs: 208.0 },
  { id: "GOTV-SUPA", provider: "GOtv", name: "GOtv Supa (1 Month)", duration: "30 Days", description: "GOtv Supa monthly TV bouquet renewal.", priceGhs: 115.0, agentPriceGhs: 110.0 },
  { id: "STARTIMES-SMART", provider: "StarTimes", name: "StarTimes Smart (1 Month)", duration: "30 Days", description: "StarTimes Smart monthly TV bouquet renewal.", priceGhs: 75.0, agentPriceGhs: 71.0 },
];

export function toPesewas(ghs: number): number {
  return Math.round(ghs * 100);
}

export function mapNetworkToSupplier(network: NetworkCode): "YELLO" | "TELECEL" | "AT_PREMIUM" {
  switch (network) {
    case "MTN":
      return "YELLO";
    case "TELECEL":
      return "TELECEL";
    case "AIRTELTIGO":
      return "AT_PREMIUM";
  }
}

export function normalizeGhanaPhone(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-()]/g, "");
  if (/^0\d{9}$/.test(cleaned)) return cleaned;
  if (/^\+?233\d{9}$/.test(cleaned)) return "0" + cleaned.slice(-9);
  return null;
}

export function findDataPackage(code: string): DataPackage | undefined {
  return DATA_PACKAGES.find((p) => p.code === code || p.bundleCode === code);
}
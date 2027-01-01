import { NextResponse } from "next/server";
import {
  mapNetworkToSupplier,
  normalizeGhanaPhone,
  type NetworkCode,
} from "@/lib/catalog";
import { verifyRecipientNumber } from "@/lib/bundleServer";
import { getEnv, getFulfillmentMode } from "@/lib/env";

export const dynamic = "force-dynamic";

const PREFIX_NETWORK_MAP: Array<{ network: NetworkCode; prefixes: string[] }> = [
  { network: "MTN", prefixes: ["024", "054", "055", "059", "053", "025"] },
  { network: "TELECEL", prefixes: ["020", "050"] },
  { network: "AIRTELTIGO", prefixes: ["027", "057", "026", "056"] },
];

function inferNetworkFromPhone(phone: string): NetworkCode {
  const prefix = phone.slice(0, 3);
  const found = PREFIX_NETWORK_MAP.find((entry) => entry.prefixes.includes(prefix));
  return found?.network || "MTN";
}

function normalizeNetworkInput(raw: string | undefined, phone: string): NetworkCode {
  const u = (raw || "").trim().toUpperCase();
  if (u === "TELECEL") return "TELECEL";
  if (u === "AIRTELTIGO" || u === "AT" || u === "AT_PREMIUM") return "AIRTELTIGO";
  if (u === "MTN" || u === "YELLO") return "MTN";
  return inferNetworkFromPhone(phone);
}

function maskAccountName(name: string | undefined | null): string | null {
  const clean = (name || "").trim().replace(/\s+/g, " ");
  if (!clean) return null;
  const parts = clean.split(" ");
  return parts
    .map((part, idx) => {
      if (idx === 0 || part.length <= 2) return part;
      return `${part[0]}${"*".repeat(Math.min(3, part.length - 1))}`;
    })
    .join(" ");
}

// Lightweight per-IP rate limit: 12 requests per 60 seconds
const rateBuckets = new Map<string, number[]>();
const RATE_LIMIT = 12;
const WINDOW_MS = 60_000;

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (rateBuckets.get(ip) || []).filter((ts) => now - ts < WINDOW_MS);
  if (hits.length >= RATE_LIMIT) {
    rateBuckets.set(ip, hits);
    return true;
  }
  hits.push(now);
  rateBuckets.set(ip, hits);
  return false;
}

export async function POST(req: Request) {
  try {
    const ip =
      req.headers.get("cf-connecting-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "local";

    if (isRateLimited(ip)) {
      return NextResponse.json(
        { error: "Too many checks. Please wait a minute and try again." },
        { status: 429 }
      );
    }

    const body = (await req.json()) as {
      phone_number?: string;
      network?: string;
    };

    const normalized = normalizeGhanaPhone(body.phone_number || "");
    if (!normalized) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit Ghanaian phone number." },
        { status: 400 }
      );
    }

    const network = normalizeNetworkInput(body.network, normalized);
    const supplierNetwork = mapNetworkToSupplier(network);

    const env = getEnv();
    const mode = getFulfillmentMode(env);

    if (mode !== "API" || !env.BUNDLE_SERVER_API_KEY) {
      return NextResponse.json({
        ok: true,
        verified: true,
        servable: true,
        simulated: true,
        phone_number: normalized,
        network,
        verification_status: "verified",
        account_name: null,
        message: `Number looks valid for ${network} data (simulated mode).`,
      });
    }

    const res = await verifyRecipientNumber(env, {
      phone_number: normalized,
      network: supplierNetwork,
    });

    const nested = (res.data as { data?: Record<string, unknown> }).data || res.data;
    const verified = Boolean(nested.verified);
    const servable =
      nested.servable !== undefined ? Boolean(nested.servable) : verified;
    const rawName =
      typeof nested.account_name === "string" ? nested.account_name : null;
    const maskedName = maskAccountName(rawName);
    const verificationStatus = String(
      nested.verification_status || (verified ? "verified" : "unverified")
    );
    const resolvedNetwork = String(nested.network || network);
    const message =
      verified && servable
        ? maskedName
          ? `Verified for ${resolvedNetwork} data · ${maskedName}`
          : `Verified to receive ${resolvedNetwork} data.`
        : typeof nested.message === "string" && nested.message.trim()
        ? nested.message
        : `Could not confirm this number can receive ${resolvedNetwork} data.`;

    return NextResponse.json(
      {
        ok: res.ok,
        status: res.status,
        phone_number: normalized,
        network: resolvedNetwork,
        verified,
        servable,
        verification_status: verificationStatus,
        account_name: maskedName,
        message,
      },
      { status: res.ok ? 200 : res.status }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Phone verification failed" },
      { status: 500 }
    );
  }
}
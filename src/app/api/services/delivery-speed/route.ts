import { NextResponse } from "next/server";
import { getNetworkLocks, getSupabase } from "@/lib/db";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

interface CarrierSpeed {
  network: "MTN" | "TELECEL" | "AIRTELTIGO";
  label: string;
  avgSeconds: number | null;
  lastSeconds: number | null;
  sampleCount: number;
  status: "ONLINE" | "PAUSED";
  formatted: string;
}

function formatDuration(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec) || sec <= 0) return "Active";
  if (sec < 60) return `${Math.round(sec)}s`;
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${hrs}h ${m}m` : `${hrs}h`;
  }
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return Math.round(sorted[mid]);
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

async function fetchBundleServerLockedNetworks(): Promise<Set<string>> {
  const locked = new Set<string>();
  const env = getEnv();
  const apiKey = env.BUNDLE_SERVER_API_KEY;
  if (!apiKey) return locked;

  const baseUrl = (env.BUNDLE_SERVER_BASE_URL || "https://bundleserver.com").replace(
    /\/+$/,
    ""
  );
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${baseUrl}/api/v1/status`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return locked;
    const json = (await res.json()) as {
      data?: {
        all_paused?: boolean;
        networks?: Record<
          string,
          { locked?: boolean; status?: string }
        >;
      };
    };

    const data = json.data;
    if (!data) return locked;
    if (data.all_paused) {
      locked.add("MTN");
      locked.add("TELECEL");
      locked.add("AIRTELTIGO");
      return locked;
    }

    const map: Record<string, "MTN" | "TELECEL" | "AIRTELTIGO"> = {
      YELLO: "MTN",
      MTN: "MTN",
      TELECEL: "TELECEL",
      AT_PREMIUM: "AIRTELTIGO",
      AIRTELTIGO: "AIRTELTIGO",
    };

    for (const [key, info] of Object.entries(data.networks || {})) {
      const normalized = map[key.toUpperCase()];
      if (!normalized) continue;
      if (info.locked || (info.status && info.status.toLowerCase() !== "active")) {
        locked.add(normalized);
      }
    }
  } catch {
    // Graceful fallback to local network_locks when upstream status times out
  } finally {
    clearTimeout(timeout);
  }
  return locked;
}

export async function GET() {
  try {
    const supabase = getSupabase();
    const [ordersRes, locks, bsLocked] = await Promise.all([
      supabase
        .from("orders")
        .select("network, status, paid_at, created_at, updated_at")
        .eq("service_type", "DATA")
        .eq("status", "DELIVERED")
        .order("updated_at", { ascending: false })
        .limit(100),
      getNetworkLocks(),
      fetchBundleServerLockedNetworks(),
    ]);

    const rows = (ordersRes.data || []) as Array<{
      network: string | null;
      paid_at: string | null;
      created_at: string;
      updated_at: string;
    }>;

    const lockedSet = new Set<string>([
      ...locks
        .filter((l) => l.is_locked)
        .map((l) => (l.network || "").toUpperCase()),
      ...bsLocked,
    ]);

    const targets: Array<{ network: "MTN" | "TELECEL" | "AIRTELTIGO"; label: string }> = [
      { network: "MTN", label: "MTN" },
      { network: "TELECEL", label: "Telecel" },
      { network: "AIRTELTIGO", label: "AT" },
    ];

    const carriers: CarrierSpeed[] = targets.map(({ network, label }) => {
      const durations: number[] = [];
      for (const r of rows) {
        if ((r.network || "").toUpperCase() !== network) continue;
        const startMs = new Date(r.paid_at || r.created_at).getTime();
        const endMs = new Date(r.updated_at).getTime();
        const diffSec = (endMs - startMs) / 1000;
        // Ignore stale manual batch-sync artifacts (> 1 hour)
        if (Number.isFinite(diffSec) && diffSec > 0 && diffSec <= 3600) {
          durations.push(diffSec);
          if (durations.length >= 10) break;
        }
      }

      const medianSeconds = computeMedian(durations);
      const lastSeconds = durations.length > 0 ? Math.round(durations[0]) : null;
      const paused = lockedSet.has(network);

      return {
        network,
        label,
        avgSeconds: medianSeconds,
        lastSeconds,
        sampleCount: durations.length,
        status: paused ? "PAUSED" : "ONLINE",
        formatted: paused ? "Paused" : formatDuration(medianSeconds),
      };
    });

    return NextResponse.json(
      { updatedAt: new Date().toISOString(), carriers },
      {
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load delivery speed" },
      { status: 500 }
    );
  }
}
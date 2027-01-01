import { NextResponse } from "next/server";
import { getNetworkLocks, getSupabase } from "@/lib/db";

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
  if (sec === null || !Number.isFinite(sec) || sec <= 0) return "—";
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

export async function GET() {
  try {
    const supabase = getSupabase();
    const [ordersRes, locks] = await Promise.all([
      supabase
        .from("orders")
        .select("network, status, paid_at, created_at, updated_at")
        .eq("service_type", "DATA")
        .eq("status", "DELIVERED")
        .order("updated_at", { ascending: false })
        .limit(100),
      getNetworkLocks(),
    ]);

    const rows = (ordersRes.data || []) as Array<{
      network: string | null;
      paid_at: string | null;
      created_at: string;
      updated_at: string;
    }>;

    const lockedSet = new Set(
      locks.filter((l) => l.is_locked).map((l) => (l.network || "").toUpperCase())
    );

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
        if (Number.isFinite(diffSec) && diffSec > 0 && diffSec < 24 * 3600) {
          durations.push(diffSec);
          if (durations.length >= 10) break;
        }
      }

      const avgSeconds =
        durations.length > 0
          ? Math.round(durations.reduce((s, v) => s + v, 0) / durations.length)
          : null;
      const lastSeconds = durations.length > 0 ? Math.round(durations[0]) : null;
      const paused = lockedSet.has(network);

      return {
        network,
        label,
        avgSeconds,
        lastSeconds,
        sampleCount: durations.length,
        status: paused ? "PAUSED" : "ONLINE",
        formatted: paused ? "Paused" : formatDuration(avgSeconds),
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
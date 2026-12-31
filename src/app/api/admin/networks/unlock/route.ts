import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { unlockNetwork } from "@/lib/db";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as { network?: string };
    const network = (body.network || "").trim();
    if (!network) {
      return NextResponse.json({ error: "Network is required" }, { status: 400 });
    }

    await unlockNetwork(network);
    return NextResponse.json({ ok: true, network });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unlock failed" },
      { status: 500 }
    );
  }
}
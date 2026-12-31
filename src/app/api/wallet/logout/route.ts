import { NextResponse } from "next/server";
import { WALLET_SESSION_COOKIE } from "@/lib/walletAuth";

export const dynamic = "force-dynamic";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(WALLET_SESSION_COOKIE);
  return res;
}
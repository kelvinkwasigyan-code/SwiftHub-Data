import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getAdminSetting } from "@/lib/adminDb";
import { getEnv } from "@/lib/env";
import { verifySecretValue } from "@/lib/walletAuth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const env = getEnv();
    if (!isAdminAuthorized(req, env)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as { password?: string };
    const provided = (body.password || "").trim();
    if (!provided) {
      return NextResponse.json({ error: "Password is required." }, { status: 400 });
    }

    const overrideHash = await getAdminSetting<{ hash: string }>("admin_password_hash");
    let ok = false;
    if (overrideHash?.hash) {
      ok = verifySecretValue(provided, overrideHash.hash);
    }
    if (!ok && env.ADMIN_PASSWORD) {
      const a = crypto.createHash("sha256").update(env.ADMIN_PASSWORD).digest();
      const b = crypto.createHash("sha256").update(provided).digest();
      ok = crypto.timingSafeEqual(a, b);
    }

    if (!ok) {
      return NextResponse.json({ error: "Incorrect Admin password." }, { status: 401 });
    }

    return NextResponse.json({ unlocked: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unlock failed" },
      { status: 500 }
    );
  }
}
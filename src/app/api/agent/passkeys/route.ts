import { NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth";
import { listUserPasskeys } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const keys = await listUserPasskeys(session.userId);
    // Never expose public_key to the client
    return NextResponse.json({
      passkeys: keys.map((k) => ({
        id: k.id,
        device_name: k.device_name,
        created_at: k.created_at,
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list passkeys" },
      { status: 500 }
    );
  }
}
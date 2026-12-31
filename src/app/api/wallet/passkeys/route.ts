import { NextResponse } from "next/server";
import { getWalletSessionFromCookies } from "@/lib/walletAuth";
import { listWalletPasskeys } from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getWalletSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const keys = await listWalletPasskeys(session.phoneNumber);
    // Never expose public_key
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
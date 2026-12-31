import { NextResponse } from "next/server";
import { getWalletSessionFromCookies } from "@/lib/walletAuth";
import { deleteWalletPasskey } from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getWalletSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    await deleteWalletPasskey(id, session.phoneNumber);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete passkey" },
      { status: 500 }
    );
  }
}
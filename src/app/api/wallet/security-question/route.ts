import { NextResponse } from "next/server";
import {
  getWalletSessionFromCookies,
  hashSecretValue,
  hashSecurityAnswer,
  verifySecretValue,
} from "@/lib/walletAuth";
import {
  getWalletByPhone,
  sanitizeWalletProfile,
  updateWalletFields,
} from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getWalletSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const wallet = await getWalletByPhone(session.phoneNumber);
    if (!wallet) {
      return NextResponse.json({ error: "Wallet not found" }, { status: 404 });
    }

    const body = (await req.json()) as {
      securityQuestion?: string;
      securityAnswer?: string;
      currentPin?: string;
      newPin?: string;
    };

    const updates: Record<string, unknown> = {};

    if (body.securityQuestion?.trim() || body.securityAnswer?.trim()) {
      const q = (body.securityQuestion || "").trim();
      const a = (body.securityAnswer || "").trim();
      if (q.length < 5 || a.length < 2) {
        return NextResponse.json(
          { error: "Provide a valid security question and answer." },
          { status: 400 }
        );
      }
      updates.security_question = q.slice(0, 140);
      updates.security_answer_hash = hashSecurityAnswer(a);
    }

    if (body.newPin?.trim()) {
      const currentPin = (body.currentPin || "").trim();
      const newPin = body.newPin.trim();
      if (!verifySecretValue(currentPin, wallet.pin_hash)) {
        return NextResponse.json(
          { error: "Current PIN is incorrect." },
          { status: 400 }
        );
      }
      if (!/^\d{4,6}$/.test(newPin)) {
        return NextResponse.json(
          { error: "New PIN must be 4 to 6 digits." },
          { status: 400 }
        );
      }
      updates.pin_hash = hashSecretValue(newPin);
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "No changes provided." },
        { status: 400 }
      );
    }

    const updated = await updateWalletFields(wallet.phone_number, updates);
    return NextResponse.json({ wallet: sanitizeWalletProfile(updated) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update security settings" },
      { status: 500 }
    );
  }
}
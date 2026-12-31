import { NextResponse } from "next/server";
import { normalizeGhanaPhone } from "@/lib/catalog";
import { checkRateLimit } from "@/lib/rateLimit";
import { hashSecretValue, verifySecurityAnswer } from "@/lib/walletAuth";
import { getWalletByPhone, updateWalletFields } from "@/lib/walletDb";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for") || "local";
    const body = (await req.json()) as {
      phoneNumber?: string;
      securityAnswer?: string;
      newPin?: string;
      fetchQuestionOnly?: boolean;
    };

    const phone = normalizeGhanaPhone(body.phoneNumber || "");
    if (!phone) {
      return NextResponse.json(
        { error: "Enter a valid 10-digit Ghana phone number." },
        { status: 400 }
      );
    }

    const wallet = await getWalletByPhone(phone);
    if (!wallet || !wallet.security_question || !wallet.security_answer_hash) {
      return NextResponse.json(
        { error: "No recovery question configured for this wallet." },
        { status: 404 }
      );
    }

    if (body.fetchQuestionOnly) {
      return NextResponse.json({ securityQuestion: wallet.security_question });
    }

    const rl = checkRateLimit(`wallet-reset:${ip}:${phone}`, 5, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many reset attempts. Please wait a minute." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const answer = (body.securityAnswer || "").trim();
    const newPin = (body.newPin || "").trim();
    if (!verifySecurityAnswer(answer, wallet.security_answer_hash)) {
      return NextResponse.json(
        { error: "Incorrect security answer." },
        { status: 401 }
      );
    }

    if (!/^\d{4,6}$/.test(newPin)) {
      return NextResponse.json(
        { error: "New PIN must be 4 to 6 digits." },
        { status: 400 }
      );
    }

    await updateWalletFields(phone, { pin_hash: hashSecretValue(newPin) });
    return NextResponse.json({ ok: true, message: "PIN reset successfully. You can now sign in." });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "PIN reset failed" },
      { status: 500 }
    );
  }
}
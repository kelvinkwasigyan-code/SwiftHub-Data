import { NextResponse } from "next/server";
import { normalizeGhanaPhone } from "@/lib/catalog";
import { verifyRecipientNumber } from "@/lib/bundleServer";
import { getEnv, getFulfillmentMode } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      phone_number?: string;
      network?: string;
    };

    const normalized = normalizeGhanaPhone(body.phone_number || "");
    if (!normalized) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit Ghanaian phone number." },
        { status: 400 }
      );
    }

    const env = getEnv();
    const mode = getFulfillmentMode(env);

    if (mode !== "API") {
      return NextResponse.json({
        ok: true,
        verified: true,
        simulated: true,
        phone_number: normalized,
        network: body.network || "MTN",
      });
    }

    const res = await verifyRecipientNumber(env, {
      phone_number: normalized,
      network: body.network || "MTN",
    });

    return NextResponse.json(
      {
        ok: res.ok,
        status: res.status,
        phone_number: normalized,
        ...res.data,
      },
      { status: res.ok ? 200 : res.status }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Phone verification failed" },
      { status: 500 }
    );
  }
}
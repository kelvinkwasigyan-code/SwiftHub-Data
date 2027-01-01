import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { stepCountIs, streamText, tool } from "ai";
import { z } from "zod";
import { getAdminSetting } from "@/lib/adminDb";
import {
  AFA_CONFIG,
  DATA_PACKAGES,
  SIMULATED_CHECKERS,
  SIMULATED_SUBSCRIPTIONS,
  normalizeGhanaPhone,
  type NetworkCode,
} from "@/lib/catalog";
import { getNetworkLocks, getOrderById, getSupabase } from "@/lib/db";
import { checkRateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

interface IncomingMessage {
  role: "user" | "assistant";
  content: string;
}

interface PricingOverrides {
  retail?: Record<string, number>;
  agent?: Record<string, number>;
}

function maskPhone(phone: string | null): string {
  if (!phone || phone.length < 7) return "***";
  return `${phone.slice(0, 3)}****${phone.slice(-3)}`;
}

function friendlyStatus(status: string): { label: string; eta: string } {
  switch (status) {
    case "DELIVERED":
      return { label: "Delivered", eta: "Completed" };
    case "PAID_PROCESSING":
    case "PROCESSING_SUPPLIER":
      return { label: "Processing", eta: "Usually completes in 1–5 minutes" };
    case "AWAITING_DISPATCH":
      return { label: "Queued", eta: "Queued for dispatch — will deliver shortly" };
    case "FAILED_DELIVERY":
      return {
        label: "Failed / Refunded",
        eta: "Contact WhatsApp support (0246309543) if you need assistance",
      };
    default:
      return { label: "Pending Payment", eta: "Awaiting payment confirmation" };
  }
}

async function lookupOrderSafe(referenceOrPhone: string) {
  const raw = referenceOrPhone.trim();
  if (!raw) return { found: false, message: "Please provide an Order ID or phone number." };

  if (raw.toUpperCase().startsWith("SHD-")) {
    const order = await getOrderById(raw.toUpperCase());
    if (!order) {
      return { found: false, message: `No order found matching ${raw.toUpperCase()}.` };
    }
    const info = friendlyStatus(order.status);
    return {
      found: true,
      orders: [
        {
          reference: order.id,
          package: order.package_name,
          recipientPhone: maskPhone(order.recipient_phone),
          status: info.label,
          eta: info.eta,
          createdAt: order.created_at,
        },
      ],
    };
  }

  const normalized = normalizeGhanaPhone(raw);
  if (!normalized) {
    return {
      found: false,
      message: "Enter a valid Order ID (e.g. SHD-...) or 10-digit Ghana phone number.",
    };
  }

  const supabase = getSupabase();
  const { data } = await supabase
    .from("orders")
    .select("id, package_name, recipient_phone, status, created_at")
    .eq("recipient_phone", normalized)
    .order("created_at", { ascending: false })
    .limit(3);

  const rows = (data as Array<{
    id: string;
    package_name: string;
    recipient_phone: string | null;
    status: string;
    created_at: string;
  }>) ?? [];

  if (rows.length === 0) {
    return {
      found: false,
      message: `No recent orders found for ${maskPhone(normalized)}.`,
    };
  }

  return {
    found: true,
    orders: rows.map((o) => {
      const info = friendlyStatus(o.status);
      return {
        reference: o.id,
        package: o.package_name,
        recipientPhone: maskPhone(o.recipient_phone),
        status: info.label,
        eta: info.eta,
        createdAt: o.created_at,
      };
    }),
  };
}

async function getLivePricesSafe(network?: string) {
  const [overrides, locks] = await Promise.all([
    getAdminSetting<PricingOverrides>("pricing_overrides"),
    getNetworkLocks(),
  ]);

  const target = network?.toUpperCase() as NetworkCode | undefined;
  const filtered = target
    ? DATA_PACKAGES.filter((p) => p.network === target)
    : DATA_PACKAGES;

  const lockMap = new Map(locks.map((l) => [l.network, l]));
  return {
    networks: ["MTN", "TELECEL", "AIRTELTIGO"].map((n) => {
      const l = lockMap.get(n);
      return {
        network: n,
        status: l?.is_locked ? "MAINTENANCE" : "ONLINE",
        maintenanceMessage: l?.is_locked ? l.maintenance_message : null,
      };
    }),
    packages: filtered.slice(0, 18).map((p) => ({
      network: p.network,
      volume: p.volume,
      validity: p.validity,
      priceGhs: overrides?.retail?.[p.bundleCode] ?? p.priceGhs,
    })),
    afaPriceGhs: AFA_CONFIG.priceGhs,
    checkers: SIMULATED_CHECKERS.map((c) => ({
      name: c.name,
      priceGhs: c.priceGhs,
    })),
    subscriptions: SIMULATED_SUBSCRIPTIONS.slice(0, 4).map((s) => ({
      name: s.name,
      priceGhs: s.priceGhs,
    })),
  };
}

async function getDeliveryStatusSafe() {
  const locks = await getNetworkLocks();
  const locked = locks.filter((l) => l.is_locked);
  return {
    averageSpeed: "1–5 minutes for MTN, Telecel & AirtelTigo data bundles; instant for Checkers & TV.",
    allOnline: locked.length === 0,
    lockedNetworks: locked.map((l) => ({
      network: l.network,
      message: l.maintenance_message || "Temporarily paused for maintenance.",
    })),
  };
}

async function runLocalFallback(userText: string): Promise<string> {
  const q = userText.toLowerCase();

  const refMatch = userText.match(/SHD-[A-Z0-9-]+/i);
  const phoneMatch = userText.match(/0\d{9}/);
  if (refMatch || phoneMatch || q.includes("track") || q.includes("order status")) {
    const query = refMatch?.[0] || phoneMatch?.[0];
    if (query) {
      const res = await lookupOrderSafe(query);
      if (res.found && res.orders) {
        const lines = res.orders.map(
          (o) => `• ${o.reference} (${o.package}) — ${o.status}. ${o.eta}`
        );
        return `Here is what I found:\n${lines.join("\n")}`;
      }
      return res.message || "I couldn't find an order with that reference.";
    }
    return "To track your order, reply with your Order ID (e.g. SHD-...) or your 10-digit Ghana phone number, or tap Track Order on the storefront.";
  }

  if (q.includes("afa")) {
    const data = await getLivePricesSafe("MTN");
    return `MTN AFA Registration (GHS ${data.afaPriceGhs.toFixed(2)}):\n• Open the AFA tab on the storefront and tap Register.\n• Required details: MTN Phone Number, Full Name, Ghana Card ID (GHA-...), Date of Birth, Town, and Occupation.`;
  }

  if (q.includes("checker") || q.includes("waec") || q.includes("bece") || q.includes("wassce") || q.includes("pin") && q.includes("result")) {
    const data = await getLivePricesSafe();
    const list = data.checkers.map((c) => `• ${c.name}: GHS ${c.priceGhs.toFixed(2)}`).join("\n");
    return `WAEC / BECE Result Checkers:\n${list}\n• Serial Number & PIN appear instantly after payment, and can be unlocked anytime in Track Order with your email.`;
  }

  if (q.includes("tv") || q.includes("dstv") || q.includes("gotv") || q.includes("startimes") || q.includes("smartcard")) {
    const data = await getLivePricesSafe();
    const list = data.subscriptions.map((s) => `• ${s.name}: GHS ${s.priceGhs.toFixed(2)}`).join("\n");
    return `TV Subscriptions:\n${list}\n• Select the TV tab, enter your Smartcard / IUC number, and pay via Paystack or 1-Tap Wallet.`;
  }

  if (q.includes("refund") || q.includes("wrong") || q.includes("turbonet") || q.includes("policy") || q.includes("owe") || q.includes("ported")) {
    return "Important Order & Refund Policy:\n• Double-check your 10-digit number — no refunds for wrong numbers once delivered.\n• MTN numbers must not owe airtime and must not be Turbonet SIMs.\n• Ported numbers are supported: always select the SIM's current network.\n• Wallet orders rejected by a carrier before delivery are auto-refunded instantly.";
  }

  if (q.includes("receipt") || q.includes("pdf") || q.includes("fee") || q.includes("paystack")) {
    return "Payments & PDF Receipts:\n• Guest checkout uses Paystack MoMo & Card (Paystack fee is shown before payment).\n• Paying with Customer Wallet has zero Paystack fee at checkout.\n• Download your PDF receipt right after payment or anytime in Track Order.";
  }

  if (q.includes("price") || q.includes("bundle") || q.includes("mtn") || q.includes("telecel") || q.includes("airteltigo")) {
    const net = q.includes("telecel")
      ? "TELECEL"
      : q.includes("airteltigo") || q.includes("at")
      ? "AIRTELTIGO"
      : q.includes("mtn")
      ? "MTN"
      : undefined;
    const data = await getLivePricesSafe(net);
    const sample = data.packages
      .slice(0, 6)
      .map((p) => `• ${p.network} ${p.volume} (${p.validity}): GHS ${p.priceGhs.toFixed(2)}`)
      .join("\n");
    return `Current 90-Day Data Prices:\n${sample}\n• MTN AFA Registration: GHS ${data.afaPriceGhs.toFixed(2)}\nTap any bundle card on the storefront to buy instantly.`;
  }

  if (q.includes("speed") || q.includes("deliver") || q.includes("long") || q.includes("maintenance") || q.includes("status")) {
    const status = await getDeliveryStatusSafe();
    if (status.lockedNetworks.length > 0) {
      const notices = status.lockedNetworks
        .map((l) => `• ${l.network}: ${l.message}`)
        .join("\n");
      return `Delivery speed: ${status.averageSpeed}\n\nActive maintenance notices:\n${notices}`;
    }
    return `All networks (MTN, Telecel & AirtelTigo) are online!\n${status.averageSpeed}`;
  }

  if (q.includes("wallet") || q.includes("deposit") || q.includes("passkey") || q.includes("forgot") || q.includes("pin")) {
    return "Customer Wallet Guide:\n• Open Menu → Customer Wallet to sign in or create a wallet with your 10-digit phone + 4–6 digit PIN.\n• Deposit via MoMo/Card (GHS 5–5,000) for instant 1-Tap checkout.\n• In Security & Settings, add a Passkey (Face ID / Touch ID) and set a Security Question to reset a forgotten PIN.";
  }

  if (q.includes("agent") || q.includes("reseller") || q.includes("refer") || q.includes("commission") || q.includes("payout") || q.includes("withdraw")) {
    return "Agent & Reseller Program (/agent):\n• Register free to get discounted reseller rates and single-order Stock Wallet dispatch.\n• Unlock your own branded storefront (/shop/your-slug), set custom selling prices, and withdraw profits to MoMo (min GHS 5.00).\n• Share your referral link to earn commissions.";
  }

  if (q.includes("support") || q.includes("contact") || q.includes("whatsapp") || q.includes("human") || q.includes("email") || q.includes("hour")) {
    return "SWIFTHUB DATA Support:\n• WhatsApp: https://wa.me/233246309543 (0246309543) or 0246947549\n• Email: support@swifthubdata.com\n• Hours: Daily 7:00 AM – 10:00 PM GMT";
  }

  return "Hi! I'm SwiftCare from SWIFTHUB DATA.\nI can help you with:\n• Order tracking (send your SHD-... ID or phone number)\n• Live 90-day prices, MTN AFA, WAEC Checkers & TV\n• Customer Wallet, Passkeys, PIN reset & Agent registration\n\nHuman support: https://wa.me/233246309543 (0246309543 / 0246947549, 7 AM – 10 PM GMT).";
}

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for") || "local";
    const rl = checkRateLimit(`chat:${ip}`, 20, 60_000);
    if (!rl.allowed) {
      return new Response(
        "You're sending messages a little too fast. Please wait a moment and try again.",
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const body = (await req.json()) as {
      messages?: Array<{ role?: string; content?: string }>;
      prompt?: string;
    };

    const sanitizedMessages: IncomingMessage[] = [];
    if (Array.isArray(body.messages)) {
      const recent = body.messages.slice(-12);
      for (const m of recent) {
        if (
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string" &&
          m.content.trim()
        ) {
          sanitizedMessages.push({
            role: m.role,
            content: m.content.trim().slice(0, 1000),
          });
        }
      }
    } else if (typeof body.prompt === "string" && body.prompt.trim()) {
      sanitizedMessages.push({
        role: "user",
        content: body.prompt.trim().slice(0, 1000),
      });
    }

    if (sanitizedMessages.length === 0) {
      return new Response("Please type a message so I can help.", { status: 400 });
    }

    const latestUserMsg =
      [...sanitizedMessages].reverse().find((m) => m.role === "user")?.content || "";

    const apiKey =
      process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;

    if (!apiKey) {
      const reply = await runLocalFallback(latestUserMsg);
      return new Response(reply, {
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    const [pricing, delivery] = await Promise.all([
      getLivePricesSafe(),
      getDeliveryStatusSafe(),
    ]);

    const systemPrompt = `You are SwiftCare, the friendly, knowledgeable customer support assistant for SWIFTHUB DATA in Ghana.
Store products & live prices:
- 90-Day Data Bundles (MTN, Telecel, AirtelTigo — 90-day validity, NOT non-expiry): ${JSON.stringify(pricing.packages)}
- MTN AFA Registration: GHS ${pricing.afaPriceGhs.toFixed(2)} (requires MTN phone, Full Name, Ghana Card ID, DOB, Town, Occupation)
- WAEC/BECE Result Checkers: ${JSON.stringify(pricing.checkers)} (instant Serial + PIN; also retrievable via Track Order with email)
- TV Subscriptions: ${JSON.stringify(pricing.subscriptions)} (requires Smartcard / IUC number)

Live delivery & outages:
- Average delivery speed: ${delivery.averageSpeed}
- Active maintenance locks: ${
      delivery.lockedNetworks.length > 0
        ? JSON.stringify(delivery.lockedNetworks)
        : "None (all networks online)"
    }

Complete System Knowledge:
- Checkout & Receipts: Guest checkout uses Paystack MoMo & Card (fee shown clearly before payment). Customer Wallet 1-Tap checkout has zero Paystack fee. PDF receipts can be downloaded right after payment or in Track Order.
- Customer Wallet: Open Menu -> Customer Wallet to register with a 10-digit Ghana phone + 4-6 digit PIN (+ optional email). Deposit GHS 5–5,000 via MoMo/Card. Supports WebAuthn Passkeys (Face ID/Touch ID) and Security Question PIN reset in Security & Settings. Wallet orders rejected before delivery auto-refund once.
- Order Rules & Refund Policy: Double-check the 10-digit number — no refunds for wrong numbers once delivered. MTN SIMs must not owe airtime and must not be Turbonet SIMs. Do not place duplicate orders for the same number while one is processing. Ported numbers are allowed (select the SIM's current network).
- Agent / Reseller Program (/agent): Free registration, discounted reseller rates, single-order Stock Wallet dispatch (Paystack deposit has 4% fee), dedicated Agent Storefront (/shop/slug) unlocked with a one-time fee, custom selling prices, MoMo profit withdrawals (min GHS 5.00), and referral commissions.
- Human Escalation: WhatsApp 0246309543 or 0246947549 (https://wa.me/233246309543), Email support@swifthubdata.com, Daily 7:00 AM – 10:00 PM GMT.

STRICT RULES:
1. Keep replies concise, warm, and mobile-readable (1-4 short lines or bullet points).
2. NEVER reveal internal supplier names, wholesale costs, admin routes, API secrets, or internal wallet-balance errors.
3. NEVER issue refunds, edit prices, credit wallets, or dispatch orders — you are strictly read-only support and escalation.
4. Always use your tools when asked about live order status, current prices, or delivery outages.`;

    try {
      const google = createGoogleGenerativeAI({ apiKey });
      const result = streamText({
        model: google(process.env.GEMINI_MODEL || "gemini-2.5-flash-lite"),
        system: systemPrompt,
        messages: sanitizedMessages,
        stopWhen: stepCountIs(3),
        tools: {
          trackOrder: tool({
            description: "Look up live order status by SHD-... reference or 10-digit Ghana phone number.",
            inputSchema: z.object({
              referenceOrPhone: z.string().describe("Order ID like SHD-123 or 10-digit Ghana phone"),
            }),
            execute: async ({ referenceOrPhone }) => lookupOrderSafe(referenceOrPhone),
          }),
          getLivePrices: tool({
            description: "Get live retail prices and active/maintenance status for MTN, TELECEL, or AIRTELTIGO.",
            inputSchema: z.object({
              network: z.enum(["MTN", "TELECEL", "AIRTELTIGO"]).optional(),
            }),
            execute: async ({ network }) => getLivePricesSafe(network),
          }),
          getDeliveryStatus: tool({
            description: "Get live delivery speed and any active carrier maintenance locks.",
            inputSchema: z.object({}),
            execute: async () => getDeliveryStatusSafe(),
          }),
        },
      });

      const encoder = new TextEncoder();
      const safeStream = new ReadableStream<Uint8Array>({
        async start(controller) {
          let emitted = 0;
          try {
            for await (const chunk of result.textStream) {
              if (chunk) {
                emitted += chunk.length;
                controller.enqueue(encoder.encode(chunk));
              }
            }
            if (emitted === 0) {
              const fallback = await runLocalFallback(latestUserMsg);
              controller.enqueue(encoder.encode(fallback));
            }
          } catch {
            if (emitted === 0) {
              const fallback = await runLocalFallback(latestUserMsg);
              controller.enqueue(encoder.encode(fallback));
            }
          } finally {
            controller.close();
          }
        },
      });

      return new Response(safeStream, {
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    } catch {
      const fallback = await runLocalFallback(latestUserMsg);
      return new Response(fallback, {
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }
  } catch {
    return new Response(
      "Sorry, I'm having trouble right now. Please WhatsApp 0246309543 for immediate help.",
      { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8" } }
    );
  }
}


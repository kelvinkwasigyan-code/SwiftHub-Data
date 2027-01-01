import { getAdminSetting, setAdminSetting } from "./adminDb";
import type { OrderRow } from "./db";
import { getEnv } from "./env";
import { getWholesaleCostGhs } from "./pricing";

export function escapeTelegramHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function formatAccraTime(dateInput?: string | Date | null): string {
  const date = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(date.getTime())) return "Just now";
  try {
    return new Intl.DateTimeFormat("en-GH", {
      timeZone: "Africa/Accra",
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function normalizeRef(ref: string): string {
  return ref.trim().toUpperCase();
}

function getOrderSourceLabel(order: OrderRow): string {
  if (order.store_slug) {
    return `🏪 Agent Website (${escapeTelegramHtml(order.store_slug)})`;
  }
  if (order.agent_id || order.price_tier === "AGENT") {
    return "💼 Agent Console";
  }
  if (order.payment_method === "WALLET") {
    return "👛 Customer Wallet";
  }
  return "🛒 Direct Storefront";
}

function getCustomerName(order: OrderRow): string {
  if (order.afa_details_json) {
    try {
      const parsed = JSON.parse(order.afa_details_json) as { full_name?: string };
      if (parsed.full_name?.trim()) return parsed.full_name.trim();
    } catch {
      // ignore
    }
  }
  if (order.customer_email && !order.customer_email.endsWith("@guest.swifthubdata.com")) {
    return order.customer_email;
  }
  return "Guest Customer";
}

function getOrderProfitMetrics(order: OrderRow): {
  chargedGhs: number;
  wholesaleGhs: number;
  agentMarginGhs: number;
  adminProfitGhs: number;
  isAgent: boolean;
} {
  const chargedGhs = Number(order.subtotal_pesewas || order.amount_pesewas || 0) / 100;
  const wholesaleGhs = order.bundle_code
    ? getWholesaleCostGhs(order.bundle_code) * Math.max(1, order.quantity || 1)
    : 0;
  const agentMarginGhs = Number(order.agent_profit_pesewas || 0) / 100;
  const isAgent = Boolean(
    order.store_slug || order.agent_id || order.price_tier === "AGENT" || agentMarginGhs > 0
  );
  const adminProfitGhs = Math.max(0, chargedGhs - agentMarginGhs - wholesaleGhs);
  return { chargedGhs, wholesaleGhs, agentMarginGhs, adminProfitGhs, isAgent };
}

// In-memory atomic deduplication guards
const deliveredMemorySet = new Set<string>();
const newOrderMemorySet = new Set<string>();
const waitingMemorySet = new Set<string>();
const manualActionMemorySet = new Set<string>();

const DEDUP_DELIVERED_KEY = "telegram_dedup_delivered";
const DEDUP_NEW_ORDER_KEY = "telegram_dedup_new_order";
const DEDUP_WAITING_KEY = "telegram_dedup_waiting";
const DEDUP_MANUAL_KEY = "telegram_dedup_manual";
const LOW_BALANCE_COOLDOWN_KEY = "telegram_low_balance_cooldown";

async function hasAndMarkDedup(
  memorySet: Set<string>,
  storageKey: string,
  rawRef: string
): Promise<boolean> {
  const ref = normalizeRef(rawRef);
  if (!ref) return false;
  if (memorySet.has(ref)) return true;
  memorySet.add(ref);

  try {
    const existing = (await getAdminSetting<string[]>(storageKey)) || [];
    if (existing.includes(ref)) {
      return true;
    }
    const next = [ref, ...existing.filter((x) => x !== ref)].slice(0, 500);
    await setAdminSetting(storageKey, next);
  } catch {
    // Rely on in-memory set if DB read/write fails
  }
  return false;
}

async function resolveTelegramCredentials(): Promise<{
  token: string;
  chatId: string;
}> {
  const env = getEnv();
  let token = env.TELEGRAM_BOT_TOKEN?.trim() || "";
  let chatId = env.TELEGRAM_CHAT_ID?.trim() || "";

  if (!token || !chatId) {
    try {
      const cfg = await getAdminSetting<{
        botToken?: string;
        chatId?: string;
      }>("telegram_config");
      if (!token && cfg?.botToken?.trim()) token = cfg.botToken.trim();
      if (!chatId && cfg?.chatId?.trim()) chatId = cfg.chatId.trim();
    } catch {
      // ignore DB lookup failure
    }
  }

  return { token, chatId };
}

export async function sendTelegramAlert(
  htmlText: string,
  targetChatId: string | null = null
): Promise<boolean> {
  try {
    const creds = await resolveTelegramCredentials();
    const token = creds.token;
    const chatId = (targetChatId || creds.chatId || "").trim();
    if (!token || !chatId) {
      return false;
    }

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: htmlText,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(9000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.warn(`[Telegram] HTTP ${res.status}: ${body.slice(0, 180)}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(
      "[Telegram] Send failed:",
      err instanceof Error ? err.message : "unknown error"
    );
    return false;
  }
}

export async function sendNewOrderTelegramAlert(order: OrderRow): Promise<boolean> {
  const already = await hasAndMarkDedup(
    newOrderMemorySet,
    DEDUP_NEW_ORDER_KEY,
    order.id
  );
  if (already) return false;

  const { chargedGhs, agentMarginGhs, adminProfitGhs, isAgent } =
    getOrderProfitMetrics(order);
  const lines = [
    `<b>${isAgent ? "💼 New Agent Order Placed" : "🛒 New Order Placed"}</b>`,
    `Source: ${getOrderSourceLabel(order)}`,
    `Package: <b>${escapeTelegramHtml(order.package_name)}</b>`,
    `Phone: <code>${escapeTelegramHtml(order.recipient_phone || "-")}</code>`,
    `Customer: ${escapeTelegramHtml(getCustomerName(order))}`,
    `Paid: <b>GH₵ ${chargedGhs.toFixed(2)}</b>`,
    `${isAgent ? "Admin Profit" : "Profit"}: <b>+GH₵ ${adminProfitGhs.toFixed(2)}</b>`,
  ];
  if (isAgent && agentMarginGhs > 0) {
    lines.push(`Unpaid Agent Profit: <b>GH₵ ${agentMarginGhs.toFixed(2)}</b>`);
  }
  lines.push(
    `Ref: <code>${escapeTelegramHtml(order.id)}</code>`,
    `Payment: ${escapeTelegramHtml(order.payment_method)}`,
    `Time: ${escapeTelegramHtml(formatAccraTime(order.created_at))}`
  );
  return sendTelegramAlert(lines.join("\n"));
}

export async function sendDeliveryTelegramAlert(order: OrderRow): Promise<boolean> {
  const st = (order.status || "").toUpperCase();
  if (st !== "DELIVERED" && st !== "COMPLETED") {
    return false;
  }
  const already = await hasAndMarkDedup(
    deliveredMemorySet,
    DEDUP_DELIVERED_KEY,
    order.id
  );
  if (already) return false;

  const { chargedGhs, adminProfitGhs, isAgent } = getOrderProfitMetrics(order);
  const lines = [
    `<b>✅ Data Bundle Delivered! 🎉</b>`,
    `Source: ${getOrderSourceLabel(order)}`,
    `Package: <b>${escapeTelegramHtml(order.package_name)}</b>`,
    `Phone: <code>${escapeTelegramHtml(order.recipient_phone || "-")}</code>`,
    `Customer: ${escapeTelegramHtml(getCustomerName(order))}`,
    `Price: <b>GH₵ ${chargedGhs.toFixed(2)}</b> (${isAgent ? "Admin Profit" : "Profit"}: <b>+GH₵ ${adminProfitGhs.toFixed(2)}</b>)`,
    `Ref: <code>${escapeTelegramHtml(order.id)}</code>`,
    `Status: Delivered / Completed`,
    `Time: ${escapeTelegramHtml(formatAccraTime(order.updated_at || new Date()))}`,
  ];
  return sendTelegramAlert(lines.join("\n"));
}

export async function sendTelegramWaitingAlert(
  order: OrderRow,
  reason?: string | null
): Promise<boolean> {
  const already = await hasAndMarkDedup(
    waitingMemorySet,
    DEDUP_WAITING_KEY,
    order.id
  );
  if (already) return false;

  const lines = [
    `<b>⏳ Order Waiting / Pending Verification</b>`,
    `Package: <b>${escapeTelegramHtml(order.package_name)}</b>`,
    `Phone: <code>${escapeTelegramHtml(order.recipient_phone || "-")}</code>`,
    `Customer: ${escapeTelegramHtml(getCustomerName(order))}`,
    `Ref: <code>${escapeTelegramHtml(order.id)}</code>`,
    `Status: ${escapeTelegramHtml(order.status)}`,
    reason ? `Reason: ${escapeTelegramHtml(reason)}` : "",
    `Time: ${escapeTelegramHtml(formatAccraTime())}`,
  ].filter(Boolean);
  return sendTelegramAlert(lines.join("\n"));
}

export async function sendAutoRefundTelegramAlert(
  order: OrderRow,
  reason: string,
  newBalanceGhs?: number | null
): Promise<boolean> {
  const already = await hasAndMarkDedup(
    manualActionMemorySet,
    DEDUP_MANUAL_KEY,
    `AUTO-REFUND:${order.id}`
  );
  if (already) return false;

  const refundGhs = Number(order.subtotal_pesewas || order.amount_pesewas || 0) / 100;
  const lines = [
    `<b>↩️ Order Failed &amp; Refunded!</b>`,
    `Source: ${getOrderSourceLabel(order)}`,
    `Ref: <code>${escapeTelegramHtml(order.id)}</code>`,
    `Package: <b>${escapeTelegramHtml(order.package_name)}</b>`,
    `Phone: <code>${escapeTelegramHtml(order.recipient_phone || "-")}</code>`,
    `Refunded: <b>GH₵ ${refundGhs.toFixed(2)}</b>`,
    newBalanceGhs !== undefined && newBalanceGhs !== null
      ? `New Wallet Balance: <b>GH₵ ${newBalanceGhs.toFixed(2)}</b>`
      : "",
    `Reason: ${escapeTelegramHtml(reason)}`,
    `Time: ${escapeTelegramHtml(formatAccraTime())}`,
  ].filter(Boolean);
  return sendTelegramAlert(lines.join("\n"));
}

export async function sendLowBalanceHoldTelegramAlert(
  order: OrderRow,
  reason?: string | null
): Promise<boolean> {
  const already = await hasAndMarkDedup(
    manualActionMemorySet,
    DEDUP_MANUAL_KEY,
    `HOLD-LOWBAL:${order.id}`
  );
  if (already) return false;

  const heldGhs = Number(order.subtotal_pesewas || order.amount_pesewas || 0) / 100;
  const lines = [
    `<b>⚠️ Order Held Pending (Low Bundle Server Balance)</b>`,
    `Ref: <code>${escapeTelegramHtml(order.id)}</code>`,
    `Package: <b>${escapeTelegramHtml(order.package_name)}</b>`,
    `Phone: <code>${escapeTelegramHtml(order.recipient_phone || "-")}</code>`,
    `Amount Held: <b>GH₵ ${heldGhs.toFixed(2)}</b>`,
    reason ? `Note: ${escapeTelegramHtml(reason)}` : "",
    `Action: Top up your Bundle Server Stock Wallet and retry from Admin Portal.`,
    `Time: ${escapeTelegramHtml(formatAccraTime())}`,
  ].filter(Boolean);
  return sendTelegramAlert(lines.join("\n"));
}

export async function sendManualRefundTelegramAlert(
  order: OrderRow,
  adminActor: string,
  amountGhs: number,
  newBalanceGhs?: number | null
): Promise<boolean> {
  const lines = [
    `<b>🧾 Manual Admin Refund Issued</b>`,
    `By: <b>${escapeTelegramHtml(adminActor)}</b>`,
    `Ref: <code>${escapeTelegramHtml(order.id)}</code>`,
    `Package: ${escapeTelegramHtml(order.package_name)}`,
    `Phone: <code>${escapeTelegramHtml(order.recipient_phone || "-")}</code>`,
    `Refunded: <b>GH₵ ${amountGhs.toFixed(2)}</b>`,
    newBalanceGhs !== undefined && newBalanceGhs !== null
      ? `Updated Wallet Balance: <b>GH₵ ${newBalanceGhs.toFixed(2)}</b>`
      : "",
    `Time: ${escapeTelegramHtml(formatAccraTime())}`,
  ].filter(Boolean);
  return sendTelegramAlert(lines.join("\n"));
}

export async function sendAgentRegisteredTelegramAlert(user: {
  full_name: string;
  username?: string | null;
  phone: string;
  store_name?: string | null;
}): Promise<boolean> {
  const lines = [
    `<b>🆕 New Agent Registered</b>`,
    `Name: <b>${escapeTelegramHtml(user.full_name)}</b>`,
    `Username: ${escapeTelegramHtml(user.username || "-")}`,
    `Phone: <code>${escapeTelegramHtml(user.phone)}</code>`,
    `Store: ${escapeTelegramHtml(user.store_name || "-")}`,
    `Time: ${escapeTelegramHtml(formatAccraTime())}`,
  ];
  return sendTelegramAlert(lines.join("\n"));
}

export async function sendAgentDepositTelegramAlert(input: {
  agentName: string;
  depositGhs: number;
  feeGhs: number;
  newBalanceGhs: number;
}): Promise<boolean> {
  const lines = [
    `<b>💰 Agent Stock Wallet Deposit</b>`,
    `Agent: <b>${escapeTelegramHtml(input.agentName)}</b>`,
    `Deposit: <b>GH₵ ${input.depositGhs.toFixed(2)}</b>`,
    `Fee Paid: GH₵ ${input.feeGhs.toFixed(2)}`,
    `New Stock Balance: <b>GH₵ ${input.newBalanceGhs.toFixed(2)}</b>`,
    `Time: ${escapeTelegramHtml(formatAccraTime())}`,
  ];
  return sendTelegramAlert(lines.join("\n"));
}

export async function sendPayoutRequestTelegramAlert(input: {
  agentName: string;
  amountGhs: number;
  momoNumber: string;
  momoNetwork: string;
  remainingUnpaidGhs?: number | null;
  ref: string;
}): Promise<boolean> {
  const lines = [
    `<b>💸 Agent Withdrawal / Payout Request</b>`,
    `Agent: <b>${escapeTelegramHtml(input.agentName)}</b>`,
    `Amount: <b>GH₵ ${input.amountGhs.toFixed(2)}</b>`,
    `MoMo: <code>${escapeTelegramHtml(input.momoNumber)}</code> (${escapeTelegramHtml(input.momoNetwork)})`,
    input.remainingUnpaidGhs !== undefined && input.remainingUnpaidGhs !== null
      ? `Remaining Unpaid Profit: GH₵ ${input.remainingUnpaidGhs.toFixed(2)}`
      : "",
    `Ref: <code>${escapeTelegramHtml(input.ref)}</code>`,
    `Time: ${escapeTelegramHtml(formatAccraTime())}`,
  ].filter(Boolean);
  return sendTelegramAlert(lines.join("\n"));
}

export async function sendPayoutPaidTelegramAlert(input: {
  agentName: string;
  amountGhs: number;
  momoNumber: string;
  ref: string;
}): Promise<boolean> {
  const lines = [
    `<b>✅ Agent Payout Completed</b>`,
    `Agent: <b>${escapeTelegramHtml(input.agentName)}</b>`,
    `Paid: <b>GH₵ ${input.amountGhs.toFixed(2)}</b>`,
    `MoMo: <code>${escapeTelegramHtml(input.momoNumber)}</code>`,
    `Ref: <code>${escapeTelegramHtml(input.ref)}</code>`,
    `Time: ${escapeTelegramHtml(formatAccraTime())}`,
  ];
  return sendTelegramAlert(lines.join("\n"));
}

export async function sendLowBundleServerBalanceAlert(
  balanceGhs: number,
  thresholdGhs: number
): Promise<boolean> {
  const now = Date.now();
  const cooldownMs = 24 * 60 * 60 * 1000;
  try {
    const lastTs = await getAdminSetting<number>(LOW_BALANCE_COOLDOWN_KEY);
    if (lastTs && now - Number(lastTs) < cooldownMs) {
      return false;
    }
    await setAdminSetting(LOW_BALANCE_COOLDOWN_KEY, now);
  } catch {
    // continue gracefully
  }

  const lines = [
    `<b>🚨 Low Bundle Server Balance Alert</b>`,
    `Current Balance: <b>GH₵ ${balanceGhs.toFixed(2)}</b>`,
    `Threshold: GH₵ ${thresholdGhs.toFixed(2)}`,
    `Action: Top up your Bundle Server Stock Wallet to avoid held orders.`,
    `Time: ${escapeTelegramHtml(formatAccraTime())}`,
  ];
  return sendTelegramAlert(lines.join("\n"));
}

export async function sendCarrierLockTelegramAlert(
  network: string,
  message: string
): Promise<boolean> {
  const lines = [
    `<b>🔒 ${escapeTelegramHtml(network)} Auto-Locked</b>`,
    `Status: ${escapeTelegramHtml(message)}`,
    `Impact: Storefront &amp; Agent orders for ${escapeTelegramHtml(network)} are paused until unlocked in Admin Portal.`,
    `Time: ${escapeTelegramHtml(formatAccraTime())}`,
  ];
  return sendTelegramAlert(lines.join("\n"));
}

export async function sendBelowCostBlockedTelegramAlert(input: {
  context: string;
  attemptedGhs: number;
  wholesaleGhs: number;
}): Promise<boolean> {
  const lines = [
    `<b>🛑 Below-Cost Price Blocked</b>`,
    `Context: ${escapeTelegramHtml(input.context)}`,
    `Attempted: <b>GH₵ ${input.attemptedGhs.toFixed(2)}</b>`,
    `Bundle Server Wholesale: <b>GH₵ ${input.wholesaleGhs.toFixed(2)}</b>`,
    `Time: ${escapeTelegramHtml(formatAccraTime())}`,
  ];
  return sendTelegramAlert(lines.join("\n"));
}
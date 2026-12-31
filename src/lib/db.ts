import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { NetworkCode, PriceTier, ServiceType } from "./catalog";
import { getEnv } from "./env";

export type OrderStatus =
  | "PENDING_PAYMENT"
  | "PAID_PROCESSING"
  | "PROCESSING_SUPPLIER"
  | "AWAITING_DISPATCH"
  | "DELIVERED"
  | "FAILED_LOW_STOCK"
  | "FAILED_DELIVERY";

export interface UserRow {
  id: string;
  email: string;
  username: string | null;
  store_slug: string | null;
  store_name: string | null;
  store_logo_url: string | null;
  store_accent_color: string | null;
  storefront_unlocked: boolean;
  is_suspended: boolean;
  custom_dealer_prices_json: string | null;
  custom_selling_prices_json: string | null;
  full_name: string;
  phone: string;
  region?: string | null;
  city?: string | null;
  payout_network?: string | null;
  payout_number?: string | null;
  payout_account_name?: string | null;
  ghana_card_number?: string | null;
  daily_volume?: string | null;
  accepted_terms_at?: string | null;
  role: "AGENT" | "ADMIN";
  password_hash: string;
  wallet_balance_pesewas: number;
  self_funded_pesewas: number;
  admin_funded_pesewas: number;
  unpaid_profit_pesewas: number;
  referral_code: string;
  referred_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PasskeyRow {
  id: string;
  user_id: string;
  credential_id: string;
  public_key: string;
  counter: number;
  device_name: string;
  created_at: string;
}

export interface PayoutRequestRow {
  id: string;
  user_id: string;
  amount_pesewas: number;
  momo_number: string;
  momo_network: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  admin_note: string | null;
  created_at: string;
  processed_at: string | null;
}

export interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  created_at: string;
}

export interface WalletTransactionRow {
  id: string;
  user_id: string;
  type: "TOPUP" | "PURCHASE" | "COMMISSION" | "REFUND";
  amount_pesewas: number;
  reference: string;
  description: string;
  status: "PENDING" | "COMPLETED";
  created_at: string;
}

export interface ReferralCommissionRow {
  id: string;
  referrer_user_id: string;
  order_id: string;
  referred_email: string;
  commission_pesewas: number;
  status: string;
  created_at: string;
}

export interface NetworkLockRow {
  network: string;
  is_locked: boolean;
  consecutive_failures: number;
  last_failure_at: string | null;
  maintenance_message: string | null;
  updated_at: string;
}

export interface OrderRow {
  id: string;
  user_id: string | null;
  agent_id: string | null;
  store_slug: string | null;
  agent_profit_pesewas: number;
  agent_credited: boolean;
  price_tier: PriceTier;
  service_type: ServiceType;
  network: NetworkCode | null;
  bundle_code: string | null;
  package_name: string;
  quantity: number;
  recipient_phone: string | null;
  customer_email: string;
  subtotal_pesewas: number;
  fee_pesewas: number;
  amount_pesewas: number;
  currency: string;
  payment_method: "PAYSTACK" | "WALLET";
  referral_code: string | null;
  idempotency_key: string | null;
  supplier_provider: string;
  status: OrderStatus;
  payment_reference: string | null;
  paid_at: string | null;
  supplier_ref: string | null;
  supplier_order_id: string | null;
  wallet_refunded: boolean;
  agent_refunded: boolean;
  customer_wallet_phone?: string | null;
  wallet_tx_ref?: string | null;
  credentials_json: string | null;
  afa_details_json: string | null;
  failure_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateOrderInput {
  id: string;
  user_id?: string | null;
  agent_id?: string | null;
  store_slug?: string | null;
  agent_profit_pesewas?: number;
  customer_wallet_phone?: string | null;
  wallet_tx_ref?: string | null;
  price_tier?: PriceTier;
  service_type: ServiceType;
  network?: NetworkCode | null;
  bundle_code?: string | null;
  package_name: string;
  quantity?: number;
  recipient_phone?: string | null;
  customer_email: string;
  subtotal_pesewas: number;
  fee_pesewas: number;
  amount_pesewas: number;
  payment_method?: "PAYSTACK" | "WALLET";
  referral_code?: string | null;
  idempotency_key?: string | null;
  supplier_provider?: string;
  afa_details_json?: string | null;
}

let cachedClient: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (cachedClient) return cachedClient;
  const env = getEnv();
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local"
    );
  }
  cachedClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedClient;
}

export function generateOrderId(prefix = "SHD"): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}-${ts}-${rand}`;
}

export function generateReferralCode(name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 5) || "SHD";
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${clean}-${rand}`;
}

// --- Users & Agents ---
export function sanitizeStoreLogo(raw?: string | null): string | null {
  const val = (raw || "").trim();
  if (!val) return null;
  if (/^https?:\/\//i.test(val)) {
    return val.slice(0, 500);
  }
  if (
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(val) &&
    val.length <= 350_000
  ) {
    return val;
  }
  return null;
}

export async function createUser(input: {
  email: string;
  username?: string | null;
  store_slug?: string | null;
  store_name?: string | null;
  store_logo_url?: string | null;
  full_name: string;
  phone: string;
  region?: string | null;
  city?: string | null;
  payout_network?: string | null;
  payout_number?: string | null;
  payout_account_name?: string | null;
  ghana_card_number?: string | null;
  daily_volume?: string | null;
  accepted_terms_at?: string | null;
  password_hash: string;
  role?: "AGENT" | "ADMIN";
  referred_by?: string | null;
}): Promise<UserRow> {
  const supabase = getSupabase();
  const now = new Date().toISOString();
  const basePayload = {
    email: input.email.trim().toLowerCase(),
    username: input.username ? input.username.trim().toLowerCase() : null,
    store_slug: input.store_slug ? input.store_slug.trim().toLowerCase() : null,
    store_name: input.store_name ? input.store_name.trim() : `${input.full_name.trim()} Data`,
    store_logo_url: sanitizeStoreLogo(input.store_logo_url),
    storefront_unlocked: false,
    is_suspended: false,
    full_name: input.full_name.trim(),
    phone: input.phone.trim(),
    role: input.role ?? "AGENT",
    password_hash: input.password_hash,
    wallet_balance_pesewas: 0,
    self_funded_pesewas: 0,
    admin_funded_pesewas: 0,
    unpaid_profit_pesewas: 0,
    referral_code: generateReferralCode(input.full_name),
    referred_by: input.referred_by ?? null,
    created_at: now,
    updated_at: now,
  };

  const extendedPayload = {
    ...basePayload,
    region: input.region?.trim() || null,
    city: input.city?.trim() || null,
    payout_network: input.payout_network?.trim() || null,
    payout_number: input.payout_number?.trim() || null,
    payout_account_name: input.payout_account_name?.trim() || null,
    ghana_card_number: input.ghana_card_number?.trim() || null,
    daily_volume: input.daily_volume?.trim() || null,
    accepted_terms_at: input.accepted_terms_at || null,
  };

  let { data, error } = await supabase
    .from("users")
    .insert(extendedPayload)
    .select("*")
    .single();

  // Fallback if new KYC/payout columns haven't been migrated in Supabase yet
  if (error && /column .* does not exist/i.test(error.message)) {
    const retry = await supabase
      .from("users")
      .insert(basePayload)
      .select("*")
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) throw new Error(error?.message || "Failed to create user");
  return data as UserRow;
}

export async function getUserByUsername(username: string): Promise<UserRow | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("username", username.trim().toLowerCase())
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as UserRow | null) ?? null;
}

export async function getUserByStoreSlug(slug: string): Promise<UserRow | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("store_slug", slug.trim().toLowerCase())
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as UserRow | null) ?? null;
}

export async function updateUserFields(
  userId: string,
  fields: Record<string, unknown>
): Promise<UserRow> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("users")
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", userId)
    .select("*")
    .single();
  if (error || !data) throw new Error(error?.message || "Failed to update user");
  return data as UserRow;
}

export async function deleteUserById(userId: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.from("users").delete().eq("id", userId);
  if (error) throw new Error(error.message);
}

export async function listAllAgents(): Promise<UserRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("role", "AGENT")
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data as UserRow[]) ?? [];
}

export async function getUserByEmail(email: string): Promise<UserRow | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("email", email.trim().toLowerCase())
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as UserRow | null) ?? null;
}

export async function getUserById(id: string): Promise<UserRow | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as UserRow | null) ?? null;
}

export async function getUserByReferralCode(code: string): Promise<UserRow | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("referral_code", code.trim().toUpperCase())
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as UserRow | null) ?? null;
}

// --- Wallet & Referrals ---
export async function createWalletTransaction(input: {
  user_id: string;
  type: "TOPUP" | "PURCHASE" | "COMMISSION" | "REFUND";
  amount_pesewas: number;
  reference: string;
  description: string;
  status: "PENDING" | "COMPLETED";
}): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.from("wallet_transactions").insert({
    id: generateOrderId("WTX"),
    user_id: input.user_id,
    type: input.type,
    amount_pesewas: input.amount_pesewas,
    reference: input.reference,
    description: input.description,
    status: input.status,
  });
  if (error) throw new Error(error.message);
}

export async function completeWalletTopup(
  reference: string
): Promise<{ credited: boolean; userId?: string; amountPesewas?: number }> {
  const supabase = getSupabase();
  const { data: tx, error } = await supabase
    .from("wallet_transactions")
    .update({ status: "COMPLETED" })
    .eq("reference", reference)
    .eq("status", "PENDING")
    .select("*")
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!tx) return { credited: false };

  const row = tx as WalletTransactionRow;
  const user = await getUserById(row.user_id);
  if (!user) return { credited: false };

  const { error: uErr } = await supabase
    .from("users")
    .update({
      wallet_balance_pesewas: Number(user.wallet_balance_pesewas) + Number(row.amount_pesewas),
      self_funded_pesewas: Number(user.self_funded_pesewas || 0) + Number(row.amount_pesewas),
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id);

  if (uErr) throw new Error(uErr.message);
  return {
    credited: true,
    userId: user.id,
    amountPesewas: Number(row.amount_pesewas),
  };
}

export async function debitUserWalletAtomic(
  userId: string,
  amountPesewas: number,
  reference: string,
  description: string
): Promise<boolean> {
  const supabase = getSupabase();
  const user = await getUserById(userId);
  if (!user || Number(user.wallet_balance_pesewas) < amountPesewas) {
    return false;
  }

  const nextBalance = Number(user.wallet_balance_pesewas) - amountPesewas;
  const { data, error } = await supabase
    .from("users")
    .update({
      wallet_balance_pesewas: nextBalance,
      updated_at: new Date().toISOString(),
    })
    .eq("id", userId)
    .gte("wallet_balance_pesewas", amountPesewas)
    .select("id");

  if (error) throw new Error(error.message);
  if (!data || data.length === 0) return false;

  await createWalletTransaction({
    user_id: userId,
    type: "PURCHASE",
    amount_pesewas: -amountPesewas,
    reference,
    description,
    status: "COMPLETED",
  });
  return true;
}

export async function listUserWalletTransactions(
  userId: string,
  limit = 40
): Promise<WalletTransactionRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("wallet_transactions")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data as WalletTransactionRow[]) ?? [];
}

export async function recordReferralCommission(
  order: OrderRow,
  commissionPercent: number
): Promise<void> {
  if (!order.referral_code || commissionPercent <= 0) return;
  const referrer = await getUserByReferralCode(order.referral_code);
  if (!referrer) return;
  if (order.user_id && referrer.id === order.user_id) return;

  const basePesewas = order.subtotal_pesewas || order.amount_pesewas;
  const commissionPesewas = Math.round((basePesewas * commissionPercent) / 100);
  if (commissionPesewas <= 0) return;

  const supabase = getSupabase();
  const { error } = await supabase.from("referral_commissions").insert({
    id: generateOrderId("COM"),
    referrer_user_id: referrer.id,
    order_id: order.id,
    referred_email: order.customer_email,
    commission_pesewas: commissionPesewas,
    status: "CREDITED",
  });

  if (error) {
    // Ignore duplicate commission for same order
    return;
  }

  await supabase
    .from("users")
    .update({
      wallet_balance_pesewas: Number(referrer.wallet_balance_pesewas) + commissionPesewas,
      unpaid_profit_pesewas: Number(referrer.unpaid_profit_pesewas || 0) + commissionPesewas,
      updated_at: new Date().toISOString(),
    })
    .eq("id", referrer.id);

  await createWalletTransaction({
    user_id: referrer.id,
    type: "COMMISSION",
    amount_pesewas: commissionPesewas,
    reference: `COM-${order.id}`,
    description: `Referral commission for ${order.id}`,
    status: "COMPLETED",
  });
}

export async function listUserReferralCommissions(
  userId: string,
  limit = 40
): Promise<ReferralCommissionRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("referral_commissions")
    .select("*")
    .eq("referrer_user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data as ReferralCommissionRow[]) ?? [];
}

// --- Orders ---
export async function createOrder(input: CreateOrderInput): Promise<OrderRow> {
  const supabase = getSupabase();
  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from("orders")
    .insert({
      id: input.id,
      user_id: input.user_id ?? null,
      agent_id: input.agent_id ?? null,
      store_slug: input.store_slug ?? null,
      agent_profit_pesewas: input.agent_profit_pesewas ?? 0,
      agent_credited: false,
      price_tier: input.price_tier ?? "RETAIL",
      service_type: input.service_type,
      network: input.network ?? null,
      bundle_code: input.bundle_code ?? null,
      package_name: input.package_name,
      quantity: input.quantity ?? 1,
      recipient_phone: input.recipient_phone ?? null,
      customer_email: input.customer_email.trim().toLowerCase(),
      subtotal_pesewas: input.subtotal_pesewas,
      fee_pesewas: input.fee_pesewas,
      amount_pesewas: input.amount_pesewas,
      currency: "GHS",
      payment_method: input.payment_method ?? "PAYSTACK",
      referral_code: input.referral_code ? input.referral_code.trim().toUpperCase() : null,
      idempotency_key: input.idempotency_key ?? input.id,
      supplier_provider: input.supplier_provider ?? "BUNDLESERVER",
      wallet_refunded: false,
      agent_refunded: false,
      customer_wallet_phone: input.customer_wallet_phone ?? null,
      wallet_tx_ref: input.wallet_tx_ref ?? null,
      status: "PENDING_PAYMENT",
      afa_details_json: input.afa_details_json ?? null,
      created_at: now,
      updated_at: now,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to create order in Supabase");
  }
  return data as OrderRow;
}

export async function getOrderById(id: string): Promise<OrderRow | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as OrderRow | null) ?? null;
}

export async function listOrdersByPhone(
  phone: string,
  limit = 15
): Promise<OrderRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("recipient_phone", phone)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);
  return (data as OrderRow[] | null) ?? [];
}

export async function findOrderByAnyRef(ref: string): Promise<OrderRow | null> {
  const supabase = getSupabase();
  const safeRef = ref.replace(/[,()]/g, "");
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .or(
      `id.eq.${safeRef},supplier_ref.eq.${safeRef},supplier_order_id.eq.${safeRef},payment_reference.eq.${safeRef}`
    )
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as OrderRow | null) ?? null;
}

export async function claimOrderForProcessing(
  id: string,
  paymentReference: string
): Promise<boolean> {
  const supabase = getSupabase();
  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from("orders")
    .update({
      status: "PAID_PROCESSING",
      payment_reference: paymentReference,
      paid_at: now,
      updated_at: now,
    })
    .eq("id", id)
    .eq("status", "PENDING_PAYMENT")
    .select("id");

  if (error) throw new Error(error.message);
  return (data?.length ?? 0) > 0;
}

export async function getOrderByIdempotencyKey(
  key: string
): Promise<OrderRow | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("idempotency_key", key)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as OrderRow | null) ?? null;
}

export async function logAuditEvent(input: {
  orderId?: string | null;
  actor: string;
  action: string;
  details: string;
}): Promise<void> {
  const supabase = getSupabase();
  await supabase.from("audit_logs").insert({
    id: generateOrderId("AUD"),
    order_id: input.orderId ?? null,
    actor: input.actor,
    action: input.action,
    details: input.details,
  });
}

export async function refundOrderOnce(
  orderId: string,
  actor: string,
  reason: string
): Promise<{ refunded: boolean; order?: OrderRow }> {
  const supabase = getSupabase();
  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from("orders")
    .update({
      wallet_refunded: true,
      agent_refunded: true,
      status: "FAILED_DELIVERY",
      failure_reason: reason,
      updated_at: now,
    })
    .eq("id", orderId)
    .eq("wallet_refunded", false)
    .eq("agent_refunded", false)
    .select("*")
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return { refunded: false };

  const order = data as OrderRow;
  if (order.customer_wallet_phone && order.payment_method === "WALLET") {
    const refundRef = `REFUND-${order.wallet_tx_ref || order.id}`;
    const { data: existingTx } = await supabase
      .from("transactions")
      .select("id")
      .eq("reference", refundRef)
      .maybeSingle();

    if (!existingTx) {
      const { data: cw } = await supabase
        .from("wallets")
        .select("balance_pesewas")
        .eq("phone_number", order.customer_wallet_phone)
        .maybeSingle();

      if (cw) {
        const newBal = Number(cw.balance_pesewas) + Number(order.amount_pesewas);
        await supabase
          .from("wallets")
          .update({ balance_pesewas: newBal, updated_at: now })
          .eq("phone_number", order.customer_wallet_phone);

        await supabase.from("transactions").insert({
          id: generateOrderId("WTX"),
          phone_number: order.customer_wallet_phone,
          reference: refundRef,
          type: "refund",
          amount_pesewas: Number(order.amount_pesewas),
          balance_after_pesewas: newBal,
          description: `Refund for ${order.id}: ${reason}`,
          status: "completed",
          created_at: now,
        });
      }
    }
  } else if (order.user_id && order.payment_method === "WALLET") {
    const user = await getUserById(order.user_id);
    if (user) {
      await supabase
        .from("users")
        .update({
          wallet_balance_pesewas:
            Number(user.wallet_balance_pesewas) + Number(order.amount_pesewas),
          updated_at: now,
        })
        .eq("id", user.id);

      await createWalletTransaction({
        user_id: user.id,
        type: "REFUND",
        amount_pesewas: Number(order.amount_pesewas),
        reference: `REFUND-${order.id}`,
        description: `Refund for ${order.id}: ${reason}`,
        status: "COMPLETED",
      });
    }
  }

  await logAuditEvent({
    orderId: order.id,
    actor,
    action: "ORDER_REFUNDED",
    details: reason,
  });

  return { refunded: true, order };
}

export async function getNetworkLocks(): Promise<NetworkLockRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase.from("network_locks").select("*");
  if (error) return [];
  return (data as NetworkLockRow[]) ?? [];
}

export async function getNetworkLock(network: string): Promise<NetworkLockRow | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("network_locks")
    .select("*")
    .eq("network", network)
    .maybeSingle();
  if (error) return null;
  return (data as NetworkLockRow | null) ?? null;
}

export async function recordCarrierOutageFailure(
  network: string,
  errorMessage: string
): Promise<{ justLocked: boolean; lock: NetworkLockRow }> {
  const supabase = getSupabase();
  const existing = await getNetworkLock(network);
  const now = new Date();
  const tenMinutesAgo = now.getTime() - 10 * 60 * 1000;

  const prevRecent =
    existing?.last_failure_at &&
    new Date(existing.last_failure_at).getTime() >= tenMinutesAgo
      ? Number(existing.consecutive_failures || 0)
      : 0;

  const nextFailures = prevRecent + 1;
  const shouldLock = nextFailures >= 2;
  const justLocked = shouldLock && !existing?.is_locked;

  const payload: NetworkLockRow = {
    network,
    is_locked: shouldLock || Boolean(existing?.is_locked),
    consecutive_failures: nextFailures,
    last_failure_at: now.toISOString(),
    maintenance_message: shouldLock
      ? `${network} is temporarily locked for maintenance due to carrier outage (${errorMessage}).`
      : existing?.maintenance_message ?? null,
    updated_at: now.toISOString(),
  };

  await supabase.from("network_locks").upsert(payload, { onConflict: "network" });
  return { justLocked, lock: payload };
}

export async function resetNetworkOutageCounter(network: string): Promise<void> {
  const supabase = getSupabase();
  const existing = await getNetworkLock(network);
  if (!existing || existing.consecutive_failures === 0) return;
  await supabase
    .from("network_locks")
    .update({
      consecutive_failures: 0,
      updated_at: new Date().toISOString(),
    })
    .eq("network", network);
}

export async function unlockNetwork(network: string): Promise<void> {
  const supabase = getSupabase();
  await supabase
    .from("network_locks")
    .upsert(
      {
        network,
        is_locked: false,
        consecutive_failures: 0,
        last_failure_at: null,
        maintenance_message: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "network" }
    );
  await logAuditEvent({
    actor: "ADMIN",
    action: "NETWORK_UNLOCKED",
    details: `Unlocked ${network} after maintenance`,
  });
}

export async function updateOrderStatus(
  id: string,
  fields: {
    status?: OrderStatus;
    supplier_provider?: string;
    supplier_ref?: string | null;
    supplier_order_id?: string | null;
    credentials_json?: string | null;
    failure_reason?: string | null;
  }
): Promise<void> {
  const supabase = getSupabase();
  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (fields.status !== undefined) payload.status = fields.status;
  if (fields.supplier_provider !== undefined) {
    payload.supplier_provider = fields.supplier_provider;
  }
  if (fields.supplier_ref !== undefined) payload.supplier_ref = fields.supplier_ref;
  if (fields.supplier_order_id !== undefined) {
    payload.supplier_order_id = fields.supplier_order_id;
  }
  if (fields.credentials_json !== undefined) {
    payload.credentials_json = fields.credentials_json;
  }
  if (fields.failure_reason !== undefined) {
    payload.failure_reason = fields.failure_reason;
  }

  const { error } = await supabase.from("orders").update(payload).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function listOrders(limit = 150): Promise<OrderRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);
  return (data as OrderRow[]) ?? [];
}

export async function listOrdersByUser(userId: string, limit = 50): Promise<OrderRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);
  return (data as OrderRow[]) ?? [];
}

export async function getOrderStats(): Promise<{
  totalOrders: number;
  grossRevenuePesewas: number;
  deliveredCount: number;
  needsAttentionCount: number;
}> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("orders")
    .select("status, amount_pesewas");

  if (error) throw new Error(error.message);

  const rows = (data as Array<{ status: OrderStatus; amount_pesewas: number }>) ?? [];
  let grossRevenuePesewas = 0;
  let deliveredCount = 0;
  let needsAttentionCount = 0;

  for (const r of rows) {
    if (r.status !== "PENDING_PAYMENT") {
      grossRevenuePesewas += Number(r.amount_pesewas || 0);
    }
    if (r.status === "DELIVERED") deliveredCount += 1;
    if (
      r.status === "FAILED_LOW_STOCK" ||
      r.status === "FAILED_DELIVERY" ||
      r.status === "AWAITING_DISPATCH"
    ) {
      needsAttentionCount += 1;
    }
  }

  return {
    totalOrders: rows.length,
    grossRevenuePesewas,
    deliveredCount,
    needsAttentionCount,
  };
}

// --- Passkeys, Payouts, Storefront Profit & Push ---
export async function listUserPasskeys(userId: string): Promise<PasskeyRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("agent_passkeys")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) return [];
  return (data as PasskeyRow[]) ?? [];
}

export async function getPasskeyByCredentialId(
  credentialId: string
): Promise<PasskeyRow | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("agent_passkeys")
    .select("*")
    .eq("credential_id", credentialId)
    .maybeSingle();
  if (error) return null;
  return (data as PasskeyRow | null) ?? null;
}

export async function savePasskey(input: {
  user_id: string;
  credential_id: string;
  public_key: string;
  counter: number;
  device_name: string;
}): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.from("agent_passkeys").insert({
    id: generateOrderId("PKY"),
    user_id: input.user_id,
    credential_id: input.credential_id,
    public_key: input.public_key,
    counter: input.counter,
    device_name: input.device_name,
  });
  if (error) throw new Error(error.message);
}

export async function updatePasskeyCounter(
  credentialId: string,
  counter: number
): Promise<void> {
  const supabase = getSupabase();
  await supabase
    .from("agent_passkeys")
    .update({ counter })
    .eq("credential_id", credentialId);
}

export async function deletePasskey(userId: string, id: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase
    .from("agent_passkeys")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

export async function creditAgentStorefrontProfitOnce(
  orderId: string
): Promise<boolean> {
  const supabase = getSupabase();
  const { data: order, error } = await supabase
    .from("orders")
    .update({ agent_credited: true, updated_at: new Date().toISOString() })
    .eq("id", orderId)
    .eq("agent_credited", false)
    .select("*")
    .maybeSingle();

  if (error || !order) return false;
  const o = order as OrderRow;
  if (!o.agent_id || Number(o.agent_profit_pesewas) <= 0) return false;

  const agent = await getUserById(o.agent_id);
  if (!agent) return false;

  await supabase
    .from("users")
    .update({
      unpaid_profit_pesewas:
        Number(agent.unpaid_profit_pesewas || 0) + Number(o.agent_profit_pesewas),
      updated_at: new Date().toISOString(),
    })
    .eq("id", agent.id);

  await logAuditEvent({
    orderId: o.id,
    actor: "SYSTEM",
    action: "STOREFRONT_PROFIT_CREDITED",
    details: `Credited GHS ${(o.agent_profit_pesewas / 100).toFixed(2)} to agent ${agent.email}`,
  });
  return true;
}

export async function requestProfitWithdrawalAtomic(input: {
  userId: string;
  amountPesewas: number;
  momoNumber: string;
  momoNetwork: string;
}): Promise<PayoutRequestRow> {
  const supabase = getSupabase();
  const user = await getUserById(input.userId);
  if (!user || Number(user.unpaid_profit_pesewas) < input.amountPesewas) {
    throw new Error("Insufficient unpaid profit balance.");
  }

  const nextProfit = Number(user.unpaid_profit_pesewas) - input.amountPesewas;
  const { data: debited, error: dErr } = await supabase
    .from("users")
    .update({
      unpaid_profit_pesewas: nextProfit,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.userId)
    .gte("unpaid_profit_pesewas", input.amountPesewas)
    .select("id");

  if (dErr || !debited || debited.length === 0) {
    throw new Error("Could not reserve profit balance. Please try again.");
  }

  const payoutId = generateOrderId("PAY");
  const { data: payout, error: pErr } = await supabase
    .from("payout_requests")
    .insert({
      id: payoutId,
      user_id: input.userId,
      amount_pesewas: input.amountPesewas,
      momo_number: input.momoNumber,
      momo_network: input.momoNetwork,
      status: "PENDING",
    })
    .select("*")
    .single();

  if (pErr || !payout) throw new Error(pErr?.message || "Failed to create payout request");
  return payout as PayoutRequestRow;
}

export async function listUserPayouts(userId: string): Promise<PayoutRequestRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("payout_requests")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) return [];
  return (data as PayoutRequestRow[]) ?? [];
}

export async function listAllPayouts(): Promise<PayoutRequestRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("payout_requests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return [];
  return (data as PayoutRequestRow[]) ?? [];
}

export async function processPayoutRequest(
  payoutId: string,
  decision: "APPROVED" | "REJECTED",
  adminNote?: string
): Promise<PayoutRequestRow> {
  const supabase = getSupabase();
  const { data: payout, error } = await supabase
    .from("payout_requests")
    .update({
      status: decision,
      admin_note: adminNote || null,
      processed_at: new Date().toISOString(),
    })
    .eq("id", payoutId)
    .eq("status", "PENDING")
    .select("*")
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!payout) throw new Error("Payout request not found or already processed.");

  const row = payout as PayoutRequestRow;
  if (decision === "REJECTED") {
    const user = await getUserById(row.user_id);
    if (user) {
      await supabase
        .from("users")
        .update({
          unpaid_profit_pesewas:
            Number(user.unpaid_profit_pesewas || 0) + Number(row.amount_pesewas),
          updated_at: new Date().toISOString(),
        })
        .eq("id", user.id);
    }
  }
  return row;
}

export async function savePushSubscription(input: {
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}): Promise<void> {
  const supabase = getSupabase();
  await supabase.from("push_subscriptions").upsert(
    {
      id: generateOrderId("PSH"),
      user_id: input.user_id,
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
    },
    { onConflict: "endpoint" }
  );
}

export async function listUserPushSubscriptions(
  userId: string
): Promise<PushSubscriptionRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("*")
    .eq("user_id", userId);
  if (error) return [];
  return (data as PushSubscriptionRow[]) ?? [];
}

export async function listAllPushSubscriptions(): Promise<PushSubscriptionRow[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return [];
  return (data as PushSubscriptionRow[]) ?? [];
}

export async function deletePushSubscriptionByEndpoint(
  endpoint: string
): Promise<void> {
  const supabase = getSupabase();
  await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
}

export function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  if (phone.length < 7) return "***";
  return `${phone.slice(0, 3)}XXXX${phone.slice(-3)}`;
}
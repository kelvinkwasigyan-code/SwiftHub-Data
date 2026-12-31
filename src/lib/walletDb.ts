import { generateOrderId, getSupabase, logAuditEvent } from "./db";

export interface CustomerWalletRow {
  phone_number: string;
  full_name: string;
  email: string | null;
  google_sub: string | null;
  pin_hash: string;
  balance_pesewas: number;
  total_deposited_pesewas: number;
  total_spent_pesewas: number;
  security_question: string | null;
  security_answer_hash: string | null;
  is_registered: boolean;
  created_at: string;
  updated_at: string;
}

export interface CustomerTransactionRow {
  id: string;
  phone_number: string;
  reference: string;
  type: "deposit" | "spend" | "refund" | "adjustment";
  amount_pesewas: number;
  balance_after_pesewas: number;
  description: string;
  status: string;
  created_at: string;
}

export interface WalletPasskeyRow {
  id: string;
  phone_number: string;
  public_key: string;
  counter: number;
  device_name: string;
  transports: string | null;
  created_at: string;
}

export interface WebAuthnChallengeRow {
  id: string;
  challenge: string;
  phone_number: string | null;
  purpose: "register" | "login";
  expires_at: string;
  created_at: string;
}

export function sanitizeWalletProfile(w: CustomerWalletRow) {
  return {
    phone_number: w.phone_number,
    full_name: w.full_name,
    email: w.email,
    has_google: Boolean(w.google_sub),
    balance_pesewas: Number(w.balance_pesewas || 0),
    total_deposited_pesewas: Number(w.total_deposited_pesewas || 0),
    total_spent_pesewas: Number(w.total_spent_pesewas || 0),
    security_question: w.security_question,
    has_security_question: Boolean(w.security_question && w.security_answer_hash),
    is_registered: w.is_registered,
    created_at: w.created_at,
  };
}

export async function getWalletByPhone(
  phoneNumber: string
): Promise<CustomerWalletRow | null> {
  const supabase = getSupabase();
  const { data } = await supabase
    .from("wallets")
    .select("*")
    .eq("phone_number", phoneNumber)
    .maybeSingle();
  return (data as CustomerWalletRow) ?? null;
}

export async function getWalletByGoogleSub(
  googleSub: string
): Promise<CustomerWalletRow | null> {
  const supabase = getSupabase();
  const { data } = await supabase
    .from("wallets")
    .select("*")
    .eq("google_sub", googleSub)
    .maybeSingle();
  return (data as CustomerWalletRow) ?? null;
}

export async function createWallet(input: {
  phoneNumber: string;
  fullName: string;
  email?: string | null;
  googleSub?: string | null;
  pinHash: string;
}): Promise<CustomerWalletRow> {
  const supabase = getSupabase();
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("wallets")
    .insert({
      phone_number: input.phoneNumber,
      full_name: input.fullName.trim(),
      email: input.email?.trim().toLowerCase() || null,
      google_sub: input.googleSub || null,
      pin_hash: input.pinHash,
      balance_pesewas: 0,
      total_deposited_pesewas: 0,
      total_spent_pesewas: 0,
      is_registered: true,
      created_at: now,
      updated_at: now,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to create customer wallet");
  }
  return data as CustomerWalletRow;
}

export async function updateWalletFields(
  phoneNumber: string,
  updates: Record<string, unknown>
): Promise<CustomerWalletRow> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("wallets")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("phone_number", phoneNumber)
    .select("*")
    .single();
  if (error || !data) {
    throw new Error(error?.message || "Failed to update wallet");
  }
  return data as CustomerWalletRow;
}

export async function listCustomerTransactions(
  phoneNumber: string,
  limit = 50
): Promise<CustomerTransactionRow[]> {
  const supabase = getSupabase();
  const { data } = await supabase
    .from("transactions")
    .select("*")
    .eq("phone_number", phoneNumber)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data as CustomerTransactionRow[]) ?? [];
}

export async function creditCustomerWalletIdempotent(input: {
  phoneNumber: string;
  reference: string;
  amountPesewas: number;
  type: "deposit" | "refund" | "adjustment";
  description: string;
}): Promise<{ alreadyProcessed: boolean; balancePesewas: number }> {
  const supabase = getSupabase();
  const now = new Date().toISOString();

  // Strict idempotency check on unique reference
  const { data: existing } = await supabase
    .from("transactions")
    .select("id, balance_after_pesewas")
    .eq("reference", input.reference)
    .maybeSingle();

  if (existing) {
    const wallet = await getWalletByPhone(input.phoneNumber);
    return {
      alreadyProcessed: true,
      balancePesewas: Number(wallet?.balance_pesewas ?? existing.balance_after_pesewas),
    };
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const wallet = await getWalletByPhone(input.phoneNumber);
    if (!wallet) throw new Error("Customer wallet not found.");

    const oldBal = Number(wallet.balance_pesewas || 0);
    const newBal = oldBal + input.amountPesewas;
    const newDeposited =
      input.type === "deposit"
        ? Number(wallet.total_deposited_pesewas || 0) + input.amountPesewas
        : Number(wallet.total_deposited_pesewas || 0);

    const { data: updated, error } = await supabase
      .from("wallets")
      .update({
        balance_pesewas: newBal,
        total_deposited_pesewas: newDeposited,
        updated_at: now,
      })
      .eq("phone_number", input.phoneNumber)
      .eq("balance_pesewas", oldBal)
      .select("balance_pesewas")
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!updated) continue;

    const { error: txError } = await supabase.from("transactions").insert({
      id: generateOrderId("WTX"),
      phone_number: input.phoneNumber,
      reference: input.reference,
      type: input.type,
      amount_pesewas: input.amountPesewas,
      balance_after_pesewas: newBal,
      description: input.description,
      status: "completed",
      created_at: now,
    });

    if (txError) {
      // Unique constraint race check
      if (txError.code === "23505") {
        return { alreadyProcessed: true, balancePesewas: newBal };
      }
      throw new Error(txError.message);
    }

    return { alreadyProcessed: false, balancePesewas: newBal };
  }

  throw new Error("Could not credit wallet due to concurrent update.");
}

export async function debitCustomerWalletAtomic(input: {
  phoneNumber: string;
  reference: string;
  amountPesewas: number;
  description: string;
}): Promise<{ balancePesewas: number }> {
  const supabase = getSupabase();
  const now = new Date().toISOString();

  const { data: existing } = await supabase
    .from("transactions")
    .select("id, balance_after_pesewas")
    .eq("reference", input.reference)
    .maybeSingle();

  if (existing) {
    return { balancePesewas: Number(existing.balance_after_pesewas) };
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const wallet = await getWalletByPhone(input.phoneNumber);
    if (!wallet) throw new Error("Customer wallet not found.");

    const oldBal = Number(wallet.balance_pesewas || 0);
    if (oldBal < input.amountPesewas) {
      throw new Error("Insufficient wallet balance.");
    }

    const newBal = oldBal - input.amountPesewas;
    const newSpent = Number(wallet.total_spent_pesewas || 0) + input.amountPesewas;

    const { data: updated, error } = await supabase
      .from("wallets")
      .update({
        balance_pesewas: newBal,
        total_spent_pesewas: newSpent,
        updated_at: now,
      })
      .eq("phone_number", input.phoneNumber)
      .eq("balance_pesewas", oldBal)
      .select("balance_pesewas")
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!updated) continue;

    await supabase.from("transactions").insert({
      id: generateOrderId("WTX"),
      phone_number: input.phoneNumber,
      reference: input.reference,
      type: "spend",
      amount_pesewas: -input.amountPesewas,
      balance_after_pesewas: newBal,
      description: input.description,
      status: "completed",
      created_at: now,
    });

    return { balancePesewas: newBal };
  }

  throw new Error("Wallet debit failed due to concurrent request.");
}

export async function adminAdjustCustomerWallet(input: {
  phoneNumber: string;
  deltaPesewas: number;
  reason: string;
}): Promise<{ balancePesewas: number }> {
  const supabase = getSupabase();
  const now = new Date().toISOString();
  const wallet = await getWalletByPhone(input.phoneNumber);
  if (!wallet) throw new Error("Customer wallet not found.");

  const oldBal = Number(wallet.balance_pesewas || 0);
  const newBal = oldBal + input.deltaPesewas;
  if (newBal < 0) {
    throw new Error("Debit exceeds current wallet balance.");
  }

  const { data: updated, error } = await supabase
    .from("wallets")
    .update({ balance_pesewas: newBal, updated_at: now })
    .eq("phone_number", input.phoneNumber)
    .eq("balance_pesewas", oldBal)
    .select("balance_pesewas")
    .maybeSingle();

  if (error || !updated) {
    throw new Error(error?.message || "Concurrent balance update. Please retry.");
  }

  const ref = generateOrderId("WADJ");
  await supabase.from("transactions").insert({
    id: generateOrderId("WTX"),
    phone_number: input.phoneNumber,
    reference: ref,
    type: "adjustment",
    amount_pesewas: input.deltaPesewas,
    balance_after_pesewas: newBal,
    description: `Admin adjustment: ${input.reason}`,
    status: "completed",
    created_at: now,
  });

  await logAuditEvent({
    actor: "ADMIN",
    action: "CUSTOMER_WALLET_ADJUSTMENT",
    details: `${input.phoneNumber} adjusted by ${(input.deltaPesewas / 100).toFixed(
      2
    )} GHS (${ref}): ${input.reason}`,
  });

  return { balancePesewas: newBal };
}

export async function listAllCustomerWallets(): Promise<CustomerWalletRow[]> {
  const supabase = getSupabase();
  const { data } = await supabase
    .from("wallets")
    .select("*")
    .order("balance_pesewas", { ascending: false });
  return (data as CustomerWalletRow[]) ?? [];
}

export async function reconcileCustomerWallet(phoneNumber: string): Promise<{
  phoneNumber: string;
  recordedBalancePesewas: number;
  ledgerSumPesewas: number;
  driftPesewas: number;
}> {
  const supabase = getSupabase();
  const wallet = await getWalletByPhone(phoneNumber);
  if (!wallet) throw new Error("Wallet not found.");

  const { data } = await supabase
    .from("transactions")
    .select("amount_pesewas")
    .eq("phone_number", phoneNumber);

  const ledgerSumPesewas = ((data as Array<{ amount_pesewas: number }>) ?? []).reduce(
    (sum, tx) => sum + Number(tx.amount_pesewas || 0),
    0
  );
  const recordedBalancePesewas = Number(wallet.balance_pesewas || 0);
  return {
    phoneNumber,
    recordedBalancePesewas,
    ledgerSumPesewas,
    driftPesewas: recordedBalancePesewas - ledgerSumPesewas,
  };
}

// Passkey & WebAuthn Challenge helpers
export async function listWalletPasskeys(
  phoneNumber: string
): Promise<WalletPasskeyRow[]> {
  const supabase = getSupabase();
  const { data } = await supabase
    .from("wallet_passkeys")
    .select("*")
    .eq("phone_number", phoneNumber)
    .order("created_at", { ascending: false });
  return (data as WalletPasskeyRow[]) ?? [];
}

export async function getWalletPasskeyById(
  id: string
): Promise<WalletPasskeyRow | null> {
  const supabase = getSupabase();
  const { data } = await supabase
    .from("wallet_passkeys")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  return (data as WalletPasskeyRow) ?? null;
}

export async function saveWalletPasskey(input: {
  id: string;
  phoneNumber: string;
  publicKey: string;
  counter: number;
  deviceName: string;
  transports?: string[] | null;
}): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.from("wallet_passkeys").insert({
    id: input.id,
    phone_number: input.phoneNumber,
    public_key: input.publicKey,
    counter: input.counter,
    device_name: input.deviceName,
    transports: input.transports ? JSON.stringify(input.transports) : null,
    created_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

export async function updateWalletPasskeyCounter(
  id: string,
  counter: number
): Promise<void> {
  const supabase = getSupabase();
  await supabase.from("wallet_passkeys").update({ counter }).eq("id", id);
}

export async function deleteWalletPasskey(
  id: string,
  phoneNumber: string
): Promise<void> {
  const supabase = getSupabase();
  await supabase
    .from("wallet_passkeys")
    .delete()
    .eq("id", id)
    .eq("phone_number", phoneNumber);
}

export async function saveWebAuthnChallenge(input: {
  challenge: string;
  phoneNumber?: string | null;
  purpose: "register" | "login";
}): Promise<string> {
  const supabase = getSupabase();
  const id = generateOrderId("WCH");
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  const { error } = await supabase.from("webauthn_challenges").insert({
    id,
    challenge: input.challenge,
    phone_number: input.phoneNumber ?? null,
    purpose: input.purpose,
    expires_at: expiresAt,
    created_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  return id;
}

export async function consumeWebAuthnChallenge(
  id: string,
  purpose: "register" | "login"
): Promise<WebAuthnChallengeRow | null> {
  const supabase = getSupabase();
  const { data } = await supabase
    .from("webauthn_challenges")
    .delete()
    .eq("id", id)
    .eq("purpose", purpose)
    .select("*")
    .maybeSingle();

  const row = (data as WebAuthnChallengeRow) ?? null;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) return null;
  return row;
}
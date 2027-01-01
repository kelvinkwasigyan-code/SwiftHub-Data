import { generateOrderId, getSupabase } from "./db";

export interface AdminSessionRow {
  id: string;
  label: string;
  ip_address: string | null;
  user_agent: string | null;
  revoked: boolean;
  expires_at: string;
  created_at: string;
}

export interface WebhookLogRow {
  id: string;
  source: string;
  event_type: string;
  matched_ref: string | null;
  status: string;
  payload_summary: string | null;
  created_at: string;
}

export interface AuditLogRow {
  id: string;
  order_id: string | null;
  actor: string;
  action: string;
  details: string | null;
  created_at: string;
}

export async function getAdminSetting<T>(key: string): Promise<T | null> {
  const supabase = getSupabase();
  const { data } = await supabase
    .from("admin_settings")
    .select("value_json")
    .eq("key", key)
    .maybeSingle();
  if (!data?.value_json) return null;
  try {
    return JSON.parse(String(data.value_json)) as T;
  } catch {
    return null;
  }
}

export async function setAdminSetting(key: string, value: unknown): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.from("admin_settings").upsert({
    key,
    value_json: JSON.stringify(value),
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

export async function createAdminSession(input: {
  label: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<AdminSessionRow> {
  const supabase = getSupabase();
  const id = generateOrderId("ASES");
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString();

  const { data, error } = await supabase
    .from("admin_sessions")
    .insert({
      id,
      label: input.label.slice(0, 80),
      ip_address: input.ipAddress ?? null,
      user_agent: input.userAgent?.slice(0, 180) ?? null,
      revoked: false,
      expires_at: expiresAt,
      created_at: now,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to create admin session");
  }
  return data as AdminSessionRow;
}

export async function getAdminSession(id: string): Promise<AdminSessionRow | null> {
  const supabase = getSupabase();
  const { data } = await supabase
    .from("admin_sessions")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  const row = (data as AdminSessionRow) ?? null;
  if (!row || row.revoked) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) return null;
  return row;
}

export async function listAdminSessions(): Promise<AdminSessionRow[]> {
  const supabase = getSupabase();
  const { data } = await supabase
    .from("admin_sessions")
    .select("*")
    .eq("revoked", false)
    .order("created_at", { ascending: false })
    .limit(30);
  return (data as AdminSessionRow[]) ?? [];
}

export async function revokeAdminSession(id: string): Promise<void> {
  const supabase = getSupabase();
  await supabase.from("admin_sessions").update({ revoked: true }).eq("id", id);
}

export async function logWebhookEvent(input: {
  source: "paystack" | "bundleserver" | "resend";
  eventType: string;
  matchedRef?: string | null;
  status: string;
  payloadSummary?: string | null;
}): Promise<void> {
  try {
    const supabase = getSupabase();
    await supabase.from("webhook_logs").insert({
      id: generateOrderId("WHK"),
      source: input.source,
      event_type: input.eventType,
      matched_ref: input.matchedRef ?? null,
      status: input.status,
      payload_summary: input.payloadSummary?.slice(0, 500) ?? null,
      created_at: new Date().toISOString(),
    });
  } catch {
    // non-fatal
  }
}

export async function listWebhookLogs(limit = 80): Promise<WebhookLogRow[]> {
  const supabase = getSupabase();
  const { data } = await supabase
    .from("webhook_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data as WebhookLogRow[]) ?? [];
}

export async function listAuditLogs(limit = 120): Promise<AuditLogRow[]> {
  const supabase = getSupabase();
  const { data } = await supabase
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data as AuditLogRow[]) ?? [];
}

export async function clearAuditLogs(): Promise<void> {
  const supabase = getSupabase();
  await supabase.from("audit_logs").delete().neq("id", "");
}
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function isRealCustomerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return (
    clean.includes("@") &&
    !clean.endsWith("@wallet.swifthubdata.com") &&
    !clean.endsWith("@swifthubdata.com")
  );
}

export async function sendResendEmail(input: {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
}): Promise<{ sent: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim();
  if (!apiKey || !fromEmail) {
    return { sent: false, error: "RESEND_API_KEY or RESEND_FROM_EMAIL not set" };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: Array.isArray(input.to) ? input.to : [input.to],
        subject: input.subject,
        text: input.text,
        html: input.html,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return { sent: false, error: errText || `HTTP ${res.status}` };
    }
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export async function sendOrderReceiptEmail(input: {
  to: string;
  orderId: string;
  packageName: string;
  recipientPhone?: string | null;
  amountGhs: number;
  status: string;
}): Promise<void> {
  if (!isRealCustomerEmail(input.to)) return;

  const subject = `SWIFTHUB DATA Receipt · ${input.orderId}`;
  const text = `Your order ${input.orderId} (${input.packageName}) for ${
    input.recipientPhone || "your account"
  } — GHS ${input.amountGhs.toFixed(2)} is ${input.status}.`;

  const html = `
  <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;background:#ffffff;">
    <div style="background:#0f172a;color:#ffffff;padding:20px 24px;border-bottom:4px solid #ffcc00;">
      <div style="font-weight:800;font-size:18px;letter-spacing:-0.01em;">SWIFTHUB DATA</div>
      <div style="font-size:12px;color:#cbd5e1;margin-top:4px;">Order Confirmation &amp; Receipt</div>
    </div>
    <div style="padding:22px 24px;color:#0f172a;">
      <p style="margin:0 0 14px;font-size:15px;">Your order has been <strong>${escapeHtml(
        input.status
      )}</strong>.</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px;">
        <tr><td style="padding:8px 0;color:#64748b;">Order ID</td><td style="padding:8px 0;font-weight:700;text-align:right;">${escapeHtml(
          input.orderId
        )}</td></tr>
        <tr><td style="padding:8px 0;color:#64748b;">Package</td><td style="padding:8px 0;font-weight:600;text-align:right;">${escapeHtml(
          input.packageName
        )}</td></tr>
        <tr><td style="padding:8px 0;color:#64748b;">Recipient</td><td style="padding:8px 0;font-weight:600;text-align:right;">${escapeHtml(
          input.recipientPhone || "-"
        )}</td></tr>
        <tr><td style="padding:8px 0;color:#64748b;">Amount Paid</td><td style="padding:8px 0;font-weight:800;text-align:right;">GHS ${input.amountGhs.toFixed(
          2
        )}</td></tr>
      </table>
      <p style="margin:18px 0 0;font-size:12px;color:#64748b;">Need help? WhatsApp 0246309543 or 0246947549 (Daily 7 AM – 10 PM GMT).</p>
    </div>
  </div>`;

  await sendResendEmail({ to: input.to, subject, text, html });
}

export async function sendWalletDepositEmail(input: {
  to: string;
  fullName: string;
  amountGhs: number;
  newBalanceGhs: number;
  reference: string;
}): Promise<void> {
  if (!isRealCustomerEmail(input.to)) return;

  const subject = `Wallet Credited · +GHS ${input.amountGhs.toFixed(2)}`;
  const text = `Hi ${input.fullName}, your SwiftHub Wallet was credited with GHS ${input.amountGhs.toFixed(
    2
  )} (Ref: ${input.reference}). New balance: GHS ${input.newBalanceGhs.toFixed(2)}.`;

  await sendResendEmail({ to: input.to, subject, text });
}


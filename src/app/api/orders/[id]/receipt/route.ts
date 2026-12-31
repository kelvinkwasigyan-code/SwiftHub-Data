import { NextResponse } from "next/server";
import { jsPDF } from "jspdf";
import { getOrderById } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const order = await getOrderById(id.trim());
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const doc = new jsPDF({ unit: "pt", format: "a4" });
    let y = 52;

    // Header band
    doc.setFillColor(255, 204, 0);
    doc.rect(0, 0, 595, 76, "F");
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(20);
    doc.text("SWIFTHUB DATA", 40, 38);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text("Official Order Receipt • Ghana Telecom & Digital Services", 40, 56);

    y = 110;
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(`Order ID: ${order.id}`, 40, y);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    y += 20;
    doc.text(`Date: ${new Date(order.created_at).toLocaleString()}`, 40, y);
    y += 16;
    doc.text(`Status: ${order.status}`, 40, y);
    y += 16;
    doc.text(`Payment Method: ${order.payment_method} (${order.price_tier} Tier)`, 40, y);

    y += 28;
    doc.setDrawColor(226, 232, 240);
    doc.line(40, y, 555, y);
    y += 22;

    const line = (label: string, value: string) => {
      doc.setFont("helvetica", "bold");
      doc.text(label, 40, y);
      doc.setFont("helvetica", "normal");
      doc.text(value, 220, y);
      y += 18;
    };

    line("Service Type:", order.service_type);
    line("Package:", order.package_name);
    if (order.network) line("Network / Provider:", order.network);
    if (order.recipient_phone) line("Recipient Phone:", order.recipient_phone);
    line("Customer Email:", order.customer_email);
    if (order.supplier_ref) line("Supplier Ref:", order.supplier_ref);

    y += 10;
    doc.line(40, y, 555, y);
    y += 22;

    const subtotal = order.subtotal_pesewas || order.amount_pesewas;
    const fee = order.fee_pesewas || 0;
    line("Subtotal:", `GHS ${(subtotal / 100).toFixed(2)}`);
    line("Paystack Transaction Fee:", `GHS ${(fee / 100).toFixed(2)}`);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    line("Total Paid:", `GHS ${(order.amount_pesewas / 100).toFixed(2)}`);
    doc.setFontSize(10);

    if (order.credentials_json) {
      try {
        const creds = JSON.parse(order.credentials_json) as {
          vouchers?: Array<{ serial_number: string; pin: string }>;
          voucher_code?: string;
        };
        if (creds.vouchers?.length) {
          y += 12;
          doc.setFont("helvetica", "bold");
          doc.text("Result Checker Credentials:", 40, y);
          y += 16;
          doc.setFont("courier", "normal");
          creds.vouchers.forEach((v, idx) => {
            doc.text(`#${idx + 1} Serial: ${v.serial_number}  |  PIN: ${v.pin}`, 40, y);
            y += 15;
          });
        } else if (creds.voucher_code) {
          y += 12;
          doc.setFont("helvetica", "bold");
          doc.text(`Voucher / Token: ${creds.voucher_code}`, 40, y);
          y += 16;
        }
      } catch {
        // Ignore malformed credentials
      }
    }

    y += 24;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      "Support WhatsApp: 0246309543 / 0246947549  •  Email: agbovesimon22@gmail.com",
      40,
      y
    );

    const pdfBytes = doc.output("arraybuffer");
    return new NextResponse(pdfBytes, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="SWIFTHUB-RECEIPT-${order.id}.pdf"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate PDF receipt" },
      { status: 500 }
    );
  }
}
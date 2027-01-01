"use client";

import { useEffect, useState } from "react";
import type { OrderRow } from "@/lib/db";
import { getWholesaleCostGhs } from "@/lib/pricing";

interface ManageOrderModalProps {
  order: OrderRow | null;
  busy: boolean;
  onClose: () => void;
  onAction: (
    orderId: string,
    action: "sync" | "retry" | "complete" | "refund"
  ) => Promise<void>;
  onDelete: (orderId: string) => Promise<void>;
  onFilterCustomer: (phone: string) => void;
}

export function ManageOrderModal({
  order,
  busy,
  onClose,
  onAction,
  onDelete,
  onFilterCustomer,
}: ManageOrderModalProps) {
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    if (!order) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [order, onClose]);

  if (!order) return null;

  const isRefunded = Boolean(order.wallet_refunded || order.agent_refunded);
  const wholesaleGhs = order.bundle_code
    ? getWholesaleCostGhs(order.bundle_code) * Math.max(1, order.quantity || 1)
    : 0;
  const chargedGhs = Number(order.subtotal_pesewas || order.amount_pesewas || 0) / 100;
  const agentMarginGhs = Number(order.agent_profit_pesewas || 0) / 100;
  const adminProfitGhs = Math.max(0, chargedGhs - agentMarginGhs - wholesaleGhs);

  const channelLabel = order.store_slug
    ? `Agent Website (/shop/${order.store_slug})`
    : order.agent_id || order.price_tier === "AGENT"
    ? "Agent Console"
    : "Direct Storefront";

  function copyValue(label: string, val: string) {
    navigator.clipboard?.writeText(val);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 1800);
  }

  const statusLower = (order.status || "").toUpperCase();
  const statusTone =
    statusLower === "DELIVERED"
      ? { bg: "rgba(16, 185, 129, 0.18)", text: "#6EE7B7", border: "rgba(16, 185, 129, 0.35)" }
      : statusLower.startsWith("FAILED") || isRefunded
      ? { bg: "rgba(239, 68, 68, 0.18)", text: "#FCA5A5", border: "rgba(239, 68, 68, 0.35)" }
      : { bg: "rgba(250, 204, 21, 0.18)", text: "#FDE047", border: "rgba(250, 204, 21, 0.35)" };

  return (
    <div
      className="drawer-root"
      role="dialog"
      aria-modal="true"
      aria-label={`Manage Order ${order.id}`}
    >
      <div className="drawer-backdrop" onClick={onClose} />
      <div
        className="drawer-panel"
        style={{
          maxWidth: "640px",
          width: "100%",
          maxHeight: "92svh",
          padding: 0,
          overflowY: "auto",
          overflowX: "hidden",
          background: "#F8FAFC",
          borderRadius: "18px",
        }}
      >
        {/* Sticky Compact Navy Header */}
        <div
          style={{
            position: "sticky",
            top: 0,
            zIndex: 5,
            background: "linear-gradient(135deg, #0F172A 0%, #172554 100%)",
            color: "#FFFFFF",
            padding: "12px 14px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "10px",
            borderBottom: "1px solid rgba(255,255,255,0.1)",
          }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", marginBottom: "2px" }}>
              <span
                style={{
                  fontSize: "0.66rem",
                  fontWeight: 700,
                  padding: "1px 7px",
                  borderRadius: "9999px",
                  background: statusTone.bg,
                  color: statusTone.text,
                  border: `1px solid ${statusTone.border}`,
                  whiteSpace: "nowrap",
                }}
              >
                {order.status}
              </span>
              {order.network && (
                <span
                  style={{
                    fontSize: "0.66rem",
                    fontWeight: 700,
                    padding: "1px 7px",
                    borderRadius: "9999px",
                    background: "rgba(255,255,255,0.1)",
                    color: "#E2E8F0",
                    whiteSpace: "nowrap",
                  }}
                >
                  {order.network}
                </span>
              )}
            </div>
            <h2
              style={{
                margin: 0,
                fontSize: "0.95rem",
                fontWeight: 800,
                fontVariantNumeric: "slashed-zero tabular-nums",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                color: "#FFFFFF",
              }}
            >
              {order.id}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            style={{
              width: "30px",
              height: "30px",
              borderRadius: "8px",
              border: "1px solid rgba(255,255,255,0.2)",
              background: "rgba(255,255,255,0.08)",
              color: "#FFFFFF",
              fontSize: "17px",
              fontWeight: 700,
              cursor: "pointer",
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
            }}
          >
            ×
          </button>
        </div>

        <div style={{ padding: "12px", display: "grid", gap: "10px", minWidth: 0 }}>
          {/* Compact 3-Column Financial Strip */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              gap: "6px",
            }}
          >
            <div
              style={{
                background: "#FFFFFF",
                border: "1px solid #E2E8F0",
                borderRadius: "10px",
                padding: "8px 10px",
                minWidth: 0,
              }}
            >
              <div style={{ fontSize: "0.65rem", fontWeight: 600, color: "#64748B", textTransform: "uppercase" }}>
                Charged
              </div>
              <div
                style={{
                  marginTop: "2px",
                  fontWeight: 800,
                  fontSize: "0.88rem",
                  color: "#0F172A",
                  fontVariantNumeric: "slashed-zero tabular-nums",
                  whiteSpace: "nowrap",
                }}
              >
                GHS {chargedGhs.toFixed(2)}
              </div>
            </div>

            <div
              style={{
                background: "#FFFFFF",
                border: "1px solid #E2E8F0",
                borderRadius: "10px",
                padding: "8px 10px",
                minWidth: 0,
              }}
            >
              <div style={{ fontSize: "0.65rem", fontWeight: 600, color: "#64748B", textTransform: "uppercase" }}>
                Wholesale
              </div>
              <div
                style={{
                  marginTop: "2px",
                  fontWeight: 800,
                  fontSize: "0.88rem",
                  color: "#0F172A",
                  fontVariantNumeric: "slashed-zero tabular-nums",
                  whiteSpace: "nowrap",
                }}
              >
                GHS {wholesaleGhs.toFixed(2)}
              </div>
            </div>

            <div
              style={{
                background: "#ECFDF5",
                border: "1px solid #A7F3D0",
                borderRadius: "10px",
                padding: "8px 10px",
                minWidth: 0,
              }}
            >
              <div style={{ fontSize: "0.65rem", fontWeight: 700, color: "#065F46", textTransform: "uppercase" }}>
                Profit
              </div>
              <div
                style={{
                  marginTop: "2px",
                  fontWeight: 800,
                  fontSize: "0.88rem",
                  color: "#047857",
                  fontVariantNumeric: "slashed-zero tabular-nums",
                  whiteSpace: "nowrap",
                }}
              >
                GHS {adminProfitGhs.toFixed(2)}
              </div>
            </div>
          </div>

          {/* Alert Callouts */}
          {(isRefunded ||
            (order.status === "AWAITING_DISPATCH" && !isRefunded) ||
            order.failure_reason) && (
            <div style={{ display: "grid", gap: "6px" }}>
              {isRefunded && (
                <div className="alert-error" style={{ padding: "8px 10px", fontSize: "0.78rem" }}>
                  <strong>Already Refunded:</strong> Retry &amp; Refund locked.
                </div>
              )}
              {order.status === "AWAITING_DISPATCH" && !isRefunded && (
                <div className="alert-warn" style={{ padding: "8px 10px", fontSize: "0.78rem" }}>
                  <strong>Held Pending:</strong> Queued in AWAITING_DISPATCH. Restock &amp; click Retry Dispatch.
                </div>
              )}
              {order.failure_reason && (
                <div className="alert-warn" style={{ padding: "8px 10px", fontSize: "0.78rem", wordBreak: "break-word" }}>
                  <strong>Note:</strong> {order.failure_reason}
                </div>
              )}
            </div>
          )}

          {/* Compact 2-Column Details Card */}
          <div
            style={{
              background: "#FFFFFF",
              border: "1px solid #E2E8F0",
              borderRadius: "12px",
              padding: "10px 12px",
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: "8px 10px",
              minWidth: 0,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div className="stat-label" style={{ fontSize: "0.65rem" }}>Recipient</div>
              <div style={{ display: "flex", gap: "5px", alignItems: "center", marginTop: "2px", flexWrap: "wrap" }}>
                <span
                  style={{
                    fontWeight: 700,
                    fontSize: "0.84rem",
                    color: "#0F172A",
                    fontVariantNumeric: "slashed-zero tabular-nums",
                  }}
                >
                  {order.recipient_phone || "-"}
                </span>
                {order.recipient_phone && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm whitespace-nowrap"
                    style={{ padding: "1px 6px", fontSize: "0.66rem", height: "20px" }}
                    onClick={() => copyValue("phone", order.recipient_phone!)}
                  >
                    {copiedField === "phone" ? "✓" : "Copy"}
                  </button>
                )}
              </div>
            </div>

            <div style={{ minWidth: 0 }}>
              <div className="stat-label" style={{ fontSize: "0.65rem" }}>Package</div>
              <div style={{ fontWeight: 700, fontSize: "0.84rem", color: "#0F172A", marginTop: "2px" }}>
                {order.package_name}
              </div>
            </div>

            <div style={{ minWidth: 0 }}>
              <div className="stat-label" style={{ fontSize: "0.65rem" }}>Channel</div>
              <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "#0F172A", marginTop: "2px", wordBreak: "break-word" }}>
                {channelLabel}
              </div>
            </div>

            <div style={{ minWidth: 0 }}>
              <div className="stat-label" style={{ fontSize: "0.65rem" }}>
                {order.store_slug || order.agent_id || order.price_tier === "AGENT" || agentMarginGhs > 0
                  ? "Payment & Agent Margin"
                  : "Payment"}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap", marginTop: "2px" }}>
                <span className="status-pill" style={{ fontSize: "0.66rem" }}>{order.payment_method}</span>
                {(order.store_slug || order.agent_id || order.price_tier === "AGENT" || agentMarginGhs > 0) && (
                  <span style={{ fontSize: "0.76rem", fontWeight: 700, color: "#475569", fontVariantNumeric: "slashed-zero tabular-nums" }}>
                    Agent Margin: GHS {agentMarginGhs.toFixed(2)}
                  </span>
                )}
              </div>
            </div>

            <div style={{ minWidth: 0 }}>
              <div className="stat-label" style={{ fontSize: "0.65rem" }}>Provider Ref</div>
              <div style={{ display: "flex", gap: "5px", alignItems: "center", marginTop: "2px", flexWrap: "wrap" }}>
                <span
                  style={{
                    fontSize: "0.74rem",
                    color: "#334155",
                    fontVariantNumeric: "slashed-zero tabular-nums",
                    wordBreak: "break-all",
                  }}
                >
                  {order.supplier_order_id || order.supplier_ref || order.supplier_provider}
                </span>
                {(order.supplier_order_id || order.supplier_ref) && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm whitespace-nowrap"
                    style={{ padding: "1px 6px", fontSize: "0.66rem", height: "20px" }}
                    onClick={() =>
                      copyValue(
                        "ref",
                        (order.supplier_order_id || order.supplier_ref)!
                      )
                    }
                  >
                    {copiedField === "ref" ? "✓" : "Copy"}
                  </button>
                )}
              </div>
            </div>

            <div style={{ minWidth: 0 }}>
              <div className="stat-label" style={{ fontSize: "0.65rem" }}>Customer</div>
              <div style={{ fontSize: "0.74rem", color: "#334155", marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {order.customer_email}
              </div>
            </div>

            <div style={{ gridColumn: "1 / -1", borderTop: "1px solid #F1F5F9", paddingTop: "6px", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "6px", fontSize: "0.7rem", color: "#64748B", fontVariantNumeric: "slashed-zero tabular-nums" }}>
              <span>Created: {new Date(order.created_at).toLocaleString()}</span>
              <span>Updated: {new Date(order.updated_at).toLocaleString()}</span>
            </div>
          </div>

          {/* Compact Action Controls Grid */}
          <div
            style={{
              background: "#FFFFFF",
              border: "1px solid #E2E8F0",
              borderRadius: "12px",
              padding: "10px 12px",
              display: "grid",
              gap: "8px",
            }}
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: "6px",
              }}
            >
              <button
                type="button"
                className="btn btn-dark btn-sm whitespace-nowrap"
                style={{ width: "100%", justifyContent: "center" }}
                disabled={
                  busy ||
                  isRefunded ||
                  order.status === "DELIVERED" ||
                  Boolean(order.supplier_order_id)
                }
                onClick={() => onAction(order.id, "retry")}
              >
                ↻ Retry
              </button>

              <button
                type="button"
                className="btn btn-outline btn-sm whitespace-nowrap"
                style={{ width: "100%", justifyContent: "center" }}
                disabled={busy}
                onClick={() => onAction(order.id, "sync")}
              >
                ↻ Sync
              </button>

              {order.status !== "DELIVERED" && !isRefunded && (
                <button
                  type="button"
                  className="btn ops-btn-amber btn-sm whitespace-nowrap"
                  style={{ width: "100%", justifyContent: "center" }}
                  disabled={busy}
                  onClick={() => onAction(order.id, "complete")}
                >
                  ✓ Mark Done
                </button>
              )}

              <button
                type="button"
                className="btn btn-outline btn-sm whitespace-nowrap"
                style={{ width: "100%", justifyContent: "center" }}
                disabled={busy || isRefunded || order.status === "DELIVERED"}
                onClick={() => onAction(order.id, "refund")}
              >
                {isRefunded ? "Refunded" : "↩ Refund"}
              </button>

              <a
                href={`/api/orders/${encodeURIComponent(order.id)}/receipt`}
                className="btn btn-outline btn-sm whitespace-nowrap"
                style={{ width: "100%", justifyContent: "center", textAlign: "center" }}
              >
                Receipt
              </a>

              {order.recipient_phone && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm whitespace-nowrap"
                  style={{ width: "100%", justifyContent: "center" }}
                  onClick={() => {
                    onFilterCustomer(order.recipient_phone!);
                    onClose();
                  }}
                >
                  All Orders
                </button>
              )}

              <button
                type="button"
                className="btn btn-outline btn-sm whitespace-nowrap"
                style={{
                  width: "100%",
                  justifyContent: "center",
                  color: "#DC2626",
                  borderColor: "#FECACA",
                  background: "#FFF1F2",
                  gridColumn: "1 / -1",
                }}
                disabled={busy}
                onClick={() => {
                  if (window.confirm(`Permanently delete order ${order.id}?`)) {
                    onDelete(order.id);
                  }
                }}
              >
                Delete Order
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}


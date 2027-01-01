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
    action: "sync" | "retry" | "complete" | "switch-provider" | "refund"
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
        {/* Sticky Navy Header */}
        <div
          style={{
            position: "sticky",
            top: 0,
            zIndex: 5,
            background: "linear-gradient(135deg, #0F172A 0%, #172554 100%)",
            color: "#FFFFFF",
            padding: "16px 18px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: "12px",
            borderBottom: "1px solid rgba(255,255,255,0.1)",
          }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "4px" }}>
              <span
                style={{
                  fontSize: "0.7rem",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  color: "#94A3B8",
                }}
              >
                Order Operations
              </span>
              <span
                style={{
                  fontSize: "0.68rem",
                  fontWeight: 700,
                  padding: "2px 8px",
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
                    fontSize: "0.68rem",
                    fontWeight: 700,
                    padding: "2px 8px",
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
                fontSize: "1.05rem",
                fontWeight: 800,
                fontVariantNumeric: "slashed-zero tabular-nums",
                wordBreak: "break-all",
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
              width: "34px",
              height: "34px",
              borderRadius: "10px",
              border: "1px solid rgba(255,255,255,0.2)",
              background: "rgba(255,255,255,0.08)",
              color: "#FFFFFF",
              fontSize: "18px",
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

        <div style={{ padding: "16px", display: "grid", gap: "14px", minWidth: 0 }}>
          {/* Financial Hero Strip */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))",
              gap: "8px",
            }}
          >
            <div
              style={{
                background: "#FFFFFF",
                border: "1px solid #E2E8F0",
                borderRadius: "12px",
                padding: "12px",
                minWidth: 0,
              }}
            >
              <div style={{ fontSize: "0.7rem", fontWeight: 600, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                Charged
              </div>
              <div
                style={{
                  marginTop: "4px",
                  fontWeight: 800,
                  fontSize: "1rem",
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
                borderRadius: "12px",
                padding: "12px",
                minWidth: 0,
              }}
            >
              <div style={{ fontSize: "0.7rem", fontWeight: 600, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                Wholesale
              </div>
              <div
                style={{
                  marginTop: "4px",
                  fontWeight: 800,
                  fontSize: "1rem",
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
                borderRadius: "12px",
                padding: "12px",
                minWidth: 0,
              }}
            >
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#065F46", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                Admin Profit
              </div>
              <div
                style={{
                  marginTop: "4px",
                  fontWeight: 800,
                  fontSize: "1rem",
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
            <div style={{ display: "grid", gap: "8px" }}>
              {isRefunded && (
                <div className="alert-error">
                  <strong>Already Refunded:</strong> Double-loss protection locked
                  Retry, Switch Provider, and Refund actions.
                </div>
              )}
              {order.status === "AWAITING_DISPATCH" && !isRefunded && (
                <div className="alert-warn">
                  <strong>Held Pending:</strong> Order is queued in{" "}
                  <span>AWAITING_DISPATCH</span> (low wholesale balance or manual
                  mode). Restock and click Retry Dispatch.
                </div>
              )}
              {order.failure_reason && (
                <div className="alert-warn" style={{ wordBreak: "break-word" }}>
                  <strong>Failure / Routing Note:</strong> {order.failure_reason}
                </div>
              )}
            </div>
          )}

          {/* Details Card */}
          <div
            style={{
              background: "#FFFFFF",
              border: "1px solid #E2E8F0",
              borderRadius: "14px",
              padding: "14px",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
              gap: "12px",
              minWidth: 0,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div className="stat-label">Recipient</div>
              <div style={{ display: "flex", gap: "6px", alignItems: "center", marginTop: "3px", flexWrap: "wrap" }}>
                <span
                  style={{
                    fontWeight: 700,
                    fontSize: "0.92rem",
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
                    style={{ padding: "2px 8px", fontSize: "0.7rem", height: "24px" }}
                    onClick={() => copyValue("phone", order.recipient_phone!)}
                  >
                    {copiedField === "phone" ? "Copied ✓" : "Copy"}
                  </button>
                )}
              </div>
            </div>

            <div style={{ minWidth: 0 }}>
              <div className="stat-label">Package</div>
              <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "#0F172A", marginTop: "3px" }}>
                {order.package_name}
              </div>
            </div>

            <div style={{ minWidth: 0 }}>
              <div className="stat-label">Channel</div>
              <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "#0F172A", marginTop: "3px", wordBreak: "break-word" }}>
                {channelLabel}
              </div>
            </div>

            <div style={{ minWidth: 0 }}>
              <div className="stat-label">Customer / Email</div>
              <div style={{ fontSize: "0.82rem", color: "#334155", marginTop: "3px", wordBreak: "break-all" }}>
                {order.customer_email}
              </div>
            </div>

            <div style={{ minWidth: 0 }}>
              <div className="stat-label">Payment Method</div>
              <div style={{ marginTop: "4px" }}>
                <span className="status-pill">{order.payment_method}</span>
              </div>
            </div>

            <div style={{ minWidth: 0 }}>
              <div className="stat-label">Provider &amp; Supplier Ref</div>
              <div style={{ display: "flex", gap: "6px", alignItems: "center", marginTop: "3px", flexWrap: "wrap" }}>
                <span
                  style={{
                    fontSize: "0.8rem",
                    color: "#334155",
                    fontVariantNumeric: "slashed-zero tabular-nums",
                    wordBreak: "break-all",
                  }}
                >
                  {order.supplier_provider} · {order.supplier_order_id || order.supplier_ref || "-"}
                </span>
                {(order.supplier_order_id || order.supplier_ref) && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm whitespace-nowrap"
                    style={{ padding: "2px 8px", fontSize: "0.7rem", height: "24px" }}
                    onClick={() =>
                      copyValue(
                        "ref",
                        (order.supplier_order_id || order.supplier_ref)!
                      )
                    }
                  >
                    {copiedField === "ref" ? "Copied ✓" : "Copy"}
                  </button>
                )}
              </div>
            </div>

            <div style={{ minWidth: 0 }}>
              <div className="stat-label">Agent Margin</div>
              <div
                style={{
                  fontSize: "0.88rem",
                  fontWeight: 700,
                  color: "#0F172A",
                  fontVariantNumeric: "slashed-zero tabular-nums",
                  marginTop: "3px",
                }}
              >
                GHS {agentMarginGhs.toFixed(2)}
              </div>
            </div>

            <div style={{ minWidth: 0 }}>
              <div className="stat-label">Timestamps</div>
              <div
                style={{
                  fontSize: "0.75rem",
                  color: "#64748B",
                  fontVariantNumeric: "slashed-zero tabular-nums",
                  marginTop: "3px",
                  lineHeight: 1.45,
                }}
              >
                Created: {new Date(order.created_at).toLocaleString()}
                <br />
                Updated: {new Date(order.updated_at).toLocaleString()}
              </div>
            </div>
          </div>

          {/* Action Controls Grid */}
          <div
            style={{
              background: "#FFFFFF",
              border: "1px solid #E2E8F0",
              borderRadius: "14px",
              padding: "14px",
              display: "grid",
              gap: "10px",
            }}
          >
            <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Fulfillment &amp; Customer Actions
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
                gap: "8px",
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
                ↻ Retry Dispatch
              </button>

              <button
                type="button"
                className="btn btn-outline btn-sm whitespace-nowrap"
                style={{ width: "100%", justifyContent: "center" }}
                disabled={
                  busy ||
                  isRefunded ||
                  order.status === "DELIVERED" ||
                  Boolean(order.supplier_order_id)
                }
                onClick={() => onAction(order.id, "switch-provider")}
              >
                ⇄ Switch Provider
              </button>

              <button
                type="button"
                className="btn btn-outline btn-sm whitespace-nowrap"
                style={{ width: "100%", justifyContent: "center" }}
                disabled={busy}
                onClick={() => onAction(order.id, "sync")}
              >
                ↻ Sync Status
              </button>

              {order.status !== "DELIVERED" && !isRefunded && (
                <button
                  type="button"
                  className="btn ops-btn-amber btn-sm whitespace-nowrap"
                  style={{ width: "100%", justifyContent: "center" }}
                  disabled={busy}
                  onClick={() => onAction(order.id, "complete")}
                >
                  ✓ Mark Delivered
                </button>
              )}

              <button
                type="button"
                className="btn btn-outline btn-sm whitespace-nowrap"
                style={{ width: "100%", justifyContent: "center" }}
                disabled={busy || isRefunded || order.status === "DELIVERED"}
                onClick={() => onAction(order.id, "refund")}
              >
                {isRefunded ? "Refunded" : "↩ Refund Order"}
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
                  Customer Orders
                </button>
              )}
            </div>
          </div>

          {/* Separated Destructive Action */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "10px",
              paddingTop: "4px",
            }}
          >
            <span style={{ fontSize: "0.74rem", color: "#94A3B8" }}>
              Permanent record removal
            </span>
            <button
              type="button"
              className="btn btn-outline btn-sm whitespace-nowrap"
              style={{ color: "#DC2626", borderColor: "#FECACA", background: "#FFF1F2" }}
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
  );
}


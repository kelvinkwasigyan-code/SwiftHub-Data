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

  return (
    <div className="drawer-root" role="dialog" aria-modal="true">
      <div className="drawer-backdrop" onClick={onClose} />
      <div
        className="drawer-panel"
        style={{
          maxWidth: "660px",
          maxHeight: "92svh",
          overflowY: "auto",
          overflowX: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "10px",
            marginBottom: "14px",
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
              Manage Order
            </div>
            <h2
              className="mono"
              style={{
                margin: 0,
                fontSize: "1.1rem",
                fontWeight: 800,
                fontVariantNumeric: "slashed-zero tabular-nums",
              }}
            >
              {order.id}
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm whitespace-nowrap"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        {/* Financial Hero Strip */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: "8px",
            marginBottom: "14px",
          }}
        >
          <div className="stat-box" style={{ padding: "12px" }}>
            <div className="stat-label">Charged</div>
            <div
              className="mono"
              style={{
                fontWeight: 800,
                fontSize: "1rem",
                fontVariantNumeric: "slashed-zero tabular-nums",
              }}
            >
              GHS {chargedGhs.toFixed(2)}
            </div>
          </div>
          <div className="stat-box" style={{ padding: "12px" }}>
            <div className="stat-label">Wholesale Cost</div>
            <div
              className="mono"
              style={{
                fontWeight: 800,
                fontSize: "1rem",
                fontVariantNumeric: "slashed-zero tabular-nums",
              }}
            >
              GHS {wholesaleGhs.toFixed(2)}
            </div>
          </div>
          <div
            className="stat-box"
            style={{
              padding: "12px",
              background: "var(--accent-soft)",
              borderColor: "var(--accent-border)",
            }}
          >
            <div className="stat-label">Admin Profit</div>
            <div
              className="mono"
              style={{
                fontWeight: 800,
                fontSize: "1rem",
                fontVariantNumeric: "slashed-zero tabular-nums",
              }}
            >
              GHS {adminProfitGhs.toFixed(2)}
            </div>
          </div>
        </div>

        {/* Alert Callouts */}
        <div style={{ display: "grid", gap: "8px", marginBottom: "14px" }}>
          {isRefunded && (
            <div className="alert-error">
              <strong>Already Refunded:</strong> Double-loss protection locked
              Retry, Switch Provider, and Refund actions.
            </div>
          )}
          {order.status === "AWAITING_DISPATCH" && !isRefunded && (
            <div className="alert-warn">
              <strong>Held Pending:</strong> Order is queued in{" "}
              <span className="mono">AWAITING_DISPATCH</span> (low wholesale
              balance or manual mode). Restock and click Retry Dispatch.
            </div>
          )}
          {order.failure_reason && (
            <div className="alert-warn">
              <strong>Failure / Routing Note:</strong> {order.failure_reason}
            </div>
          )}
        </div>

        {/* Details Grid */}
        <div
          className="stat-box"
          style={{
            padding: "14px",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
            gap: "12px",
            marginBottom: "16px",
          }}
        >
          <div>
            <div className="stat-label">Recipient</div>
            <div style={{ display: "flex", gap: "6px", alignItems: "center", marginTop: "2px" }}>
              <span className="mono" style={{ fontWeight: 700 }}>
                {order.recipient_phone || "-"}
              </span>
              {order.recipient_phone && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm whitespace-nowrap"
                  style={{ padding: "2px 6px", fontSize: "0.7rem" }}
                  onClick={() => copyValue("phone", order.recipient_phone!)}
                >
                  {copiedField === "phone" ? "Copied" : "Copy"}
                </button>
              )}
            </div>
          </div>

          <div>
            <div className="stat-label">Package</div>
            <div style={{ fontWeight: 600, fontSize: "0.88rem", marginTop: "2px" }}>
              {order.package_name}
            </div>
          </div>

          <div>
            <div className="stat-label">Channel</div>
            <div style={{ fontSize: "0.85rem", fontWeight: 600, marginTop: "2px" }}>
              {channelLabel}
            </div>
          </div>

          <div>
            <div className="stat-label">Customer / Email</div>
            <div className="mono" style={{ fontSize: "0.8rem", marginTop: "2px" }}>
              {order.customer_email}
            </div>
          </div>

          <div>
            <div className="stat-label">Payment &amp; Status</div>
            <div style={{ fontSize: "0.84rem", marginTop: "2px" }}>
              <span className="status-pill">{order.payment_method}</span>{" "}
              <span className="status-pill">{order.status}</span>
            </div>
          </div>

          <div>
            <div className="stat-label">Provider &amp; Supplier Ref</div>
            <div style={{ display: "flex", gap: "6px", alignItems: "center", marginTop: "2px" }}>
              <span className="mono" style={{ fontSize: "0.78rem" }}>
                {order.supplier_provider} · {order.supplier_order_id || order.supplier_ref || "-"}
              </span>
              {(order.supplier_order_id || order.supplier_ref) && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm whitespace-nowrap"
                  style={{ padding: "2px 6px", fontSize: "0.7rem" }}
                  onClick={() =>
                    copyValue(
                      "ref",
                      (order.supplier_order_id || order.supplier_ref)!
                    )
                  }
                >
                  {copiedField === "ref" ? "Copied" : "Copy"}
                </button>
              )}
            </div>
          </div>

          <div>
            <div className="stat-label">Agent Margin</div>
            <div className="mono" style={{ fontSize: "0.85rem", marginTop: "2px" }}>
              GHS {agentMarginGhs.toFixed(2)}
            </div>
          </div>

          <div>
            <div className="stat-label">Timestamps</div>
            <div className="mono" style={{ fontSize: "0.74rem", color: "var(--muted)", marginTop: "2px" }}>
              Created: {new Date(order.created_at).toLocaleString()}
              <br />
              Updated: {new Date(order.updated_at).toLocaleString()}
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "14px" }}>
          <button
            type="button"
            className="btn btn-dark btn-sm whitespace-nowrap"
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
            disabled={busy || isRefunded || order.status === "DELIVERED"}
            onClick={() => onAction(order.id, "refund")}
          >
            {isRefunded ? "Refunded" : "↩ Refund Order"}
          </button>

          <button
            type="button"
            className="btn btn-outline btn-sm whitespace-nowrap"
            disabled={busy}
            onClick={() => onAction(order.id, "sync")}
          >
            ↻ Sync Live Status
          </button>

          {order.status !== "DELIVERED" && !isRefunded && (
            <button
              type="button"
              className="btn btn-primary btn-sm whitespace-nowrap"
              disabled={busy}
              onClick={() => onAction(order.id, "complete")}
            >
              ✓ Mark Delivered
            </button>
          )}

          <a
            href={`/api/orders/${encodeURIComponent(order.id)}/receipt`}
            className="btn btn-outline btn-sm whitespace-nowrap"
          >
            Download Receipt
          </a>

          {order.recipient_phone && (
            <button
              type="button"
              className="btn btn-outline btn-sm whitespace-nowrap"
              onClick={() => {
                onFilterCustomer(order.recipient_phone!);
                onClose();
              }}
            >
              Customer Orders
            </button>
          )}
        </div>

        {/* Separated Destructive Action */}
        <div
          style={{
            borderTop: "1px solid var(--border)",
            paddingTop: "12px",
            display: "flex",
            justifyContent: "flex-end",
          }}
        >
          <button
            type="button"
            className="btn btn-outline btn-sm whitespace-nowrap"
            style={{ color: "#dc2626", borderColor: "#fecaca" }}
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
  );
}


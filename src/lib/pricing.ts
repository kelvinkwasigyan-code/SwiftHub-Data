import { findDataPackage } from "./catalog";

export interface CheckoutFeeBreakdown {
  subtotalPesewas: number;
  feePesewas: number;
  totalPesewas: number;
  feePercent: number;
}

export function calculateCheckoutBreakdown(
  subtotalPesewas: number,
  feePercent: number,
  paymentMethod: "PAYSTACK" | "WALLET" = "PAYSTACK"
): CheckoutFeeBreakdown {
  if (paymentMethod === "WALLET" || feePercent <= 0) {
    return {
      subtotalPesewas,
      feePesewas: 0,
      totalPesewas: subtotalPesewas,
      feePercent: 0,
    };
  }

  // Customer pays Paystack transaction fee (capped at GHS 20.00 = 2000 pesewas)
  const rawFee = Math.round((subtotalPesewas * feePercent) / 100);
  const feePesewas = Math.min(rawFee, 2000);
  return {
    subtotalPesewas,
    feePesewas,
    totalPesewas: subtotalPesewas + feePesewas,
    feePercent,
  };
}

export function getWholesaleCostGhs(bundleCode: string): number {
  const pkg = findDataPackage(bundleCode);
  if (!pkg) return 0;
  return Number((pkg.agentPriceGhs * 0.8).toFixed(2));
}

/**
 * Prevents any storefront or agent price edit from dropping below wholesale cost.
 */
export function assertPriceAboveWholesale(
  configuredPriceGhs: number,
  wholesaleCostGhs: number,
  label: string
): void {
  if (!Number.isFinite(configuredPriceGhs) || configuredPriceGhs < wholesaleCostGhs) {
    throw new Error(
      `Price protection blocked ${label}: GHS ${configuredPriceGhs.toFixed(2)} is below wholesale cost GHS ${wholesaleCostGhs.toFixed(2)}`
    );
  }
}
import test from "node:test";
import assert from "node:assert/strict";

// Reference implementation matching SwiftHub Data's atomic invariants
function createLedgerSim(initialBalance) {
  let balance = initialBalance;
  const seenRefTypes = new Set();
  const orders = new Map();
  const criticalAlerts = [];
  const lockedNetworks = new Set();

  return {
    getBalance: () => balance,
    getCriticalAlerts: () => criticalAlerts,
    lockNetwork: (net) => lockedNetworks.add(net),
    createOrder: (id, data) => {
      orders.set(id, {
        id,
        status: "PENDING",
        providerOrderId: null,
        refunded: false,
        amountCharged: data.amountCharged,
        network: data.network,
        dispatchStatus: "queued",
      });
    },
    getOrder: (id) => orders.get(id),
    debitAtomic: async (amount) => {
      // Simulates conditional DB UPDATE ... WHERE balance >= amount
      if (balance < amount) return { ok: false };
      balance -= amount;
      return { ok: true, balance };
    },
    creditOnce: (ref, type, amount) => {
      const key = `${ref}:${type}`;
      if (seenRefTypes.has(key)) return { credited: false };
      seenRefTypes.add(key);
      balance += amount;
      return { credited: true, balance };
    },
    claimDispatch: (id) => {
      const o = orders.get(id);
      if (!o || o.refunded || o.providerOrderId) return false;
      if (!["queued", "pending", "retry_allowed"].includes(o.dispatchStatus)) return false;
      o.dispatchStatus = "submitting";
      return true;
    },
    handleSupplierResult: (id, outcome) => {
      const o = orders.get(id);
      if (!o) return;
      if (outcome.type === "timeout" || outcome.httpStatus >= 500) {
        o.status = "PROCESSING_SUPPLIER";
        o.dispatchStatus = "needs_reconciliation";
        return;
      }
      if (outcome.httpStatus >= 400 && outcome.httpStatus < 500 && !o.providerOrderId) {
        if (!o.refunded && o.status !== "DELIVERED") {
          o.refunded = true;
          o.status = "FAILED_REFUNDED";
          balance += o.amountCharged;
        }
        return;
      }
      if (outcome.type === "delivered") {
        o.status = "DELIVERED";
        o.providerOrderId = outcome.providerOrderId;
      }
    },
    handleWebhook: (id, event) => {
      const o = orders.get(id);
      if (!o) return;
      if (event === "order.failed") {
        if (o.status === "DELIVERED" || o.refunded) return;
        o.status = "FAILED_REFUNDED";
        o.refunded = true;
        balance += o.amountCharged;
      }
      if (event === "order.delivered") {
        if (o.refunded) {
          criticalAlerts.push({ orderId: id, type: "CRITICAL_MONEY_LOSS_DELIVERED_AFTER_REFUND" });
          return;
        }
        o.status = "DELIVERED";
      }
    },
    checkoutWithLockCheck: async (network, amount) => {
      if (lockedNetworks.has(network)) {
        return { ok: false, reason: "CARRIER_LOCKED" };
      }
      if (balance < amount) return { ok: false, reason: "INSUFFICIENT_BALANCE" };
      balance -= amount;
      return { ok: true };
    },
  };
}

test("1. Concurrent wallet debits cannot drive balance below 0", async () => {
  const sim = createLedgerSim(100);
  const results = await Promise.all([
    sim.debitAtomic(60),
    sim.debitAtomic(60),
    sim.debitAtomic(60),
  ]);
  const succeeded = results.filter((r) => r.ok).length;
  assert.equal(succeeded, 1);
  assert.equal(sim.getBalance(), 40);
  assert.ok(sim.getBalance() >= 0);
});

test("2. Replaying payment ref or dispatch cannot double-credit or double-dispatch", () => {
  const sim = createLedgerSim(0);
  assert.equal(sim.creditOnce("PAY-1", "TOPUP", 50).credited, true);
  assert.equal(sim.creditOnce("PAY-1", "TOPUP", 50).credited, false);
  assert.equal(sim.getBalance(), 50);

  sim.createOrder("SHD-1", { amountCharged: 10, network: "MTN" });
  assert.equal(sim.claimDispatch("SHD-1"), true);
  assert.equal(sim.claimDispatch("SHD-1"), false);
});

test("3. Timeout / 5xx sets pending/processing and does NOT auto-refund", () => {
  const sim = createLedgerSim(20);
  sim.createOrder("SHD-2", { amountCharged: 10, network: "TELECEL" });
  sim.handleSupplierResult("SHD-2", { type: "timeout", httpStatus: 504 });
  assert.equal(sim.getOrder("SHD-2").status, "PROCESSING_SUPPLIER");
  assert.equal(sim.getOrder("SHD-2").refunded, false);
  assert.equal(sim.getBalance(), 20);
});

test("4. Definitive rejection with no provider_order_id refunds ONCE and blocks retry", () => {
  const sim = createLedgerSim(0);
  sim.createOrder("SHD-3", { amountCharged: 15, network: "AIRTELTIGO" });
  sim.handleSupplierResult("SHD-3", { type: "rejected", httpStatus: 400 });
  assert.equal(sim.getOrder("SHD-3").refunded, true);
  assert.equal(sim.getBalance(), 15);
  // Second rejection cannot double-refund
  sim.handleSupplierResult("SHD-3", { type: "rejected", httpStatus: 400 });
  assert.equal(sim.getBalance(), 15);
  // Retry blocked after refund
  assert.equal(sim.claimDispatch("SHD-3"), false);
});

test("5. Delivered webhook on refunded order triggers CRITICAL MONEY-LOSS ALERT", () => {
  const sim = createLedgerSim(0);
  sim.createOrder("SHD-4", { amountCharged: 25, network: "MTN" });
  sim.handleSupplierResult("SHD-4", { type: "rejected", httpStatus: 400 });
  assert.equal(sim.getOrder("SHD-4").refunded, true);
  sim.handleWebhook("SHD-4", "order.delivered");
  assert.equal(sim.getCriticalAlerts().length, 1);
  assert.equal(sim.getCriticalAlerts()[0].type, "CRITICAL_MONEY_LOSS_DELIVERED_AFTER_REFUND");
});

test("6. Failed webhook cannot downgrade a delivered order", () => {
  const sim = createLedgerSim(0);
  sim.createOrder("SHD-5", { amountCharged: 12, network: "MTN" });
  sim.handleSupplierResult("SHD-5", { type: "delivered", providerOrderId: "BS-999" });
  sim.handleWebhook("SHD-5", "order.failed");
  assert.equal(sim.getOrder("SHD-5").status, "DELIVERED");
  assert.equal(sim.getOrder("SHD-5").refunded, false);
  assert.equal(sim.getBalance(), 0);
});

test("7. Orders for locked carriers are rejected BEFORE charging wallet", async () => {
  const sim = createLedgerSim(50);
  sim.lockNetwork("MTN");
  const res = await sim.checkoutWithLockCheck("MTN", 10);
  assert.equal(res.ok, false);
  assert.equal(res.reason, "CARRIER_LOCKED");
  assert.equal(sim.getBalance(), 50);
});
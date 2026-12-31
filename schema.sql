-- SWIFTHUB DATA — Cloudflare D1 Schema
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  service_type TEXT NOT NULL,           -- DATA | CHECKER | SUBSCRIPTION | AFA
  network TEXT,                         -- MTN | TELECEL | AIRTELTIGO
  bundle_code TEXT,                     -- e.g. MTN-2GB, WAEC, NETFLIX-1M, MTN-AFA
  package_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  recipient_phone TEXT,
  customer_email TEXT NOT NULL,
  amount_pesewas INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'GHS',
  status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT',
  -- PENDING_PAYMENT | PAID_PROCESSING | PROCESSING_SUPPLIER | AWAITING_DISPATCH | DELIVERED | FAILED_LOW_STOCK | FAILED_DELIVERY
  payment_reference TEXT,
  paid_at TEXT,
  supplier_ref TEXT,
  supplier_order_id TEXT,
  credentials_json TEXT,
  afa_details_json TEXT,
  failure_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_supplier_ref ON orders(supplier_ref);
CREATE INDEX IF NOT EXISTS idx_orders_supplier_order_id ON orders(supplier_order_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
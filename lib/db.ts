import { Pool, types, type PoolClient } from "pg";

types.setTypeParser(1082, value => value);

declare global {
  var khataPool: Pool | undefined;
  var khataSchemaReady: Promise<void> | undefined;
}

function pool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");
  return (globalThis.khataPool ??= new Pool({ connectionString, max: 5 }));
}

const schema = `
CREATE TABLE IF NOT EXISTS customers (
  id uuid PRIMARY KEY,
  code text UNIQUE NOT NULL,
  name text NOT NULL,
  locality text NOT NULL DEFAULT '',
  pin_salt text NOT NULL,
  pin_hash text NOT NULL,
  start_date date NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  unit text NOT NULL,
  aliases text[] NOT NULL DEFAULT '{}',
  price_paise integer NOT NULL CHECK (price_paise >= 0),
  active boolean NOT NULL DEFAULT true
);
ALTER TABLE products ADD COLUMN IF NOT EXISTS aliases text[] NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS entries (
  id uuid PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES customers(id),
  ledger text NOT NULL CHECK (ledger IN ('khata','udhar')),
  business_date date NOT NULL,
  period text,
  item text NOT NULL,
  product_id uuid REFERENCES products(id),
  quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
  unit text NOT NULL,
  unit_price_paise integer NOT NULL CHECK (unit_price_paise >= 0),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  entry_method text NOT NULL,
  review_status text NOT NULL DEFAULT 'clear',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES customers(id),
  ledger text NOT NULL CHECK (ledger IN ('khata','udhar')),
  business_date date NOT NULL,
  period text,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  mode text NOT NULL CHECK (mode IN ('cash','online')),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS repayment_allocations (
  payment_id uuid NOT NULL REFERENCES payments(id),
  entry_id uuid NOT NULL REFERENCES entries(id),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  PRIMARY KEY (payment_id, entry_id)
);
CREATE TABLE IF NOT EXISTS audit_events (
  id uuid PRIMARY KEY,
  customer_id uuid REFERENCES customers(id),
  record_type text NOT NULL,
  record_id uuid NOT NULL,
  action text NOT NULL,
  before_value jsonb,
  after_value jsonb,
  reason text NOT NULL DEFAULT '',
  actor text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS login_attempts (
  key text PRIMARY KEY,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS financial_drafts (
  id uuid PRIMARY KEY,
  payload jsonb NOT NULL,
  committed_result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days'
);
ALTER TABLE financial_drafts ADD COLUMN IF NOT EXISTS committed_result jsonb;
CREATE INDEX IF NOT EXISTS customers_active_name_code_idx ON customers(name,code) WHERE active=true;
CREATE INDEX IF NOT EXISTS entries_customer_ledger_period_date_idx ON entries(customer_id,ledger,period,business_date,created_at);
CREATE INDEX IF NOT EXISTS entries_khata_period_customer_idx ON entries(period,customer_id) WHERE ledger='khata';
CREATE INDEX IF NOT EXISTS payments_customer_ledger_period_date_idx ON payments(customer_id,ledger,period,business_date,created_at);
CREATE INDEX IF NOT EXISTS payments_khata_period_customer_idx ON payments(period,customer_id) WHERE ledger='khata';
CREATE INDEX IF NOT EXISTS allocations_entry_id_idx ON repayment_allocations(entry_id);
CREATE INDEX IF NOT EXISTS audit_customer_created_idx ON audit_events(customer_id,created_at DESC);
`;

export async function db() {
  const client = pool();
  globalThis.khataSchemaReady ??= client.query(schema).then(() => undefined).catch(error => {
    globalThis.khataSchemaReady = undefined;
    throw error;
  });
  await globalThis.khataSchemaReady;
  return client;
}

export async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await (await db()).connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function periodOf(date: string) {
  return date.slice(0, 7);
}

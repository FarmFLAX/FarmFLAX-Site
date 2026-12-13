// Order and invoice storage in Cloudflare D1 (free). Binding name: DB.
// Tables are created automatically the first time they are needed.

let ready = false;
export async function ensureSchema(db) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, created_at TEXT NOT NULL, status TEXT NOT NULL, method TEXT NOT NULL,
      total INTEGER NOT NULL, data TEXT NOT NULL,
      invoice_no TEXT UNIQUE, invoice_date TEXT, invoice_token TEXT, paid_at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, n INTEGER NOT NULL)`),
  ]);
  ready = true;
}

function rowToOrder(r) {
  if (!r) return null;
  const o = JSON.parse(r.data);
  o.status = r.status;
  if (r.paid_at) o.paidAt = r.paid_at;
  if (r.invoice_no) o.invoice = { no: r.invoice_no, date: r.invoice_date, token: r.invoice_token };
  return o;
}

export async function saveOrder(db, order) {
  await ensureSchema(db);
  await db.prepare(`INSERT INTO orders (id, created_at, status, method, total, data) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(order.orderId, order.createdAt, order.status, order.method, order.total, JSON.stringify(order)).run();
}

export async function getOrder(db, id) {
  await ensureSchema(db);
  return rowToOrder(await db.prepare(`SELECT * FROM orders WHERE id = ?`).bind(id).first());
}

export async function getOrderByInvoice(db, no) {
  await ensureSchema(db);
  return rowToOrder(await db.prepare(`SELECT * FROM orders WHERE invoice_no = ?`).bind(no).first());
}

export async function listOrders(db, limit = 100) {
  await ensureSchema(db);
  const { results } = await db.prepare(`SELECT * FROM orders ORDER BY created_at DESC LIMIT ?`).bind(limit).all();
  return results.map(rowToOrder);
}

export async function setStatus(db, id, status) {
  await ensureSchema(db);
  await db.prepare(`UPDATE orders SET status = ? WHERE id = ?`).bind(status, id).run();
}

// Indian financial year of a date, e.g. 14 Dec 2026 -> "26-27".
export function financialYear(d = new Date()) {
  const ist = new Date(d.getTime() + 5.5 * 3600 * 1000);
  const y = ist.getUTCFullYear() % 100, startY = ist.getUTCMonth() >= 3 ? y : y - 1;
  return `${String(startY).padStart(2, "0")}-${String((startY + 1) % 100).padStart(2, "0")}`;
}

// Marks the order paid and gives it the next invoice number (FF/26-27/00001, ...).
// Numbers are consecutive per financial year, as GST rules require; runs as one transaction,
// so an order never gets two numbers and no number is skipped.
export async function markPaidAndInvoice(db, id, now = new Date()) {
  await ensureSchema(db);
  const fy = financialYear(now), name = `invoice-${fy}`, prefix = `FF/${fy}/`;
  const date = now.toISOString();
  const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  await db.batch([
    db.prepare(`INSERT INTO counters (name, n) SELECT ?, 1 WHERE EXISTS (SELECT 1 FROM orders WHERE id = ? AND invoice_no IS NULL)
                ON CONFLICT(name) DO UPDATE SET n = n + 1`).bind(name, id),
    db.prepare(`UPDATE orders SET invoice_no = ? || printf('%05d', (SELECT n FROM counters WHERE name = ?)),
                invoice_date = ?, invoice_token = ?, status = 'paid', paid_at = COALESCE(paid_at, ?)
                WHERE id = ? AND invoice_no IS NULL`).bind(prefix, name, date, token, date, id),
  ]);
  return getOrder(db, id);
}

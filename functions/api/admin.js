// Team-only order list and actions. Every request needs the header X-Admin-Key = Cloudflare secret ADMIN_KEY.
// GET  /api/admin            -> recent orders
// POST /api/admin {id, action: "paid" | "cancel"}
import { json } from "../_lib/orders.js";
import { listOrders, getOrder, setStatus } from "../_lib/db.js";
import { confirmPaid } from "./payment-return.js";

async function authorised(request, env) {
  const given = request.headers.get("X-Admin-Key") || "";
  if (!env.ADMIN_KEY || env.ADMIN_KEY.length < 12) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([given, env.ADMIN_KEY].map((s) => crypto.subtle.digest("SHA-256", enc.encode(s))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0; for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export async function onRequest({ request, env }) {
  if (!env.DB) return json({ error: "Order database is not connected yet (binding DB)." }, 503);
  if (!(await authorised(request, env))) return json({ error: "Wrong admin key." }, 401);

  if (request.method === "GET") {
    const orders = await listOrders(env.DB, 200);
    const origin = env.SITE_URL || new URL(request.url).origin;
    return json({ orders: orders.map((o) => ({
      id: o.orderId, createdAt: o.createdAt, status: o.status, method: o.method, total: o.total,
      customer: o.customer, lines: o.lines.map((l) => `${l.qty} × ${l.name}`),
      invoice: o.invoice ? { no: o.invoice.no, url: `${origin}/api/invoice?n=${encodeURIComponent(o.invoice.no)}&t=${o.invoice.token}` } : null,
    })) });
  }
  if (request.method === "POST") {
    let body; try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
    const order = await getOrder(env.DB, String(body.id || ""));
    if (!order) return json({ error: "Order not found." }, 404);
    if (body.action === "paid") {
      if (order.status === "cancelled") return json({ error: "This order is cancelled." }, 409);
      await confirmPaid(env, order.orderId, new URL(request.url).origin);
      return json({ ok: true });
    }
    if (body.action === "cancel") {
      if (order.invoice) return json({ error: "An invoice was already issued. Ask your CA about a credit note." }, 409);
      await setStatus(env.DB, order.orderId, "cancelled");
      return json({ ok: true });
    }
    return json({ error: "Unknown action." }, 400);
  }
  return json({ error: "Method not allowed" }, 405);
}

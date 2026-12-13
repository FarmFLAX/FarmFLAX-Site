// POST /api/order : checks the cart against products.csv, creates an order and alerts the owners.
import { loadCatalog, newOrderId, clean, json, notifyTeam, FREE_SHIPPING_ABOVE, SHIPPING_FEE } from "../_lib/orders.js";
import { paymentConfigured, createPaymentSession } from "../_lib/payment.js";
import { saveOrder } from "../_lib/db.js";

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }

  const items = Array.isArray(body.items) ? body.items.slice(0, 30) : [];
  if (!items.length) return json({ error: "Your cart is empty." }, 400);

  const c = body.customer || {};
  const customer = {
    name: clean(c.name, 80), phone: clean(c.phone, 15).replace(/\D/g, ""), email: clean(c.email, 120),
    line1: clean(c.line1), line2: clean(c.line2), city: clean(c.city, 60), state: clean(c.state, 60),
    pincode: clean(c.pincode, 6), notes: clean(c.notes, 300),
  };
  if (!customer.name) return json({ error: "Please enter your full name." }, 400);
  if (!/^[6-9]\d{9}$/.test(customer.phone)) return json({ error: "Please enter a valid 10-digit mobile number." }, 400);
  if (!customer.line1 || !customer.city || !customer.state) return json({ error: "Please complete your address." }, 400);
  if (!/^\d{6}$/.test(customer.pincode)) return json({ error: "Please enter a 6-digit PIN code." }, 400);

  const method = ["online", "cod", "whatsapp"].includes(body.method) ? body.method : "whatsapp";
  if (method === "online" && !paymentConfigured(env)) return json({ error: "Online payment is not available yet. Please choose WhatsApp." }, 400);
  if (method === "cod" && env.COD_ENABLED !== "true") return json({ error: "Cash on delivery is not available yet." }, 400);

  let catalog;
  try { catalog = await loadCatalog(env, request); } catch { return json({ error: "Please try again in a minute." }, 503); }

  const lines = [];
  for (const it of items) {
    const p = catalog[String(it.id)];
    const qty = Math.floor(Number(it.qty));
    if (!p || !p.inStock) return json({ error: "An item in your cart is no longer available. Please review your cart." }, 409);
    if (!(qty >= 1 && qty <= 20)) return json({ error: "Please check the quantities in your cart." }, 400);
    lines.push({ id: p.id, name: `${p.name} ${p.weight} g`, qty, price: p.price, total: p.price * qty, hsn: p.hsn, gst: p.gst });
  }
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  const shipping = subtotal >= FREE_SHIPPING_ABOVE ? 0 : SHIPPING_FEE;
  const order = { orderId: newOrderId(), createdAt: new Date().toISOString(), status: method === "online" ? "awaiting_payment" : "new",
    method, customer, lines, subtotal, shipping, total: subtotal + shipping };

  if (env.DB) await saveOrder(env.DB, order);
  else if (env.ORDERS) await env.ORDERS.put(order.orderId, JSON.stringify(order), { expirationTtl: 60 * 60 * 24 * 365 });

  if (method === "online") {
    try {
      const { payUrl } = await createPaymentSession(env, order, request);
      return json({ orderId: order.orderId, total: order.total, payUrl });
    } catch { return json({ error: "Online payment failed to start. Please choose WhatsApp." }, 502); }
  }

  const alerted = await notifyTeam(env, order).catch(() => false);
  return json({ orderId: order.orderId, lines: order.lines, subtotal, shipping, total: order.total, alerted });
}

export function onRequest() { return json({ error: "Method not allowed" }, 405); }

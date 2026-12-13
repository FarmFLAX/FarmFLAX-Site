// The bank sends the customer back here after payment.
import { verifyPayment } from "../_lib/payment.js";
import { alertOwners, emailInvoice } from "../_lib/orders.js";
import { getOrder, markPaidAndInvoice } from "../_lib/db.js";

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  let params = url.searchParams;
  if (request.method === "POST") {
    const form = await request.formData().catch(() => null);
    if (form) params = new URLSearchParams([...form.entries()].map(([k, v]) => [k, String(v)]));
  }
  const { ok, orderId } = await verifyPayment(env, params);
  const to = new URL("/order-status.html", url);
  if (ok && orderId) {
    await confirmPaid(env, orderId, url.origin);
    const o = env.DB ? await getOrder(env.DB, orderId) : null;
    if (o && o.invoice) { to.searchParams.set("n", o.invoice.no); to.searchParams.set("t", o.invoice.token); }
  }
  to.searchParams.set("order", orderId || "");
  to.searchParams.set("paid", ok ? "1" : "0");
  return Response.redirect(to.toString(), 303);
}

// Marks a paid order, issues its GST invoice and emails it. Safe to call twice (bank page + bank webhook).
export async function confirmPaid(env, orderId, origin) {
  if (!env.DB) return;
  const before = await getOrder(env.DB, orderId);
  if (!before || before.invoice) return;
  const order = await markPaidAndInvoice(env.DB, orderId);
  // The invoice email goes to the team and the customer; WhatsApp alert too if it is set up.
  await Promise.allSettled([emailInvoice(env, order, origin), alertOwners(env, order)]);
}

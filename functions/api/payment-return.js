// The bank sends the customer back here after payment.
import { verifyPayment } from "../_lib/payment.js";
import { alertOwners } from "../_lib/orders.js";

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  let params = url.searchParams;
  if (request.method === "POST") {
    const form = await request.formData().catch(() => null);
    if (form) params = new URLSearchParams([...form.entries()].map(([k, v]) => [k, String(v)]));
  }
  const { ok, orderId } = await verifyPayment(env, params);
  if (ok && env.ORDERS && orderId) {
    const raw = await env.ORDERS.get(orderId);
    if (raw) {
      const order = JSON.parse(raw);
      if (order.status !== "paid") {
        order.status = "paid"; order.paidAt = new Date().toISOString();
        await env.ORDERS.put(orderId, JSON.stringify(order));
        await alertOwners(env, order).catch(() => false);
      }
    }
  }
  const to = new URL("/order-status.html", url);
  to.searchParams.set("order", orderId || "");
  to.searchParams.set("paid", ok ? "1" : "0");
  return Response.redirect(to.toString(), 303);
}

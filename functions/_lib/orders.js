import { buildInvoice, invoiceHtml } from "./invoice.js";
import { invoicePdf, invoiceFileName } from "./pdf.js";
// Shared order helpers for the Cloudflare Pages Functions.

export const FREE_SHIPPING_ABOVE = 499; // keep in sync with public/assets/js/config.js
export const SHIPPING_FEE = 49;

// Read the product list from the deployed site, so prices can't be changed by the browser.
export async function loadCatalog(env, request) {
  const url = new URL("/products/products.csv", request.url);
  const res = await env.ASSETS.fetch(new Request(url.toString()));
  if (!res.ok) throw new Error("catalog unavailable");
  return parseCSV(await res.text());
}

export function parseCSV(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift().map((h) => h.replace(/^﻿/, "").trim());
  const byId = {};
  for (const r of rows) {
    const o = {}; head.forEach((h, j) => { o[h] = (r[j] || "").trim(); });
    byId[o.id] = { id: o.id, name: o.name, price: Number(o.price) || 0, weight: Number(o.weight_g) || 0, inStock: /^(yes|y|true|1)$/i.test(o.in_stock),
      hsn: o.hsn || "", gst: o.gst === "" || o.gst == null ? 5 : Number(o.gst) };
  }
  return byId;
}

export function newOrderId() {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000); // India time
  const ymd = d.toISOString().slice(2, 10).replace(/-/g, "");
  const rnd = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
  return `FF-${ymd}-${rnd}`;
}

export function clean(s, max = 200) { return String(s == null ? "" : s).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max); }

export function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

// Send a WhatsApp alert to the owners through the WhatsApp Cloud API (optional).
// Needs Cloudflare secrets WA_TOKEN, WA_PHONE_NUMBER_ID, ALERT_NUMBERS (comma separated, e.g. 9198xxxxxxxx)
// and an approved template "new_order_alert" with 6 body parameters.
export async function alertOwners(env, order) {
  if (!env.WA_TOKEN || !env.WA_PHONE_NUMBER_ID || !env.ALERT_NUMBERS) return false;
  const c = order.customer;
  const params = [
    order.orderId,
    `Rs ${order.total}`,
    order.lines.map((l) => `${l.qty} x ${l.name}`).join(", ").slice(0, 900),
    `${c.name} ${c.phone}`,
    [c.line1, c.line2, c.city, c.state, c.pincode].filter(Boolean).join(", ").slice(0, 900),
    order.method,
  ].map((text) => ({ type: "text", text: text || "-" }));
  const to = env.ALERT_NUMBERS.split(",").map((s) => s.trim()).filter(Boolean);
  const results = await Promise.allSettled(to.map((num) =>
    fetch(`https://graph.facebook.com/v20.0/${env.WA_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.WA_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: num, type: "template",
        template: { name: "new_order_alert", language: { code: "en" }, components: [{ type: "body", parameters: params }] } }),
    })));
  return results.some((r) => r.status === "fulfilled" && r.value.ok);
}

// ---------- Email alerts (free with Resend: 3,000 emails/month, 100/day) ----------
// Cloudflare settings: RESEND_API_KEY (secret). Optional: ORDER_EMAIL_TO (comma separated,
// default info@farmflax.com), ORDER_EMAIL_FROM (default "FarmFLAX Orders <orders@farmflax.com>"),
// CUSTOMER_EMAILS = "false" to stop sending the customer a confirmation.
const SUPPORT = "support@farmflax.com"; // the only address customers see
function h(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
const PAY = { online: "Paid online", cod: "Cash on delivery", whatsapp: "Not paid yet: send payment details on WhatsApp" };

function orderTable(order) {
  const rows = order.lines.map((l) => `<tr><td style="padding:6px 0">${l.qty} × ${h(l.name)}</td><td style="padding:6px 0;text-align:right">₹${l.total}</td></tr>`).join("");
  return `<table style="width:100%;max-width:520px;border-collapse:collapse;font:15px Arial,sans-serif">${rows}
<tr><td style="padding:6px 0;border-top:1px solid #ddd">Delivery</td><td style="padding:6px 0;border-top:1px solid #ddd;text-align:right">${order.shipping ? "₹" + order.shipping : "Free"}</td></tr>
<tr><td style="padding:6px 0"><b>Total</b></td><td style="padding:6px 0;text-align:right"><b>₹${order.total}</b></td></tr></table>`;
}

async function sendEmail(env, to, subject, html, replyTo, attachments) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.ORDER_EMAIL_FROM || "FarmFLAX Orders <orders@farmflax.com>", to, subject, html, ...(replyTo ? { reply_to: replyTo } : {}), ...(attachments ? { attachments } : {}) }),
  });
  return res.ok;
}

export async function emailOrder(env, order) {
  if (!env.RESEND_API_KEY) return false;
  const c = order.customer;
  const addr = [c.line1, c.line2, c.city, c.state, c.pincode].filter(Boolean).map(h).join(", ");
  const team = (env.ORDER_EMAIL_TO || "info@farmflax.com").split(",").map((s) => s.trim()).filter(Boolean);
  const teamHtml = `<div style="font:15px Arial,sans-serif;color:#222">
<h2 style="color:#1D5A1E;margin:0 0 8px">New order ${h(order.orderId)}</h2>
<p style="margin:0 0 12px"><b>Payment:</b> ${h(PAY[order.method] || order.method)}</p>
${orderTable(order)}
<h3 style="margin:18px 0 6px">Customer</h3>
<p style="margin:0">${h(c.name)}<br>Phone: <a href="tel:+91${h(c.phone)}">+91 ${h(c.phone)}</a> · <a href="https://wa.me/91${h(c.phone)}">WhatsApp</a>${c.email ? `<br>Email: ${h(c.email)}` : ""}<br>${addr}</p>
${c.notes ? `<p><b>Notes:</b> ${h(c.notes)}</p>` : ""}
<p style="color:#777;font-size:13px">Placed ${h(new Date(order.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))}</p></div>`;
  const sends = [sendEmail(env, team, `New order ${order.orderId} · ₹${order.total} · ${PAY[order.method] || order.method}`, teamHtml, c.email || undefined)];

  if (c.email && env.CUSTOMER_EMAILS !== "false") {
    const custHtml = `<div style="font:15px Arial,sans-serif;color:#222">
<h2 style="color:#1D5A1E;margin:0 0 8px">Thank you for your order, ${h(c.name.split(" ")[0])}!</h2>
<p>Your order number is <b>${h(order.orderId)}</b>. ${order.method === "online" ? "Your payment is received." : "We will message you on WhatsApp to confirm payment."}</p>
${orderTable(order)}
<p><b>Delivering to:</b><br>${h(c.name)}<br>${addr}</p>
<p>We will send you the tracking link once your order ships. Questions? Reply to this email or WhatsApp us on +91 88265 98018.</p>
<p style="color:#1D5A1E"><b>FarmFLAX</b> · Feel Life At eXcellence</p></div>`;
    sends.push(sendEmail(env, [c.email], `Your FarmFLAX order ${order.orderId}`, custHtml, SUPPORT));
  }
  const r = await Promise.allSettled(sends);
  return r[0].status === "fulfilled" && r[0].value;
}

// Email the GST invoice to the customer (if they gave an email) and to the team.
export async function emailInvoice(env, order, origin) {
  if (!env.RESEND_API_KEY || !order.invoice) return false;
  const inv = buildInvoice(order);
  const link = `${env.SITE_URL || origin}/api/invoice?n=${encodeURIComponent(inv.no)}&t=${order.invoice.token}`;
  const bytes = invoicePdf(inv); let bin = ""; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const files = [{ filename: invoiceFileName(inv.no), content: btoa(bin) }];
  const body = (intro) => `<div style="font:15px Arial,sans-serif;color:#222"><p>${intro}</p>
<p><a href="${link}" style="display:inline-block;background:#1D5A1E;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none">View invoice online</a></p><p style="color:#5E5B52;font-size:13px">The invoice PDF is attached to this email.</p>
${invoiceHtml(inv)}</div>`;
  const team = (env.ORDER_EMAIL_TO || "info@farmflax.com").split(",").map((s) => s.trim()).filter(Boolean);
  const c = order.customer;
  const sends = [sendEmail(env, team, `Invoice ${inv.no} · order ${order.orderId} · ₹${order.total}`,
    body(`Invoice issued for order <b>${h(order.orderId)}</b> (${h(c.name)}, +91 ${h(c.phone)}).`), c.email || undefined, files)];
  if (c.email && env.CUSTOMER_EMAILS !== "false") {
    sends.push(sendEmail(env, [c.email], `Your FarmFLAX invoice ${inv.no}`,
      body(`Hi ${h(c.name.split(" ")[0])}, thank you for shopping with FarmFLAX. Your invoice for order <b>${h(order.orderId)}</b> is below.`), SUPPORT, files));
  }
  const r = await Promise.allSettled(sends);
  return r[0].status === "fulfilled" && r[0].value;
}

// Tell the team about an order by every channel that is set up.
export async function notifyTeam(env, order) {
  const [mail, wa] = await Promise.all([emailOrder(env, order).catch(() => false), alertOwners(env, order).catch(() => false)]);
  return mail || wa;
}

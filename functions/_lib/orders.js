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
    byId[o.id] = { id: o.id, name: o.name, price: Number(o.price) || 0, weight: Number(o.weight_g) || 0, inStock: /^(yes|y|true|1)$/i.test(o.in_stock) };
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

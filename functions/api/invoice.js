// GET /api/invoice?n=FF/26-27/00001&t=<secret token>  -> printable invoice page (Save as PDF).
import { getOrderByInvoice } from "../_lib/db.js";
import { buildInvoice, invoiceHtml } from "../_lib/invoice.js";
import { invoicePdf, invoiceFileName } from "../_lib/pdf.js";

export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams;
  const order = env.DB && q.get("n") ? await getOrderByInvoice(env.DB, q.get("n")) : null;
  if (!order || !order.invoice || order.invoice.token !== q.get("t")) {
    return new Response("Invoice not found.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const inv = buildInvoice(order);
  if (q.get("format") === "pdf") {
    return new Response(invoicePdf(inv), { headers: { "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${invoiceFileName(inv.no)}"`, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
  }
  const pdfUrl = `?n=${encodeURIComponent(inv.no)}&t=${encodeURIComponent(q.get("t"))}&format=pdf`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Invoice ${inv.no} · FarmFLAX</title><meta name="robots" content="noindex">
<style>body{margin:0;background:#F4EFE5;padding:20px}.bar{max-width:760px;margin:0 auto 12px;display:flex;justify-content:flex-end}
button,.btn{font:600 15px Arial,sans-serif;background:#1D5A1E;color:#fff;border:0;border-radius:999px;padding:10px 20px;cursor:pointer;text-decoration:none;margin-left:8px}button{background:#5F6B26}
.wrap{max-width:802px;margin:0 auto;overflow-x:auto}@media print{body{background:#fff;padding:0}.bar{display:none}}@page{margin:12mm}</style></head>
<body><div class="bar"><a class="btn" href="${pdfUrl}">Download PDF</a> <button onclick="window.print()">Print</button></div><div class="wrap">${invoiceHtml(inv)}</div></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
}

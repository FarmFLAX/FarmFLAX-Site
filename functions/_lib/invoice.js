// GST tax invoice for FarmFLAX orders. Prices on the site include GST, so tax is taken out of each price.
// Same state as the seller (Uttar Pradesh) -> CGST + SGST; any other state -> IGST.

export const SELLER = {
  name: "FARMFLAX PRIVATE LIMITED",
  address: "H No 29, Allipur, Mandola, Tronica City, Ghaziabad, Uttar Pradesh 201102",
  gstin: "09AAHCF2091A1ZX",
  state: "Uttar Pradesh",
  stateCode: "09",
  email: "support@farmflax.com",
  phone: "+91 88265 98018",
};

export const STATE_CODES = {
  "Jammu and Kashmir": "01", "Himachal Pradesh": "02", "Punjab": "03", "Chandigarh": "04", "Uttarakhand": "05",
  "Haryana": "06", "Delhi": "07", "Rajasthan": "08", "Uttar Pradesh": "09", "Bihar": "10", "Sikkim": "11",
  "Arunachal Pradesh": "12", "Nagaland": "13", "Manipur": "14", "Mizoram": "15", "Tripura": "16", "Meghalaya": "17",
  "Assam": "18", "West Bengal": "19", "Jharkhand": "20", "Odisha": "21", "Chhattisgarh": "22", "Madhya Pradesh": "23",
  "Gujarat": "24", "Dadra and Nagar Haveli and Daman and Diu": "26", "Maharashtra": "27", "Karnataka": "29",
  "Goa": "30", "Lakshadweep": "31", "Kerala": "32", "Tamil Nadu": "33", "Puducherry": "34",
  "Andaman and Nicobar Islands": "35", "Telangana": "36", "Andhra Pradesh": "37", "Ladakh": "38",
};

const r2 = (n) => Math.round(n * 100) / 100;
const f2 = (n) => r2(n).toFixed(2);
function h(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }

// Rupees in words, Indian system (e.g. 717 -> "Seven Hundred Seventeen Rupees Only").
export function inWords(amount) {
  const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (n) => (n < 20 ? a[n] : b[Math.floor(n / 10)] + (n % 10 ? " " + a[n % 10] : ""));
  const three = (n) => (n >= 100 ? a[Math.floor(n / 100)] + " Hundred" + (n % 100 ? " " + two(n % 100) : "") : two(n));
  let rupees = Math.floor(amount), paise = Math.round((amount - rupees) * 100), out = [];
  const parts = [[10000000, "Crore"], [100000, "Lakh"], [1000, "Thousand"]];
  for (const [v, w] of parts) if (rupees >= v) { out.push(three(Math.floor(rupees / v)) + " " + w); rupees %= v; }
  if (rupees) out.push(three(rupees));
  const words = (out.join(" ") || "Zero") + " Rupees";
  return words + (paise ? " and " + two(paise) + " Paise" : "") + " Only";
}

// Works out every figure on the invoice from a stored order.
export function buildInvoice(order) {
  const c = order.customer;
  const intra = c.state === SELLER.state;
  const lines = order.lines.map((l) => {
    const rate = Number(l.gst ?? 5), value = l.total;
    const taxable = r2(value / (1 + rate / 100)), tax = r2(value - taxable);
    return { name: l.name, hsn: l.hsn || "", qty: l.qty, price: l.price, rate, taxable, tax, value };
  });
  // Delivery charge follows the main goods' GST rate (composite supply).
  if (order.shipping) {
    const rate = Math.max(...lines.map((l) => l.rate)), value = order.shipping;
    const taxable = r2(value / (1 + rate / 100));
    lines.push({ name: "Delivery charges", hsn: "9965", qty: 1, price: value, rate, taxable, tax: r2(value - taxable), value });
  }
  for (const l of lines) {
    if (intra) { l.cgst = r2(l.tax / 2); l.sgst = r2(l.tax - l.cgst); l.igst = 0; }
    else { l.cgst = 0; l.sgst = 0; l.igst = l.tax; }
  }
  const sum = (k) => r2(lines.reduce((s, l) => s + l[k], 0));
  return {
    no: order.invoice.no, date: order.invoice.date, orderId: order.orderId, orderDate: order.createdAt,
    intra, lines, placeOfSupply: `${c.state} (${STATE_CODES[c.state] || "--"})`,
    taxable: sum("taxable"), cgst: sum("cgst"), sgst: sum("sgst"), igst: sum("igst"), total: order.total,
    customer: c, method: order.method,
  };
}

const dateIN = (iso) => new Date(iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });

// The invoice as HTML with inline styles, so it looks the same in an email and on the web page.
export function invoiceHtml(inv) {
  const c = inv.customer, td = "padding:6px 8px;border-bottom:1px solid #e5ddd0;vertical-align:top", th = td + ";background:#F4EFE5;text-align:left;font-weight:700";
  const num = td + ";text-align:right;white-space:nowrap";
  const taxHead = inv.intra ? `<th style="${th};text-align:right">CGST</th><th style="${th};text-align:right">SGST</th>` : `<th style="${th};text-align:right">IGST</th>`;
  const rows = inv.lines.map((l) => `<tr><td style="${td}">${h(l.name)}</td><td style="${td}">${h(l.hsn)}</td><td style="${num}">${l.qty}</td>
    <td style="${num}">${f2(l.taxable)}</td><td style="${num}">${l.rate}%</td>
    ${inv.intra ? `<td style="${num}">${f2(l.cgst)}</td><td style="${num}">${f2(l.sgst)}</td>` : `<td style="${num}">${f2(l.igst)}</td>`}
    <td style="${num}">${f2(l.value)}</td></tr>`).join("");
  return `<div style="font:14px Arial,Helvetica,sans-serif;color:#222;max-width:760px;border:1px solid #e5ddd0;padding:20px;background:#fff">
<table style="width:100%;border-collapse:collapse"><tr>
<td style="vertical-align:top"><div style="font-size:22px;font-weight:700;color:#1D5A1E">FarmFLAX</div>
<div style="font-weight:700;margin-top:4px">${h(SELLER.name)}</div><div>${h(SELLER.address)}</div>
<div>GSTIN: <b>${SELLER.gstin}</b> · State: ${SELLER.state} (${SELLER.stateCode})</div><div>${SELLER.email} · ${SELLER.phone}</div></td>
<td style="vertical-align:top;text-align:right;white-space:nowrap"><div style="font-size:20px;font-weight:700">TAX INVOICE</div>
<div>Invoice no: <b>${h(inv.no)}</b></div><div>Invoice date: ${dateIN(inv.date)}</div><div>Order: ${h(inv.orderId)} (${dateIN(inv.orderDate)})</div></td>
</tr></table>
<table style="width:100%;border-collapse:collapse;margin-top:14px"><tr>
<td style="vertical-align:top;width:60%"><div style="font-weight:700;color:#5E5B52;font-size:12px;letter-spacing:.06em">BILL TO / SHIP TO</div>
<div style="font-weight:700">${h(c.name)}</div><div>${h([c.line1, c.line2, c.city].filter(Boolean).join(", "))}</div>
<div>${h(c.state)} ${h(c.pincode)}</div><div>Phone: +91 ${h(c.phone)}${c.email ? " · " + h(c.email) : ""}</div></td>
<td style="vertical-align:top;text-align:right"><div>Place of supply: <b>${h(inv.placeOfSupply)}</b></div><div>Reverse charge: No</div>
<div>Payment: ${inv.method === "online" ? "Paid online" : inv.method === "cod" ? "Cash on delivery" : "Paid"}</div></td>
</tr></table>
<table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:13px">
<tr><th style="${th}">Item</th><th style="${th}">HSN/SAC</th><th style="${th};text-align:right">Qty</th><th style="${th};text-align:right">Taxable value</th>
<th style="${th};text-align:right">GST</th>${taxHead}<th style="${th};text-align:right">Amount</th></tr>
${rows}
<tr><td colspan="3" style="${td};font-weight:700">Total</td><td style="${num};font-weight:700">${f2(inv.taxable)}</td><td style="${td}"></td>
${inv.intra ? `<td style="${num};font-weight:700">${f2(inv.cgst)}</td><td style="${num};font-weight:700">${f2(inv.sgst)}</td>` : `<td style="${num};font-weight:700">${f2(inv.igst)}</td>`}
<td style="${num};font-weight:700">₹${f2(inv.total)}</td></tr>
</table>
<p style="margin:12px 0 0"><b>Amount in words:</b> ${inWords(inv.total)}</p>
<p style="margin:6px 0 0;color:#5E5B52;font-size:12px">Prices include GST. ${inv.intra ? "CGST and SGST" : "IGST"} shown above is included in the amount.
This is a computer-generated invoice and does not need a signature.</p>
</div>`;
}

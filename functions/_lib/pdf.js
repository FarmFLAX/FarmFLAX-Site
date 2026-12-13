// Builds the GST invoice as a real PDF file (A4), with no outside libraries.
// Uses the built-in PDF fonts Helvetica / Helvetica-Bold, so text is limited to English letters;
// other characters are replaced and the rupee sign is written as "Rs.".
import { SELLER, inWords } from "./invoice.js";

const W = {}, WB = {};
(function () {
  const reg = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const bold = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
  for (let i = 0; i < reg.length; i++) { W[String.fromCharCode(32 + i)] = reg[i]; WB[String.fromCharCode(32 + i)] = bold[i]; }
})();

function clean(s) {
  return String(s == null ? "" : s).replace(/₹/g, "Rs.").replace(/[×✕]/g, "x").replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/[·•]/g, "-").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e]/g, "?");
}
const width = (s, size, bold) => [...s].reduce((t, ch) => t + ((bold ? WB : W)[ch] || 556), 0) * size / 1000;
const esc = (s) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
const f2 = (n) => (Math.round(n * 100) / 100).toFixed(2);

function wrap(text, size, bold, max) {
  const words = clean(text).split(" "), out = []; let line = "";
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (width(t, size, bold) <= max || !line) line = t; else { out.push(line); line = w; }
  }
  if (line) out.push(line);
  return out;
}

class Doc {
  constructor() { this.pages = []; this.newPage(); }
  newPage() { this.ops = []; this.pages.push(this.ops); this.y = 800; }
  text(x, y, s, { size = 9, bold = false, align = "left", color = [0.13, 0.13, 0.13] } = {}) {
    s = clean(s); const w = width(s, size, bold);
    const tx = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
    this.ops.push(`${color.join(" ")} rg BT /${bold ? "F2" : "F1"} ${size} Tf ${tx.toFixed(2)} ${y.toFixed(2)} Td (${esc(s)}) Tj ET`);
  }
  line(x1, y1, x2, y2, c = [0.85, 0.82, 0.76], w = 0.6) { this.ops.push(`${c.join(" ")} RG ${w} w ${x1} ${y1} m ${x2} ${y2} l S`); }
  rect(x, y, w, h, c) { this.ops.push(`${c.join(" ")} rg ${x} ${y} ${w} ${h} re f`); }
  bytes() {
    const objs = [], add = (s) => { objs.push(s); return objs.length; };
    const catalog = add(""), pagesId = add(""), f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const f2id = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    const kids = [];
    for (const ops of this.pages) {
      const stream = ops.join("\n");
      const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2id} 0 R >> >> /Contents ${content} 0 R >>`));
    }
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + " 0 R").join(" ")}] /Count ${kids.length} >>`;
    let out = "%PDF-1.4\n", offsets = [];
    objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
    out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return new TextEncoder().encode(out); // all text is ASCII, so one byte per character
  }
}

const GREEN = [0.114, 0.353, 0.118], GREY = [0.37, 0.36, 0.32];
const dateIN = (iso) => new Date(iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });

export function invoicePdf(inv) {
  const d = new Doc(), L = 40, R = 555;
  // Header
  d.text(L, 800, "FarmFLAX", { size: 20, bold: true, color: GREEN });
  d.text(L, 784, "Feel Life At eXcellence", { size: 8, color: GREY });
  d.text(R, 800, "TAX INVOICE", { size: 16, bold: true, align: "right" });
  d.text(R, 784, `Invoice no: ${inv.no}`, { bold: true, align: "right" });
  d.text(R, 772, `Invoice date: ${dateIN(inv.date)}`, { align: "right" });
  d.text(R, 760, `Order: ${inv.orderId} (${dateIN(inv.orderDate)})`, { align: "right" });
  let y = 764;
  d.text(L, y, SELLER.name, { bold: true }); y -= 12;
  for (const l of wrap(SELLER.address, 9, false, 280)) { d.text(L, y, l); y -= 12; }
  d.text(L, y, `GSTIN: ${SELLER.gstin}   State: ${SELLER.state} (${SELLER.stateCode})`); y -= 12;
  d.text(L, y, `${SELLER.email}   ${SELLER.phone}`); y -= 18;
  d.line(L, y, R, y); y -= 16;

  // Customer
  const c = inv.customer, top = y;
  d.text(L, y, "BILL TO / SHIP TO", { size: 8, bold: true, color: GREY }); y -= 13;
  d.text(L, y, c.name, { bold: true }); y -= 12;
  for (const l of wrap([c.line1, c.line2, c.city].filter(Boolean).join(", "), 9, false, 300)) { d.text(L, y, l); y -= 12; }
  d.text(L, y, `${c.state} ${c.pincode}`); y -= 12;
  d.text(L, y, `Phone: +91 ${c.phone}${c.email ? "   " + c.email : ""}`); y -= 12;
  d.text(R, top - 13, `Place of supply: ${inv.placeOfSupply}`, { align: "right", bold: true });
  d.text(R, top - 25, "Reverse charge: No", { align: "right" });
  d.text(R, top - 37, `Payment: ${inv.method === "online" ? "Paid online" : inv.method === "cod" ? "Cash on delivery" : "Paid"}`, { align: "right" });
  y -= 14;

  // Table
  const cols = inv.intra
    ? [["Item", L + 4, "left"], ["HSN/SAC", 230, "left"], ["Qty", 300, "right"], ["Taxable", 365, "right"], ["GST", 400, "right"], ["CGST", 450, "right"], ["SGST", 500, "right"], ["Amount", R - 4, "right"]]
    : [["Item", L + 4, "left"], ["HSN/SAC", 250, "left"], ["Qty", 330, "right"], ["Taxable", 405, "right"], ["GST", 445, "right"], ["IGST", 495, "right"], ["Amount", R - 4, "right"]];
  const itemW = (inv.intra ? 230 : 250) - L - 10;
  const head = () => { d.rect(L, y - 5, R - L, 17, [0.957, 0.937, 0.898]); cols.forEach(([t, x, a]) => d.text(x, y, t, { bold: true, align: a, size: 8.5 })); y -= 18; };
  head();
  for (const l of inv.lines) {
    const nameLines = wrap(l.name, 9, false, itemW);
    if (y - nameLines.length * 11 < 140) { d.newPage(); y = 800; head(); }
    const vals = inv.intra ? [l.hsn, String(l.qty), f2(l.taxable), l.rate + "%", f2(l.cgst), f2(l.sgst), f2(l.value)] : [l.hsn, String(l.qty), f2(l.taxable), l.rate + "%", f2(l.igst), f2(l.value)];
    nameLines.forEach((t, i) => d.text(L + 4, y - i * 11, t));
    vals.forEach((v, i) => d.text(cols[i + 1][1], y, v, { align: cols[i + 1][2] }));
    y -= nameLines.length * 11 + 7; d.line(L, y + 11, R, y + 11);
  }
  y -= 4;
  const tot = inv.intra ? ["", "", "", f2(inv.taxable), "", f2(inv.cgst), f2(inv.sgst), "Rs. " + f2(inv.total)] : ["", "", "", f2(inv.taxable), "", f2(inv.igst), "Rs. " + f2(inv.total)];
  d.text(L + 4, y, "Total", { bold: true });
  tot.forEach((v, i) => { if (v) d.text(cols[i][1], y, v, { bold: true, align: cols[i][2] }); });
  y -= 8; d.line(L, y, R, y, [0.3, 0.3, 0.3], 0.8); y -= 18;

  for (const l of wrap(`Amount in words: ${inWords(inv.total)}`, 9.5, true, R - L)) { d.text(L, y, l, { bold: true, size: 9.5 }); y -= 13; }
  y -= 4;
  d.text(L, y, `Prices include GST. ${inv.intra ? "CGST and SGST" : "IGST"} shown above is included in the amount.`, { size: 8.5, color: GREY }); y -= 11;
  d.text(L, y, "This is a computer-generated invoice and does not need a signature.", { size: 8.5, color: GREY });
  d.text(R, 40, "Thank you for shopping with FarmFLAX", { size: 8.5, color: GREEN, align: "right" });
  return d.bytes();
}

export const invoiceFileName = (no) => `FarmFLAX-Invoice-${String(no).replace(/[^A-Za-z0-9-]+/g, "-")}.pdf`;

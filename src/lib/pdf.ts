/** A tiny table-to-PDF writer (A4 landscape, Helvetica). No libraries needed, so it works offline too. */
export type Letterhead = { name: string; lines: string[] };
export type Logo = { bytes: Uint8Array; w: number; h: number };
export type PdfTable = { title: string; subtitle?: string; head: string[]; widths: number[]; right: boolean[]; rows: string[][]; foot?: string[];
  /** Signature lines under the table, each with its caption underneath (e.g. "Authorized signatory"). */
  signatures?: string[] };

const W = 842, H = 595, M = 30; // A4 landscape in points
/** Non-Latin characters become "?"; brackets are escaped later, when the text is written. */
const plain = (s: string) => s.replace(/[^\x20-\x7e]/g, "?");
const esc = (s: string) => s.replace(/[^\x20-\x7e]/g, "?").replace(/([\\()])/g, "\\$1"); // plain Latin text only

function fit(s: string, w: number, size: number) {
  const max = Math.floor(w / (size * 0.5));
  return s.length > max ? s.slice(0, Math.max(1, max - 1)) + "." : s;
}

/** Turn a picture (data/blob URL) into JPEG bytes on a white background, for embedding in the PDF. */
export async function logoJpeg(src: string): Promise<Logo | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const k = Math.min(1, 400 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const x = c.getContext("2d");
    if (!x) return null;
    x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
    const bin = atob(c.toDataURL("image/jpeg", 0.9).split(",")[1]);
    return { bytes: Uint8Array.from(bin, (ch) => ch.charCodeAt(0)), w, h };
  } catch { return null; }
}

export function tablePdf(t: PdfTable, head?: Letterhead, logo?: Logo | null): Blob {
  const total = t.widths.reduce((a, b) => a + b, 0);
  const cols = t.widths.map((w) => (w / total) * (W - 2 * M));
  const xs = cols.map((_, i) => M + cols.slice(0, i).reduce((a, b) => a + b, 0));
  const pages: string[] = [];
  let out = "";
  let y = 0;
  const text = (s: string, x: number, yy: number, size: number, bold = false, right = false, w = 0) => {
    const v = fit(esc(s), w || 400, size);
    const tw = v.length * size * 0.5;
    out += `BT /${bold ? "F2" : "F1"} ${size} Tf ${(right ? x + w - tw - 4 : x + 4).toFixed(1)} ${yy.toFixed(1)} Td (${v}) Tj ET\n`;
  };
  const line = (yy: number) => { out += `0.8 G ${M} ${yy.toFixed(1)} m ${W - M} ${yy.toFixed(1)} l S\n`; };
  const row = (cells: string[], bold: boolean) => {
    cells.forEach((c, i) => text(c, xs[i], y, 8, bold, t.right[i], cols[i]));
    y -= 6; line(y); y -= 12;
  };
  const start = () => {
    if (out) pages.push(out);
    out = ""; y = H - M;
    if (head) {
      const lh = 46;
      let tx = M - 4;
      if (logo) {
        const k = Math.min(lh / logo.h, 150 / logo.w);
        out += `q ${(logo.w * k).toFixed(1)} 0 0 ${(logo.h * k).toFixed(1)} ${M} ${(y - lh).toFixed(1)} cm /Im1 Do Q\n`;
        tx = M + logo.w * k + 10;
      }
      text(head.name, tx, y - 14, 15, true, false, 600);
      head.lines.slice(0, 3).forEach((l, i) => text(l, tx, y - 27 - i * 10, 8.5, false, false, 600));
      y -= lh + 6; line(y); y -= 16;
    }
    text(t.title, M - 4, y, 14, true, false, 700); y -= 14;
    if (t.subtitle) { text(t.subtitle, M - 4, y, 9, false, false, 700); y -= 14; }
    y -= 6; row(t.head, true);
  };
  start();
  t.rows.forEach((r) => { if (y < M + 20) start(); row(r, false); });
  if (t.foot) { if (y < M + 20) start(); row(t.foot, true); }
  if (t.signatures?.length) {
    const need = 80;
    if (y - need < M) { pages.push(out); out = ""; y = H - M - 10; }
    y -= 50; // room to sign
    const bw = 220, gap = 40;
    t.signatures.forEach((label, i) => {
      const x = M + i * (bw + gap);
      out += `0.2 G ${x.toFixed(1)} ${y.toFixed(1)} m ${(x + bw).toFixed(1)} ${y.toFixed(1)} l S\n`;
      text(label, x - 4, y - 12, 9, true, false, bw);
    });
    y -= 30;
  }
  pages.push(out);

  const objs: string[] = [];
  const n = pages.length;
  const base = logo ? 6 : 5; // first page object
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = `<< /Type /Pages /Kids [${pages.map((_, i) => `${base + i * 2} 0 R`).join(" ")}] /Count ${n} >>`;
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";
  if (logo) {
    const data = Array.from(logo.bytes, (b) => String.fromCharCode(b)).join("");
    objs[5] = `<< /Type /XObject /Subtype /Image /Width ${logo.w} /Height ${logo.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.bytes.length} >>\nstream\n${data}\nendstream`;
  }
  const xo = logo ? " /XObject << /Im1 5 0 R >>" : "";
  pages.forEach((c, i) => {
    objs[base + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xo} >> /Contents ${base + 1 + i * 2} 0 R >>`;
    objs[base + 1 + i * 2] = `<< /Length ${c.length} >>\nstream\n${c}endstream`;
  });
  let pdf = "%PDF-1.4\n";
  const off: number[] = [];
  for (let i = 1; i < objs.length; i++) { off[i] = pdf.length; pdf += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + off.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([Uint8Array.from(pdf, (ch) => ch.charCodeAt(0) & 255)], { type: "application/pdf" });
}

export function downloadBlob(filename: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export type ReceiptPdfInput = {
  business: { name: string; lines: string[] };
  title: string; // RECEIPT or INVOICE
  meta: [string, string][]; // label / value pairs under the number
  /**
   * How the meta rows are set out. "split" (the default) puts the label left and the value against the right
   * edge, which suits a till receipt. "left" lines the values up in a column just after the labels, so a block of
   * customer details reads straight down the left-hand side instead of being flung to both margins.
   */
  metaAlign?: "split" | "left";
  /** "roll" (default) is the 80mm till slip; "a4" is the same document on a portrait A4 sheet. */
  page?: "roll" | "a4";
  number: string;
  when: string;
  items: { name: string; detail: string; total: string }[];
  /** Titled lists of label / amount rows, shown instead of items (a payslip's earnings and deductions). */
  groups?: { title: string; rows: [string, string][]; total?: [string, string] }[];
  totals: { label: string; value: string; bold?: boolean }[];
  note?: string;
  footer?: string;
};

/** A narrow one-page receipt (80 mm wide, as long as it needs to be), so it reads well in WhatsApp and prints on a till roll. */
export function receiptPdf(r: ReceiptPdfInput, logo?: Logo | null): Blob {
  // A till roll by default. "a4" lays the same document out on a full portrait sheet, for when it has to be filed
  // or emailed rather than torn off a printer.
  const A4 = r.page === "a4";
  const W2 = A4 ? 595 : 227, M2 = A4 ? 48 : 12, inner = W2 - 2 * M2;
  type Op = { t: "text"; s: string; x: number; y: number; size: number; bold: boolean; align: "l" | "r" | "c" } | { t: "rule"; y: number; dashed?: boolean };
  const ops: Op[] = [];
  let y = M2;
  const wrap = (s: string, size: number, width: number, bold = false) => {
    const fits = (t: string) => helvWidth(t, size, bold) <= width;
    const words = plain(s).split(/\s+/).filter(Boolean);
    const rows: string[] = [];
    let cur = "";
    for (let w of words) {
      if (cur && !fits(`${cur} ${w}`)) { rows.push(cur); cur = ""; }
      while (!fits(w) && w.length > 1) { let n = w.length - 1; while (n > 1 && !fits(w.slice(0, n))) n--; rows.push(w.slice(0, n)); w = w.slice(n); }
      cur = cur ? `${cur} ${w}` : w;
    }
    if (cur) rows.push(cur);
    return rows.length ? rows : [""];
  };
  const put = (s: string, size: number, o: { bold?: boolean; align?: "l" | "r" | "c"; x?: number; width?: number; gap?: number } = {}) => {
    const rows = wrap(s, size, o.width ?? inner, !!o.bold);
    for (const row of rows) { y += size; ops.push({ t: "text", s: row, x: o.x ?? M2, y, size, bold: !!o.bold, align: o.align ?? "l" }); y += (o.gap ?? 2.5); }
  };
  const pair = (a: string, b: string, size = 8.5, bold = false) => {
    const right = plain(b);
    const left = wrap(a, size, inner - helvWidth(right, size, bold) - 8, bold);
    left.forEach((row, i) => {
      y += size;
      ops.push({ t: "text", s: row, x: M2, y, size, bold, align: "l" });
      if (i === 0) ops.push({ t: "text", s: right, x: M2, y, size, bold, align: "r" });
      y += 2.5;
    });
  };
  const rule = (dashed = true) => { y += 3; ops.push({ t: "rule", y, dashed }); y += 5; };

  let logoH = 0, logoW = 0;
  if (logo) { const k = Math.min(56 / logo.h, 150 / logo.w); logoW = logo.w * k; logoH = logo.h * k; }
  const logoY = y;
  if (logo) y += logoH + 4;
  put(r.business.name, 12, { bold: true, align: "c" });
  r.business.lines.forEach((l) => put(l, 7.5, { align: "c" }));
  rule();
  put(`${r.title} ${r.number}`, 9.5, { bold: true, align: "c" });
  put(r.when, 8, { align: "c" });
  y += 2;
  if (r.metaAlign === "left") {
    // One column for the labels, the values starting where the longest label ends.
    const labelW = Math.max(...r.meta.map(([a]) => helvWidth(plain(a), 8, true))) + 7;
    r.meta.forEach(([a, b]) => {
      const rows = wrap(b, 8, inner - labelW);
      rows.forEach((row, i) => {
        y += 8;
        if (i === 0) ops.push({ t: "text", s: plain(a), x: M2, y, size: 8, bold: true, align: "l" });
        ops.push({ t: "text", s: row, x: M2 + labelW, y, size: 8, bold: false, align: "l" });
        y += 2.5;
      });
    });
  } else {
      // A label too wide for its column gets its own line with the value under it. Without this it is squeezed into
    // the narrow label column and comes out a letter at a time down the page.
    r.meta.forEach(([a, b]) => {
      if (helvWidth(plain(a), 8, true) > inner * 0.45) {
        y += 8; ops.push({ t: "text", s: plain(a), x: M2, y, size: 8, bold: true, align: "l" }); y += 2.5;
        wrap(b, 8, inner).forEach((row) => { y += 8; ops.push({ t: "text", s: row, x: M2, y, size: 8, bold: false, align: "l" }); y += 2.5; });
      } else {
        pair(a, b, 8);
      }
    });
  }
  rule();
  if (r.groups) {
    r.groups.forEach((g, i) => {
      if (i) y += 5;
      put(g.title.toUpperCase(), 7.5, { bold: true });
      if (!g.rows.length) put("None", 8);
      g.rows.forEach(([a, b]) => pair(a, b, 8.5));
      if (g.total) pair(g.total[0], g.total[1], 8.5, true);
    });
  } else r.items.forEach((it) => { pair(it.name, it.total, 8.5, true); put(it.detail, 7.5, { gap: 4 }); });
  rule();
  r.totals.forEach((t) => pair(t.label, t.value, t.bold ? 10 : 8.5, !!t.bold));
  if (r.note) { y += 3; put(r.note, 8, { bold: true }); }
  rule();
  put(r.footer ?? "Thank you for your patronage.", 8, { align: "c" });
  // A roll is exactly as long as the slip; an A4 sheet is a sheet, however little is on it.
  const H2 = A4 ? 842 : Math.ceil(y + M2);

  let c = "";
  const X = (op: Extract<Op, { t: "text" }>) => {
    const tw = helvWidth(op.s, op.size, op.bold);
    return op.align === "r" ? W2 - M2 - tw : op.align === "c" ? (W2 - tw) / 2 : op.x;
  };
  if (logo) c += `q ${logoW.toFixed(1)} 0 0 ${logoH.toFixed(1)} ${((W2 - logoW) / 2).toFixed(1)} ${(H2 - logoY - logoH).toFixed(1)} cm /Im1 Do Q\n`;
  for (const op of ops) {
    if (op.t === "rule") c += `0.6 G ${op.dashed ? "[2 2] 0 d" : "[] 0 d"} ${M2} ${(H2 - op.y).toFixed(1)} m ${W2 - M2} ${(H2 - op.y).toFixed(1)} l S\n`;
    else c += `BT /${op.bold ? "F2" : "F1"} ${op.size} Tf ${X(op).toFixed(1)} ${(H2 - op.y).toFixed(1)} Td (${op.s.replace(/([\\()])/g, "\\$1")}) Tj ET\n`;
  }

  const objs: string[] = [];
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = "<< /Type /Pages /Kids [5 0 R] /Count 1 >>";
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";
  const xo = logo ? " /XObject << /Im1 7 0 R >>" : "";
  objs[5] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W2} ${H2}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xo} >> /Contents 6 0 R >>`;
  objs[6] = `<< /Length ${c.length} >>\nstream\n${c}endstream`;
  if (logo) {
    const data = Array.from(logo.bytes, (b) => String.fromCharCode(b)).join("");
    objs[7] = `<< /Type /XObject /Subtype /Image /Width ${logo.w} /Height ${logo.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.bytes.length} >>\nstream\n${data}\nendstream`;
  }
  let pdf = "%PDF-1.4\n";
  const off: number[] = [];
  for (let i = 1; i < objs.length; i++) { off[i] = pdf.length; pdf += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + off.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([Uint8Array.from(pdf, (ch) => ch.charCodeAt(0) & 255)], { type: "application/pdf" });
}

// Advance widths (1/1000 em) of Helvetica and Helvetica-Bold for characters 32..126, so centring and wrapping use the real text width.
const HELV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const HELV_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
function helvWidth(s: string, size: number, bold: boolean): number {
  const t = bold ? HELV_BOLD : HELV;
  let w = 0;
  for (const ch of s) { const c = ch.charCodeAt(0); w += (c >= 32 && c <= 126 ? t[c - 32] : 556); }
  return (w * size) / 1000;
}

export type InvoicePdfInput = {
  business: { name: string; lines: string[] };
  /** The big heading, set over two lines if it has two words ("PROFORMA INVOICE"). */
  title: string;
  /** The short facts beside the heading: number, currency, how many lines. */
  facts: [string, string][];
  billTo: { heading: string; name: string; lines: string[] };
  summary: { heading: string; rows: [string, string][]; note?: string };
  columns: { head: string; width: number; right?: boolean }[];
  rows: string[][];
  totals: { label: string; value: string; strong?: boolean }[];
  /** Where to pay: one bordered card per account. */
  pay?: { heading: string; caption?: string; cards: { title: string; rows: [string, string][] }[]; note?: string };
  footer?: string;
  reference?: string;
};

/**
 * A full A4 invoice, laid out the way the document on screen is.
 *
 * The A4 copy used to be the till-slip writer pointed at a bigger sheet: a narrow column of dashed rules marooned
 * at the top of an empty page. It is the copy customers are sent and file, so it is set out properly here — the
 * letterhead across the top, who it is for and what it comes to side by side, a ruled table, and the bank details
 * in their own boxes at the foot.
 *
 * The table carries on over as many sheets as it needs, repeating its headings, so a long quote is never cut.
 */
export function invoicePdf(v: InvoicePdfInput, logo?: Logo | null): Blob {
  const W2 = 595, H2 = 842, M2 = 44, inner = W2 - 2 * M2;
  const INK = 0.13, SOFT = 0.42, LINE = 0.8, BAR = 0.17;

  type Op =
    | { t: "text"; s: string; x: number; y: number; size: number; bold: boolean; align: "l" | "r"; g: number }
    | { t: "rect"; x: number; y: number; w: number; h: number; fill?: number; stroke?: number }
    | { t: "rule"; x: number; w: number; y: number; g: number };

  const pages: Op[][] = [];
  let ops: Op[] = [];
  let y = M2;

  const wrap = (s: string, size: number, width: number, bold = false) => {
    const fits = (t: string) => helvWidth(t, size, bold) <= width;
    const words = plain(s).split(/\s+/).filter(Boolean);
    const rows: string[] = [];
    let cur = "";
    for (let w of words) {
      if (cur && !fits(`${cur} ${w}`)) { rows.push(cur); cur = ""; }
      while (!fits(w) && w.length > 1) { let n = w.length - 1; while (n > 1 && !fits(w.slice(0, n))) n--; rows.push(w.slice(0, n)); w = w.slice(n); }
      cur = cur ? `${cur} ${w}` : w;
    }
    if (cur) rows.push(cur);
    return rows.length ? rows : [""];
  };
  const text = (s: string, x: number, at: number, size: number, o: { bold?: boolean; align?: "l" | "r"; g?: number } = {}) =>
    ops.push({ t: "text", s: plain(s), x, y: at, size, bold: !!o.bold, align: o.align ?? "l", g: o.g ?? INK });
  /** A block of wrapped text from `at` downwards; returns the height it used. */
  const block = (s: string, x: number, at: number, size: number, width: number,
    o: { bold?: boolean; g?: number; lead?: number; align?: "l" | "r" } = {}) => {
    const rows = wrap(s, size, width, o.bold);
    const lead = o.lead ?? size + 3.5;
    rows.forEach((row, i) => text(row, x, at + size + i * lead, size, o));
    return rows.length * lead;
  };

  // ---- letterhead -------------------------------------------------------------------------------------------
  let logoW = 0, logoH = 0;
  if (logo) { const k = Math.min(64 / logo.h, 120 / logo.w); logoW = logo.w * k; logoH = logo.h * k; }
  const headTop = y;
  if (logo) y += logoH + 10;
  y += block(v.business.name, M2, y, 13, inner * 0.48, { bold: true });
  y += 2;
  v.business.lines.forEach((l) => { y += block(l, M2, y, 8.5, inner * 0.48, { g: SOFT }); });
  const leftBottom = y;

  // The heading sits to the right of the letterhead, against a heavy rule.
  const rx = M2 + inner * 0.55;
  let ry = headTop + 4;
  ops.push({ t: "rect", x: rx - 12, y: ry, w: 3, h: 44, fill: BAR });
  v.title.split(" ").forEach((word, i) => text(word, rx, ry + 18 + i * 20, 19, { bold: true }));
  ry += v.title.includes(" ") ? 52 : 32;
  v.facts.forEach(([a, b]) => {
    text(`${a} :`, rx, ry + 9, 8.5, { g: SOFT });
    text(b, rx + 92, ry + 9, 8.5, { bold: true });
    ry += 13;
  });

  y = Math.max(leftBottom, ry) + 16;

  // ---- who it is for, and what it comes to ------------------------------------------------------------------
  const boxW = (inner - 14) / 2, boxTop = y;
  const billLines = [v.billTo.name, ...v.billTo.lines];
  let bh = 12;
  billLines.forEach((l, i) => { bh += wrap(l, i === 0 ? 10 : 8.5, boxW - 24, i === 0).length * (i === 0 ? 14 : 12); });
  let sh = 12;
  v.summary.rows.forEach(() => { sh += 14; });
  if (v.summary.note) sh += wrap(v.summary.note, 7.5, boxW - 24, false).length * 11;
  const boxH = Math.max(bh, sh) + 34;

  [[M2, v.billTo.heading], [M2 + boxW + 14, v.summary.heading]].forEach(([bx, heading]) => {
    ops.push({ t: "rect", x: bx as number, y: boxTop, w: boxW, h: boxH, stroke: LINE });
    text(heading as string, (bx as number) + 12, boxTop + 18, 8, { bold: true, g: SOFT });
  });

  let by = boxTop + 26;
  billLines.forEach((l, i) => { by += block(l, M2 + 12, by, i === 0 ? 10 : 8.5, boxW - 24, { bold: i === 0, g: i === 0 ? INK : SOFT }); });

  let sy = boxTop + 26;
  v.summary.rows.forEach(([a, b]) => {
    text(a, M2 + boxW + 26, sy + 10, 8.5, { g: SOFT });
    text(b, M2 + boxW + 26 + 62, sy + 10, 9.5, { bold: true });
    sy += 14;
  });
  if (v.summary.note) sy += block(v.summary.note, M2 + boxW + 26, sy + 2, 7.5, boxW - 24, { g: SOFT });

  y = boxTop + boxH + 20;

  // ---- the lines --------------------------------------------------------------------------------------------
  const total = v.columns.reduce((a, c) => a + c.width, 0);
  const cw = v.columns.map((c) => (c.width / total) * inner);
  const cx = cw.map((_, i) => M2 + cw.slice(0, i).reduce((a, b) => a + b, 0));
  const PAD = 8;

  const headRow = () => {
    ops.push({ t: "rect", x: M2, y, w: inner, h: 22, fill: BAR });
    v.columns.forEach((c, i) => text(c.head, c.right ? cx[i] + cw[i] - PAD : cx[i] + PAD, y + 14.5, 7.5,
      { bold: true, align: c.right ? "r" : "l", g: 1 }));
    y += 22;
  };
  headRow();

  const FOOT_ROOM = 120;
  v.rows.forEach((row) => {
    const hs = row.map((cell, i) => wrap(cell, 8.5, cw[i] - PAD * 2).length);
    const h = Math.max(...hs) * 12 + 8;

    if (y + h > H2 - M2 - FOOT_ROOM) {
      pages.push(ops); ops = []; y = M2; headRow();
    }

    row.forEach((cell, i) => {
      const c = v.columns[i];
      block(cell, c.right ? cx[i] + cw[i] - PAD : cx[i] + PAD, y, 8.5, cw[i] - PAD * 2,
        { g: i === 0 ? INK : SOFT, align: c.right ? "r" : "l", lead: 12 });
    });
    y += h;
    ops.push({ t: "rule", x: M2, w: inner, y, g: 0.88 });
  });

  // ---- totals -----------------------------------------------------------------------------------------------
  y += 10;
  const tw = 220, tx = M2 + inner - tw;
  v.totals.forEach((t) => {
    if (t.strong) {
      ops.push({ t: "rect", x: tx, y, w: tw, h: 26, fill: BAR });
      text(t.label, tx + 12, y + 17, 9.5, { bold: true, g: 1 });
      text(t.value, tx + tw - 12, y + 17, 11, { bold: true, align: "r", g: 1 });
      y += 26;
    } else {
      text(t.label, tx + 12, y + 12, 8.5, { g: SOFT });
      text(t.value, tx + tw - 12, y + 12, 9, { align: "r" });
      y += 18;
    }
  });

  // ---- where to pay -----------------------------------------------------------------------------------------
  if (v.pay && v.pay.cards.length) {
    y += 22;
    const cards = v.pay.cards.slice(0, 3);
    const gap = 10, cardW = (inner - gap * (cards.length - 1)) / cards.length;
    let cardH = 30;
    cards.forEach((c) => {
      let h = 30;
      h += wrap(c.title, 8, cardW - 20, true).length * 11;
      c.rows.forEach(([, b]) => { h += wrap(b, 8, cardW - 20 - 54).length * 11 + 2; });
      cardH = Math.max(cardH, h);
    });

    if (y + cardH + 46 > H2 - M2) { pages.push(ops); ops = []; y = M2; }

    text(v.pay.heading, M2, y + 10, 9.5, { bold: true });
    if (v.pay.caption) text(v.pay.caption, M2, y + 22, 7.5, { g: SOFT });
    y += 30;

    cards.forEach((c, i) => {
      const x = M2 + i * (cardW + gap);
      ops.push({ t: "rect", x, y, w: cardW, h: cardH, stroke: LINE });
      let cy = y + 6;
      cy += block(c.title, x + 10, cy, 8, cardW - 20, { bold: true });
      cy += 2;
      c.rows.forEach(([a, b]) => {
        text(a, x + 10, cy + 8, 7.5, { g: SOFT });
        cy += block(b, x + 10 + 54, cy, 8, cardW - 20 - 54, { bold: true }) + 2;
      });
    });
    y += cardH + 10;
    if (v.pay.note) y += block(v.pay.note, M2, y, 7.5, inner, { g: SOFT });
  }

  pages.push(ops);

  // ---- foot, on every sheet ----------------------------------------------------------------------------------
  const footY = H2 - M2 - 14;
  pages.forEach((page, i) => {
    ops = page;
    ops.push({ t: "rule", x: M2, w: inner, y: footY - 10, g: 0.85 });
    if (v.footer) text(v.footer, M2, footY, 8, { g: SOFT });
    const right = [v.reference, pages.length > 1 ? `Page ${i + 1} of ${pages.length}` : ""].filter(Boolean).join("   ");
    if (right) text(right, M2 + inner, footY, 8, { align: "r", g: SOFT });
  });

  // ---- render -----------------------------------------------------------------------------------------------
  const streams = pages.map((page, pageIndex) => {
    let c = "";
    if (logo && pageIndex === 0) {
      c += `q ${logoW.toFixed(1)} 0 0 ${logoH.toFixed(1)} ${M2} ${(H2 - headTop - logoH).toFixed(1)} cm /Im1 Do Q\n`;
    }
    for (const op of page) {
      if (op.t === "rect") {
        if (op.fill !== undefined) c += `${op.fill} g ${op.x.toFixed(1)} ${(H2 - op.y - op.h).toFixed(1)} ${op.w.toFixed(1)} ${op.h.toFixed(1)} re f\n`;
        if (op.stroke !== undefined) c += `${op.stroke} G 0.7 w ${op.x.toFixed(1)} ${(H2 - op.y - op.h).toFixed(1)} ${op.w.toFixed(1)} ${op.h.toFixed(1)} re S\n`;
      } else if (op.t === "rule") {
        c += `${op.g} G 0.6 w [] 0 d ${op.x.toFixed(1)} ${(H2 - op.y).toFixed(1)} m ${(op.x + op.w).toFixed(1)} ${(H2 - op.y).toFixed(1)} l S\n`;
      } else {
        const x = op.align === "r" ? op.x - helvWidth(op.s, op.size, op.bold) : op.x;
        c += `${op.g} g BT /${op.bold ? "F2" : "F1"} ${op.size} Tf ${x.toFixed(1)} ${(H2 - op.y).toFixed(1)} Td (${op.s.replace(/([\\()])/g, "\\$1")}) Tj ET\n`;
      }
    }
    return c;
  });

  const objs: string[] = [];
  const base = logo ? 6 : 5;
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = `<< /Type /Pages /Kids [${streams.map((_, i) => `${base + i * 2} 0 R`).join(" ")}] /Count ${streams.length} >>`;
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";
  if (logo) {
    const data = Array.from(logo.bytes, (b) => String.fromCharCode(b)).join("");
    objs[5] = `<< /Type /XObject /Subtype /Image /Width ${logo.w} /Height ${logo.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.bytes.length} >>\nstream\n${data}\nendstream`;
  }
  const xo = logo ? " /XObject << /Im1 5 0 R >>" : "";
  streams.forEach((c, i) => {
    objs[base + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W2} ${H2}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xo} >> /Contents ${base + 1 + i * 2} 0 R >>`;
    objs[base + 1 + i * 2] = `<< /Length ${c.length} >>\nstream\n${c}endstream`;
  });
  let pdf = "%PDF-1.4\n";
  const off: number[] = [];
  for (let i = 1; i < objs.length; i++) { off[i] = pdf.length; pdf += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + off.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([Uint8Array.from(pdf, (ch) => ch.charCodeAt(0) & 255)], { type: "application/pdf" });
}

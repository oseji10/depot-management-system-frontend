import { formatAmount, formatDate } from "./format";
import { receiptPdf } from "./pdf";
import { fetchLogo, type StoreHead } from "./receipt-pdf";
import type { Proforma } from "./types";
import { isPieceName } from "./units";

const naira = (k: number) => `N${formatAmount(k)}`;

/** "Coke 50cl · Crate" → ["Coke 50cl", "Crate"] (as the printed proforma shows it); a typed line has no unit. */
function split(description: string): [string, string] {
  const text = description.replace(/(\S+) \1(?= · |$)/i, "$1");
  const at = text.lastIndexOf(" · ");
  if (at === -1) return [text, ""];
  const unit = text.slice(at + 3);
  return [text.slice(0, at), isPieceName(unit) ? "" : unit];
}

/**
 * The proforma as a PDF file: what is sent on WhatsApp, and what is shared, saved or printed where the browser cannot
 * print the page itself (an iPad using the app from its Home Screen). Same content as the printed one: items, totals,
 * notes and terms. The bank details on the printed A4 copy are left out here, as asked: this is the copy that goes
 * to the customer from a tablet.
 */
export async function proformaFile(p: Proforma, store: StoreHead): Promise<File> {
  const totals: { label: string; value: string; bold?: boolean }[] = [{ label: "Subtotal", value: naira(p.subtotal) }];
  if (p.discount > 0) totals.push({ label: "Discount", value: `-${naira(p.discount)}` });
  if (p.delivery_fee > 0) totals.push({ label: "Delivery", value: naira(p.delivery_fee) });
  totals.push({ label: "Total amount", value: naira(p.total), bold: true });

  // The PDF writer has no line breaks inside a paragraph, so these run on as one line.
  const note = [p.notes ?? "", p.terms ? `Terms: ${p.terms}` : ""].filter(Boolean).join(" ");

  const blob = receiptPdf({
    business: { name: store?.name ?? "", lines: [store?.address, store?.phone && `Tel: ${store.phone}`, store?.email && `Email: ${store.email}`].filter(Boolean) as string[] },
    title: "PROFORMA INVOICE", number: p.number, when: formatDate(p.issued_on),
    // Who it is for reads straight down the left-hand side: the address no longer has to be smuggled into the
    // label to escape being right-aligned, so it is an ordinary row like the rest.
    metaAlign: "left",
    meta: [
      ["Customer", p.customer_name],
      ...(p.customer_phone ? [["Phone", p.customer_phone] as [string, string]] : []),
      ...(p.customer_address ? [["Address", p.customer_address] as [string, string]] : []),
      ["Valid", p.valid_until ? `until ${formatDate(p.valid_until)}` : "until stock or prices change"],
    ],
    items: (p.lines ?? []).map((l) => {
      const [what, unit] = split(l.description);
      return { name: what, detail: `${l.quantity.toLocaleString("en-NG")}${unit ? ` ${unit}` : ""} x ${naira(l.unit_price)}`, total: naira(l.line_total) };
    }),
    totals,
    note: note || undefined,
    footer: `Thank you for your business and continued trust in ${store?.name ?? "us"}.`,
  }, await fetchLogo(store));

  return new File([blob], `${p.number}.pdf`, { type: "application/pdf" });
}

/** An iPhone or iPad running the app from its Home Screen: there the page cannot be printed, only shared. */
export function isIosHomeScreenApp(): boolean {
  if (typeof window === "undefined") return false;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  return ios && standalone;
}

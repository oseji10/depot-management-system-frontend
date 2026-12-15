import { formatAmount, formatDate } from "./format";
import { receiptPdf } from "./pdf";
import { fetchLogo, type StoreHead } from "./receipt-pdf";
import type { Proforma, TransferAccount } from "./types";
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
 * The proforma as a PDF file: what to share, save or print where the browser cannot print the page itself (an iPad
 * using the app from its Home Screen). Same content as the printed one: items, totals, how to pay, notes and terms.
 */
export async function proformaFile(p: Proforma, store: StoreHead, accounts: TransferAccount[] = []): Promise<File> {
  const totals: { label: string; value: string; bold?: boolean }[] = [{ label: "Subtotal", value: naira(p.subtotal) }];
  if (p.discount > 0) totals.push({ label: "Discount", value: `-${naira(p.discount)}` });
  if (p.delivery_fee > 0) totals.push({ label: "Delivery", value: naira(p.delivery_fee) });
  totals.push({ label: "Total amount", value: naira(p.total), bold: true });

  const pay = accounts.filter((a) => a.account_number).slice(0, 3)
    .map((a) => `${a.bank_name ?? a.name}: ${a.account_number}${a.account_name ? ` (${a.account_name})` : ""}`);
  const note = [
    pay.length ? `Please pay into: ${pay.join("; ")}. Use ${p.number} as your payment reference.` : "",
    p.notes ?? "",
    p.terms ? `Terms: ${p.terms}` : "",
  ].filter(Boolean).join(" ");

  const blob = receiptPdf({
    business: { name: store?.name ?? "", lines: [store?.address, store?.phone && `Tel: ${store.phone}`, store?.email && `Email: ${store.email}`].filter(Boolean) as string[] },
    title: "PROFORMA INVOICE", number: p.number, when: formatDate(p.issued_on),
    meta: [
      ["Customer", p.customer_name],
      ...(p.customer_phone ? [["Phone", p.customer_phone] as [string, string]] : []),
      ...(p.customer_address ? [[`Address: ${p.customer_address}`, ""] as [string, string]] : []),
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

import { formatAmount, formatDate } from "./format";
import { invoicePdf, receiptPdf } from "./pdf";
import { fetchLogo, type StoreHead } from "./receipt-pdf";
import type { Proforma } from "./types";
import { isPieceName } from "./units";

const naira = (k: number) => `N${formatAmount(k)}`;

export type PayToAccount = { bank_name?: string | null; account_name?: string | null; account_number?: string | null };

/**
 * Where to pay, for the A4 copy only.
 *
 * The tablet's till-roll copy leaves bank details off on purpose, and that stays as it is. The A4 copy is the one
 * that gets filed or emailed, so it carries them, the same as the printed A4 page does.
 */
function payInto(accounts: PayToAccount[]): string {
  if (accounts.length === 0) return "";
  const each = accounts
    .map((a) => [a.bank_name, a.account_name, a.account_number].filter(Boolean).join(" - "))
    .filter(Boolean);

  return each.length === 0 ? "" : `Please pay into one of these accounts: ${each.join("; ")}.`;
}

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
export async function proformaFile(p: Proforma, store: StoreHead, opts: { a4?: boolean; accounts?: PayToAccount[] } = {}): Promise<File> {
  const totals: { label: string; value: string; bold?: boolean }[] = [{ label: "Subtotal", value: naira(p.subtotal) }];
  if (p.discount > 0) totals.push({ label: "Discount", value: `-${naira(p.discount)}` });
  if (p.delivery_fee > 0) totals.push({ label: "Delivery", value: naira(p.delivery_fee) });
  totals.push({ label: "Total amount", value: naira(p.total), bold: true });

  // The PDF writer has no line breaks inside a paragraph, so these run on as one line.
  const note = [p.notes ?? "", p.terms ? `Terms: ${p.terms}` : ""].filter(Boolean).join(" ");

  // The A4 copy is the one customers are sent and file, so it is laid out as the document on screen is rather than
  // as a till slip adrift on a big sheet. The roll copy below is unchanged.
  if (opts.a4) {
    const accounts = (opts.accounts ?? []).filter((a) => a.account_number);
    const lines = p.lines ?? [];

    const blob = invoicePdf({
      business: { name: store?.name ?? "", lines: [store?.address, store?.email, store?.phone].filter(Boolean) as string[] },
      title: "PROFORMA INVOICE",
      facts: [
        ["Proforma number", p.number],
        ["Currency", "NGN"],
        ["Items", `${lines.length} ${lines.length === 1 ? "line" : "lines"}, ${lines.reduce((n, l) => n + l.quantity, 0).toLocaleString("en-NG")} in all`],
      ],
      billTo: {
        heading: "BILL TO",
        name: p.customer_name,
        lines: [p.customer_phone, p.customer_address].filter(Boolean) as string[],
      },
      summary: {
        heading: "QUOTE DETAILS",
        rows: [
          ["Total to pay", naira(p.total)],
          ["Valid", p.valid_until ? `until ${formatDate(p.valid_until)}` : "until stock or prices change"],
        ],
        note: "This is a quotation, not a receipt.",
      },
      columns: [
        { head: "DESCRIPTION", width: 42 },
        { head: "QTY", width: 10, right: true },
        { head: "UNIT", width: 16 },
        { head: "RATE (N)", width: 16, right: true },
        { head: "AMOUNT (N)", width: 16, right: true },
      ],
      rows: lines.map((l) => {
        const [what, unit] = split(l.description);
        return [what, l.quantity.toLocaleString("en-NG"), unit || "-", naira(l.unit_price), naira(l.line_total)];
      }),
      totals,
      pay: accounts.length
        ? {
            heading: "PAYMENT INSTRUCTIONS",
            caption: "Please pay into one of these accounts.",
            cards: accounts.slice(0, 3).map((a) => ({
              title: (a.bank_name ?? "Bank").toUpperCase(),
              rows: [
                ["Account name", a.account_name ?? ""],
                ["Account no.", a.account_number ?? ""],
              ] as [string, string][],
            })),
            note: `Please use ${p.number} as your payment reference so we can match your payment quickly.`,
          }
        : undefined,
      footer: `Thank you for your business and continued trust in ${store?.name ?? "us"}.`,
      reference: p.number,
    }, await fetchLogo(store));

    return new File([blob], `${p.number}-A4.pdf`, { type: "application/pdf" });
  }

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
    note: [note, opts.a4 ? payInto(opts.accounts ?? []) : ""].filter(Boolean).join("  ") || undefined,
    footer: `Thank you for your business and continued trust in ${store?.name ?? "us"}.`,
    page: opts.a4 ? "a4" : "roll",
  }, await fetchLogo(store));

  return new File([blob], `${p.number}${opts.a4 ? "-A4" : ""}.pdf`, { type: "application/pdf" });
}

/** An iPhone or iPad running the app from its Home Screen: there the page cannot be printed, only shared. */
export function isIosHomeScreenApp(): boolean {
  if (typeof window === "undefined") return false;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  return ios && standalone;
}

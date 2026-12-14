import { formatAmount, formatDateTime } from "./format";
import { countIn } from "./units";
import { saleReturns } from "./sale-returns";
import { API_URL, authHeaders } from "./auth";
import { logoJpeg, receiptPdf, type Logo } from "./pdf";
import { CHANNEL_LABEL, METHOD_PAY_LABEL } from "./status";
import type { Sale } from "./types";
import { businessName, personName } from "./customer-name";

const naira = (k: number) => `N${formatAmount(k)}`;

export type StoreHead = { name?: string | null; address?: string | null; phone?: string | null; email?: string | null; logo_url?: string | null } | null | undefined;

const logoCache = new Map<string, Promise<Logo | null>>();

/** The business logo as JPEG bytes for the PDF, or null if there is none or it cannot be fetched (offline, for instance). Fetched once per page load. */
export function fetchLogo(store: StoreHead): Promise<Logo | null> {
  const url = store?.logo_url;
  if (!url) return Promise.resolve(null);
  if (!logoCache.has(url)) {
    logoCache.set(url, (async () => {
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 8000);
        const res = await fetch(`${API_URL}${url}`, { headers: authHeaders(), signal: ctl.signal }).finally(() => clearTimeout(timer));
        if (!res.ok) return null;
        return await logoJpeg(URL.createObjectURL(await res.blob()));
      } catch { return null; }
    })());
  }
  return logoCache.get(url)!;
}

/** Builds the sale's receipt (or invoice, when money is still owed) as a PDF file ready to attach or share. */
export async function saleReceiptFile(sale: Sale, store: StoreHead, payTo: string[] = []): Promise<File> {
  const payments = (sale.payments ?? []).filter((p) => !p.voided_at);
  const total = sale.total + (sale.deposit_total ?? 0);
  const invoice = sale.status !== "void" && sale.balance_due > 0;
  const totals: { label: string; value: string; bold?: boolean }[] = [];
  if (sale.discount_total > 0) totals.push({ label: "Discount", value: `-${naira(sale.discount_total)}` });
  if ((sale.deposit_total ?? 0) > 0) { totals.push({ label: "Goods", value: naira(sale.total) }, { label: "Container deposit", value: naira(sale.deposit_total ?? 0) }); }
  const back = saleReturns(sale);
  totals.push({ label: "Total", value: naira(total), bold: true });
  if (back.any) totals.push({ label: `Returned (${back.numbers})`, value: `-${naira(back.total)}` }, { label: "New total", value: naira(back.kept), bold: true });
  for (const p of payments) totals.push({ label: METHOD_PAY_LABEL[p.method] ?? p.method, value: naira(p.amount) });
  for (const r of back.refunds) totals.push({ label: r.label, value: `-${naira(r.amount)}` });
  if (back.exchange > 0) totals.push({ label: "Kept as exchange credit", value: naira(back.exchange) });
  if (sale.balance_due > 0 && sale.status === "completed") totals.push({ label: "Balance owed", value: naira(sale.balance_due), bold: true });

  const blob = receiptPdf({
    business: { name: store?.name ?? "", lines: [store?.address, store?.phone && `Tel: ${store.phone}`, store?.email && `Email: ${store.email}`].filter(Boolean) as string[] },
    title: sale.status === "void" ? "VOID RECEIPT" : invoice ? "INVOICE" : "RECEIPT",
    number: sale.number, when: formatDateTime(sale.sold_at),
    meta: [["Customer", sale.customer ? personName(sale.customer) : "Walk-in"],
      ...(sale.customer && businessName(sale.customer) ? [["Business", businessName(sale.customer)!] as [string, string]] : []),
      ...(sale.customer?.phone ? [["Phone", sale.customer.phone] as [string, string]] : []),
      // A long address wraps on the left (values on the right do not wrap).
      ...(sale.customer?.address ? [[`Address: ${sale.customer.address}`, ""] as [string, string]] : []),
      ["Served by", sale.creator?.name ?? "-"], ["Type", CHANNEL_LABEL[sale.channel] ?? sale.channel]],
    items: (sale.lines ?? []).map((l) => ({
      name: l.product?.name ?? "Item", total: formatAmount(l.line_total),
      detail: `${countIn(l.quantity, l.unit?.name)} x ${formatAmount(l.unit_price)}${l.unit_price < l.list_price ? ` (was ${formatAmount(l.list_price)})` : ""}${l.mix_label ? ` - ${l.mix_label}` : ""}${(back.byLine.get(l.id) ?? 0) > 0 ? ` - ${back.byLine.get(l.id)} returned` : ""}`.replace(/\s+/g, " "),
    })),
    totals,
    note: invoice && payTo.length ? `Please pay into: ${payTo.join("; ")}` : undefined,
    footer: invoice ? "Please send your payment confirmation once done. Thank you." : "Thank you for your patronage.",
  }, await fetchLogo(store));

  return new File([blob], `${invoice ? "invoice" : "receipt"}-${sale.number}.pdf`, { type: "application/pdf" });
}

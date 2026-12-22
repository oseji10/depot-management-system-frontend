import { formatAmount, formatDateTime, formatKobo } from "../lib/format";
import { rollCss, useRoll } from "../lib/paper";
import { keptLines, saleReturns } from "../lib/sale-returns";
import { countIn } from "../lib/units";
import { CHANNEL_LABEL, METHOD_PAY_LABEL } from "../lib/status";
import type { Sale } from "../lib/types";
import { BusinessHeader } from "./business-header";
import { businessName, personName } from "../lib/customer-name";

// useSession is only used for the business logo and contact line, so a receipt always matches the signed-in business.

/**
 * A till receipt. Narrow so it prints on a till roll or A4 alike; the roll width is whatever this machine is set to,
 * so the same receipt comes out whole on an 80mm printer and on a 58mm one. `change` is only known right after the sale.
 */
export function Receipt({ sale, storeName, change = 0, onLogoSettled }: { sale: Sale; storeName: string; change?: number; onLogoSettled?: () => void }) {
  const roll = useRoll();
  const payments = (sale.payments ?? []).filter((p) => !p.voided_at);
  // Returned goods are not on the receipt: it shows what the customer kept, and the total of that.
  const back = saleReturns(sale);
  const lines = keptLines(sale);
  // What the customer paid above the goods they kept, where none of it has been refunded or credited back yet.
  const paid = payments.reduce((n, p) => n + p.amount, 0);
  const owedBack = Math.max(0, Math.min(back.unsettled, paid - change - back.kept));

  return (
    <article className="receipt-80 mx-auto w-full max-w-sm rounded-2xl border border-line bg-white p-6 text-[13px] shadow-sm print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
      {/* The till roll this machine prints on (80mm prints across 72mm, 58mm across 48mm). Only applies while printing. */}
      <style>{rollCss(roll, "receipt-80")}</style>
      <header className="text-center">
        <BusinessHeader onLogoSettled={onLogoSettled} branch={sale.branch?.name} />
        <p className="mt-3 font-mono text-sm font-semibold">{sale.number}</p>
        <p className="text-xs text-ink-soft">{formatDateTime(sale.sold_at)}</p>
        {sale.status === "void" && <p className="mt-2 inline-block rounded-md border-2 border-[#c23a3a] px-2 py-0.5 text-sm font-bold tracking-widest text-[#c23a3a]">VOID</p>}
      </header>

      {/*
        Who it was for reads straight down the left-hand side. Pushing the values to the right edge put a long
        customer name on its own line and left every value sitting beside the wrong label, which is unreadable on a
        narrow roll. A fixed label column keeps each value next to the thing it answers.
      */}
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 border-t border-dashed border-line pt-3 text-xs text-ink-soft">
        <dt>Customer</dt><dd className="font-medium text-ink">{sale.customer ? personName(sale.customer) : "—"}</dd>
        {sale.customer && businessName(sale.customer) && <><dt>Business</dt><dd className="font-medium text-ink">{businessName(sale.customer)}</dd></>}
        {sale.customer?.phone && <><dt>Phone</dt><dd className="font-medium text-ink">{sale.customer.phone}</dd></>}
        {sale.customer?.address && <><dt className="shrink-0">Address</dt><dd className="font-medium text-ink">{sale.customer.address}</dd></>}
        <dt>Served by</dt><dd className="font-medium text-ink">{sale.creator?.name ?? "–"}</dd>
        <dt>Type</dt><dd className="font-medium text-ink">{CHANNEL_LABEL[sale.channel]}</dd>
      </dl>

      <table className="mt-4 w-full border-t border-dashed border-line">
        <thead className="sr-only"><tr><th>Item</th><th>Amount</th></tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id} className="align-top">
              <td className="py-2 pr-2">
                <span className="block font-medium">{l.product?.name}</span>
                {l.mix_label && <span className="block text-[11px] font-semibold text-[#f40009]">Mixed crate · {l.mix_label}</span>}
                <span className="text-xs text-ink-soft">
                  {countIn(l.quantity, l.unit?.name)} × {formatAmount(l.unit_price)}
                  {l.unit_price < l.list_price && <> (was {formatAmount(l.list_price)})</>}
                </span>
              </td>
              <td className="py-2 text-right font-medium">{formatAmount(l.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="space-y-1 border-t border-dashed border-line pt-3">
        {sale.discount_total > 0 && (
          <div className="flex justify-between text-ink-soft"><dt>Discount</dt><dd>−{formatAmount(sale.discount_total)}</dd></div>
        )}
        {(sale.deposit_total ?? 0) > 0 && <div className="flex justify-between"><dt>Goods</dt><dd>{formatKobo(sale.total - back.total)}</dd></div>}
        {(sale.deposit_total ?? 0) > 0 && <div className="flex justify-between"><dt>Container deposit</dt><dd>{formatKobo(sale.deposit_total ?? 0)}</dd></div>}
        <div className="flex justify-between text-base font-bold"><dt>Total</dt><dd>{formatKobo(back.kept)}</dd></div>
        {payments.map((p) => (
          <div key={p.id} className="flex justify-between text-ink-soft"><dt>{METHOD_PAY_LABEL[p.method]}</dt><dd>{formatAmount(p.amount)}</dd></div>
        ))}
        {back.refunds.map((r, i) => <div key={i} className="flex justify-between font-medium"><dt>{r.label}</dt><dd>−{formatAmount(r.amount)}</dd></div>)}
        {back.exchange > 0 && <div className="flex justify-between"><dt>Kept as exchange credit</dt><dd>{formatAmount(back.exchange)}</dd></div>}
        {change > 0 && <div className="flex justify-between font-medium"><dt>Change given</dt><dd>{formatAmount(change)}</dd></div>}
        {/* Goods came back and nothing has been paid out or credited for them yet, so the customer is still owed. */}
        {owedBack > 0 && <div className="flex justify-between font-bold text-[#c23a3a]"><dt>Owed back to customer</dt><dd>{formatKobo(owedBack)}</dd></div>}
        {sale.balance_due > 0 && sale.status === "completed" && (
          <div className="flex justify-between font-bold text-[#c23a3a]"><dt>Balance owed</dt><dd>{formatKobo(sale.balance_due)}</dd></div>
        )}
      </dl>

      <p className="mt-5 text-center text-xs text-ink-soft">Thank you for your patronage.</p>
    </article>
  );
}

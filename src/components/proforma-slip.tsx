import { formatAmount, formatDate, formatKobo } from "../lib/format";
import { rollCss, useRoll } from "../lib/paper";
import type { Proforma } from "../lib/types";
import { countIn } from "../lib/units";
import { BusinessHeader } from "./business-header";
import { split } from "./proforma-document";

/**
 * The proforma as a till slip, laid out like a receipt, on whichever roll this machine prints on. It has no bank
 * details: those stay on the A4 proforma. Only shown while printing it.
 */
export function ProformaSlip({ p, onLogoSettled }: { p: Proforma; onLogoSettled?: () => void }) {
  const roll = useRoll();

  return (
    <article className="slip-80 mx-auto w-full max-w-sm bg-white p-6 text-[13px]">
      <style>{rollCss(roll, "slip-80")}</style>
      <header className="text-center">
        <BusinessHeader onLogoSettled={onLogoSettled} />
        <p className="mt-3 text-sm font-bold tracking-wide">PROFORMA INVOICE</p>
        <p className="font-mono text-sm font-semibold">{p.number}</p>
        <p className="text-xs">{formatDate(p.issued_on)}{p.valid_until ? ` · valid until ${formatDate(p.valid_until)}` : ""}</p>
      </header>

      {/* Label column on the left, values beside them: a long name wraps under itself instead of pulling the
          rows out of line. Same as the receipt. */}
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 border-t border-dashed border-line pt-3 text-xs">
        <dt>For</dt><dd className="font-medium">{p.customer_name}</dd>
        {p.customer_phone && <><dt>Phone</dt><dd className="font-medium">{p.customer_phone}</dd></>}
        {p.customer_address && <><dt className="shrink-0">Address</dt><dd className="font-medium">{p.customer_address}</dd></>}
      </dl>

      <table className="mt-4 w-full border-t border-dashed border-line">
        <thead className="sr-only"><tr><th>Item</th><th>Amount</th></tr></thead>
        <tbody>
          {(p.lines ?? []).map((l) => {
            const [what, unit] = split(l.description);
            return (
              <tr key={l.id} className="align-top">
                <td className="py-1.5 pr-2">
                  <span className="block font-medium">{what}</span>
                  <span className="text-xs">{countIn(l.quantity, unit === "–" ? null : unit)} × {formatAmount(l.unit_price)}</span>
                </td>
                <td className="py-1.5 text-right font-medium">{formatAmount(l.line_total)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <dl className="space-y-1 border-t border-dashed border-line pt-3">
        {(p.discount > 0 || p.delivery_fee > 0) && <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatAmount(p.subtotal)}</dd></div>}
        {p.discount > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>−{formatAmount(p.discount)}</dd></div>}
        {p.delivery_fee > 0 && <div className="flex justify-between"><dt>Delivery</dt><dd>{formatAmount(p.delivery_fee)}</dd></div>}
        <div className="flex justify-between text-base font-bold"><dt>Total to pay</dt><dd>{formatKobo(p.total)}</dd></div>
      </dl>

      {p.terms && <p className="mt-3 border-t border-dashed border-line pt-2 text-xs whitespace-pre-line">{p.terms}</p>}
      <p className="mt-4 text-center text-xs">This is a quotation, not a receipt.<br />Quote {p.number} when you pay.</p>
    </article>
  );
}

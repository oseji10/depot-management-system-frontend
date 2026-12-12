import { formatAmount, formatDate, formatKobo } from "../lib/format";
import type { Proforma } from "../lib/types";
import { countIn } from "../lib/units";
import { BusinessHeader } from "./business-header";
import { split } from "./proforma-document";

/**
 * The proforma as a till slip for an 80mm roll (e.g. XPrinter XP-80T), laid out like a receipt. It has no bank
 * details: those stay on the A4 proforma. Only shown while printing it.
 */
export function ProformaSlip({ p, onLogoSettled }: { p: Proforma; onLogoSettled?: () => void }) {
  return (
    <article className="slip-80 mx-auto w-full max-w-sm bg-white p-6 text-[13px]">
      <style>{`
        @media print {
          @page { size: 80mm auto; margin: 0; }
          html, body { width: 80mm !important; margin: 0 !important; background: #fff !important; }
          .slip-80 { width: 72mm !important; max-width: 72mm !important; margin: 0 4mm !important; padding: 2mm 0 10mm !important; font-size: 12px !important; line-height: 1.25 !important; color: #000 !important; }
          .slip-80 * { color: #000 !important; border-color: #000 !important; }
          .slip-80 img { filter: grayscale(1) contrast(1.6); image-rendering: crisp-edges; }
          .slip-80 .text-xs { font-size: 11px !important; }
        }
      `}</style>
      <header className="text-center">
        <BusinessHeader onLogoSettled={onLogoSettled} />
        <p className="mt-3 text-sm font-bold tracking-wide">PROFORMA INVOICE</p>
        <p className="font-mono text-sm font-semibold">{p.number}</p>
        <p className="text-xs">{formatDate(p.issued_on)}{p.valid_until ? ` · valid until ${formatDate(p.valid_until)}` : ""}</p>
      </header>

      <dl className="mt-4 space-y-0.5 border-t border-dashed border-line pt-3 text-xs">
        <div className="flex justify-between gap-3"><dt>For</dt><dd className="text-right font-medium">{p.customer_name}</dd></div>
        {p.customer_phone && <div className="flex justify-between gap-3"><dt>Phone</dt><dd className="font-medium">{p.customer_phone}</dd></div>}
        {p.customer_address && <div className="flex justify-between gap-3"><dt className="shrink-0">Address</dt><dd className="text-right font-medium">{p.customer_address}</dd></div>}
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

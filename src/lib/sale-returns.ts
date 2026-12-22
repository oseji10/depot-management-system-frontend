import type { Sale, SaleLine } from "./types";

const HOW: Record<string, string> = { cash: "cash", transfer: "transfer", exchange: "exchange" };

/**
 * What returns did to a sale, for its receipt.
 *
 * Every recorded return counts, whatever was decided about the money. Goods coming back and credit being issued are
 * two different questions: only credit notes used to count here, so a crate handed back and closed with no credit
 * stayed on the receipt as though the customer had walked out with it, and the total never moved.
 */
export function saleReturns(sale: Sale) {
  const returns = sale.returns ?? [];
  const byLine = new Map<number, number>();
  const valueByLine = new Map<number, number>();
  for (const r of returns) for (const l of r.lines ?? []) {
    byLine.set(l.sale_line_id, (byLine.get(l.sale_line_id) ?? 0) + l.quantity);
    valueByLine.set(l.sale_line_id, (valueByLine.get(l.sale_line_id) ?? 0) + (l.line_total ?? 0));
  }
  const total = returns.reduce((n, r) => n + r.total, 0);
  return {
    any: total > 0,
    byLine,
    valueByLine,
    total,
    numbers: returns.map((r) => r.credit_number ?? r.number).join(", "),
    kept: sale.total + (sale.deposit_total ?? 0) - total,
    refunds: returns.filter((r) => r.refunded > 0).map((r) => ({ label: `Refunded${r.refund_method ? ` (${HOW[r.refund_method] ?? r.refund_method})` : ""}`, amount: r.refunded })),
    exchange: returns.reduce((n, r) => n + (r.exchange_credit ?? 0), 0),
    offDebt: returns.reduce((n, r) => n + r.applied_to_balance, 0),
    /** Returns that have come back but been settled no way at all — the customer is still owed for these. */
    unsettled: returns
      .filter((r) => r.refunded === 0 && (r.exchange_credit ?? 0) === 0 && r.applied_to_balance === 0)
      .reduce((n, r) => n + r.total, 0),
  };
}

/**
 * The sale's lines as the customer kept them: what was returned comes off each line, and a line returned in full is
 * left out. The receipt shows only these.
 */
export function keptLines(sale: Sale): SaleLine[] {
  const back = saleReturns(sale);
  return (sale.lines ?? []).flatMap((l) => {
    const gone = back.byLine.get(l.id) ?? 0;
    if (!gone) return [l];
    const quantity = l.quantity - gone;
    if (quantity <= 0) return [];
    const value = back.valueByLine.get(l.id) || gone * l.unit_price;
    return [{ ...l, quantity, line_total: Math.max(0, l.line_total - value) }];
  });
}

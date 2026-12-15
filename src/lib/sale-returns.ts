import type { Sale, SaleLine } from "./types";

const HOW: Record<string, string> = { cash: "cash", transfer: "transfer", exchange: "exchange" };

/**
 * What returns did to a sale, for its receipt. Only returns whose credit note was issued count (and those made before
 * credit notes were separate): a return still waiting for its credit, or closed with none, has not changed what the
 * customer bought or paid.
 */
export function saleReturns(sale: Sale) {
  const returns = (sale.returns ?? []).filter((r) => (r.credit_status ?? "issued") === "issued");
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

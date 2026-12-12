import type { Sale } from "./types";

const HOW: Record<string, string> = { cash: "cash", transfer: "transfer", exchange: "exchange" };

/**
 * What credit notes did to a sale, for its receipt: how many of each item came back, the value taken off, the total
 * the customer kept, and what was handed back to them.
 */
export function saleReturns(sale: Sale) {
  const returns = sale.returns ?? [];
  const byLine = new Map<number, number>();
  for (const r of returns) for (const l of r.lines ?? []) byLine.set(l.sale_line_id, (byLine.get(l.sale_line_id) ?? 0) + l.quantity);
  const total = returns.reduce((n, r) => n + r.total, 0) || (sale.returned_total ?? 0);
  return {
    any: total > 0,
    byLine,
    total,
    numbers: returns.map((r) => r.number).join(", "),
    kept: sale.total + (sale.deposit_total ?? 0) - total,
    refunds: returns.filter((r) => r.refunded > 0).map((r) => ({ label: `Refunded${r.refund_method ? ` (${HOW[r.refund_method] ?? r.refund_method})` : ""}`, amount: r.refunded })),
    exchange: returns.reduce((n, r) => n + (r.exchange_credit ?? 0), 0),
    offDebt: returns.reduce((n, r) => n + r.applied_to_balance, 0),
  };
}

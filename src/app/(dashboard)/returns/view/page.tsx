"use client";

import { unitLabel } from "../../../../lib/units";
import { useQuery } from "@tanstack/react-query";
import { PrintSheet } from "../../../../components/print-sheet";
import { withSuspense } from "../../../../components/suspense-page";
import { useIdParam } from "../../../../hooks/id-param";
import { api } from "../../../../lib/api";
import { formatAmount, formatDateTime, formatKobo } from "../../../../lib/format";
import type { SaleReturnDoc } from "../../../../lib/types";
import { useState } from "react";
import { Button } from "../../../../components/ui";
import { SettleCreditNote } from "../../../../components/settle-credit-note";
import { useSession } from "../../../../hooks/session";

function CreditNotePage() {
  const id = useIdParam();
  const q = useQuery({ queryKey: ["return", id], queryFn: () => api<SaleReturnDoc>(`/returns/${id}`) });
  const r = q.data;
  const s = useSession();
  const [settling, setSettling] = useState(false);

  return (
    <PrintSheet back={{ href: r?.sale ? `/sales/view?id=${r.sale.id}` : "/returns", label: "Back" }} title="Credit note" subtitle={r && <><span className="font-mono font-semibold">{r.number}</span><br />{formatDateTime(r.returned_at)}</>}>
      {!r ? <p className="text-ink-soft">{q.error ? (q.error as Error).message : "Loading…"}</p> : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-4 text-xs">
            <div><p className="text-ink-soft">Customer</p><p className="text-sm font-semibold">{r.customer?.name ?? "Walk-in customer"}</p></div>
            <div className="text-right"><p className="text-ink-soft">Against sale</p><p className="text-sm font-semibold">{r.sale?.number}</p></div>
          </div>
          <table className="w-full">
            <thead><tr className="border-b border-line text-left text-xs text-ink-soft"><th className="py-2">Item</th><th className="text-right">Qty</th><th className="text-right">Price</th><th className="text-right">Amount</th></tr></thead>
            <tbody className="divide-y divide-line">
              {r.lines?.map((l) => <tr key={l.id}><td className="py-2">{l.product?.name}<span className="block text-xs text-ink-soft">{unitLabel(l.unit?.name)}</span></td><td className="text-right">{l.quantity}</td><td className="text-right">{formatAmount(l.unit_price)}</td><td className="text-right">{formatAmount(l.line_total)}</td></tr>)}
            </tbody>
          </table>
          <dl className="mt-4 ml-auto w-64 space-y-1">
            <div className="flex justify-between text-base font-bold"><dt>Credit value</dt><dd>{formatKobo(r.total)}</dd></div>
            {r.applied_to_balance > 0 && <div className="flex justify-between"><dt>Taken off what they owe</dt><dd>{formatKobo(r.applied_to_balance)}</dd></div>}
            {r.refunded > 0 && <div className="flex justify-between"><dt>Paid back ({r.refund_method})</dt><dd>{formatKobo(r.refunded)}</dd></div>}
            {(r.exchange_credit ?? 0) > 0 && <div className="flex justify-between"><dt>Exchange credit</dt><dd>{formatKobo(r.exchange_credit!)}</dd></div>}
            {r.settlements?.map((x) => (
              <div key={x.id} className="flex justify-between gap-3"><dt>{x.method === "sale" ? `Used on ${x.sale?.number ?? "a sale"}` : `Paid back (${x.method})`}<span className="block text-xs text-ink-soft">{formatDateTime(x.settled_at)}</span></dt><dd>{formatKobo(x.amount)}</dd></div>
            ))}
            {r.open_amount > 0 && <div className="flex justify-between border-t border-line pt-1 font-bold text-[#c40008]"><dt>Still owed to customer</dt><dd>{formatKobo(r.open_amount)}</dd></div>}
          </dl>
          {r.open_amount > 0 && s.can("sales.refund") && <div className="mt-3 flex justify-end print:hidden"><Button onClick={() => setSettling(true)}>Settle {formatKobo(r.open_amount)}</Button></div>}
          {settling && <SettleCreditNote id={r.id} onClose={() => setSettling(false)} />}
          {r.warehouse && <p className="mt-6 text-xs text-ink-soft">Goods received back into <b className="text-ink">{r.warehouse.name}</b>{r.warehouse.type === "van" ? " (the van, while its trip was out)" : ""}{r.restock_status === "damaged" ? ", as damaged stock" : ", ready to sell again"}.</p>}
          <p className={`${r.warehouse ? "mt-1" : "mt-6"} text-xs text-ink-soft`}>Reason: {r.reason}. Prepared by {r.creator?.name}.</p>
          <div className="mt-12 grid grid-cols-2 gap-10 text-xs text-ink-soft"><p className="border-t border-line pt-1">Issued by</p><p className="border-t border-line pt-1">Customer signature</p></div>
        </>
      )}
    </PrintSheet>
  );
}

export default withSuspense(CreditNotePage);

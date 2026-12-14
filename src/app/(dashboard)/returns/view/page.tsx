"use client";

import { unitLabel } from "../../../../lib/units";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PrintSheet } from "../../../../components/print-sheet";
import { withSuspense } from "../../../../components/suspense-page";
import { useIdParam } from "../../../../hooks/id-param";
import { api } from "../../../../lib/api";
import { formatAmount, formatDateTime, formatKobo } from "../../../../lib/format";
import type { SaleReturnDoc } from "../../../../lib/types";
import { useState } from "react";
import { Button, ErrorNote, Field, SelectField } from "../../../../components/ui";
import { SettleCreditNote } from "../../../../components/settle-credit-note";
import { useSession } from "../../../../hooks/session";

/**
 * A return: the goods that came back. Its credit note is issued from here afterwards (off what the customer owes, paid
 * back, kept for an exchange, or paid back later), or the return is closed with no credit. Once issued this page is
 * the credit note.
 */
function ReturnPage() {
  const id = useIdParam();
  const q = useQuery({ queryKey: ["return", id], queryFn: () => api<SaleReturnDoc>(`/returns/${id}`) });
  const r = q.data;
  const s = useSession();
  const [settling, setSettling] = useState(false);
  const issued = r?.credit_status === "issued" || r?.credit_status === undefined;

  return (
    <PrintSheet back={{ href: r?.sale ? `/sales/view?id=${r.sale.id}` : "/returns", label: "Back" }} title={r && issued ? "Credit note" : "Return note"}
      subtitle={r && <>
        <span className="font-mono font-semibold">{issued && r.credit_number ? r.credit_number : r.number}</span>
        {issued && r.credit_number && r.credit_number !== r.number && <span className="block text-xs">for return {r.number}</span>}
        <br />{formatDateTime(issued && r.credited_at ? r.credited_at : r.returned_at)}
      </>}>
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

          {issued ? (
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
          ) : (
            <dl className="mt-4 ml-auto w-64 space-y-1">
              <div className="flex justify-between text-base font-bold"><dt>Value of goods</dt><dd>{formatKobo(r.total)}</dd></div>
              <div className="flex justify-between text-xs text-ink-soft"><dt>Credit</dt><dd>{r.credit_status === "none" ? "None given" : "Not issued yet"}</dd></div>
            </dl>
          )}

          {r.credit_status === "pending" && s.can("sales.refund") && <IssueCredit r={r} />}
          {r.credit_status === "none" && <p className="mt-4 rounded-xl bg-surface p-3 text-sm print:hidden">Closed with no credit{r.creditor ? ` by ${r.creditor.name}` : ""}{r.credited_at ? `, ${formatDateTime(r.credited_at)}` : ""}: {r.credit_note}</p>}

          {issued && r.open_amount > 0 && s.can("sales.refund") && <div className="mt-3 flex justify-end print:hidden"><Button onClick={() => setSettling(true)}>Settle {formatKobo(r.open_amount)}</Button></div>}
          {settling && <SettleCreditNote id={r.id} onClose={() => setSettling(false)} />}
          {r.warehouse && <p className="mt-6 text-xs text-ink-soft">Goods received back into <b className="text-ink">{r.warehouse.name}</b>{r.warehouse.type === "van" ? " (the van, while its trip was out)" : ""}{r.restock_status === "damaged" ? ", as damaged stock" : ", ready to sell again"}, {formatDateTime(r.returned_at)} (return {r.number}).</p>}
          <p className={`${r.warehouse ? "mt-1" : "mt-6"} text-xs text-ink-soft`}>Reason: {r.reason}. Received by {r.creator?.name}{issued && r.creditor ? `; credit issued by ${r.creditor.name}` : ""}.</p>
          <div className="mt-12 grid grid-cols-2 gap-10 text-xs text-ink-soft"><p className="border-t border-line pt-1">{issued ? "Issued by" : "Received by"}</p><p className="border-t border-line pt-1">Customer signature</p></div>
        </>
      )}
    </PrintSheet>
  );
}

/** Issue the credit note for a return, or close it with no credit. */
function IssueCredit({ r }: { r: SaleReturnDoc }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"credit" | "none">("credit");
  const [method, setMethod] = useState("cash");
  const [note, setNote] = useState("");
  const owed = r.sale?.status === "completed" ? Math.max(0, r.sale?.balance_due ?? 0) : 0;
  const applied = Math.min(r.total, owed);
  const refund = r.total - applied;
  const run = useMutation({
    mutationFn: () => api(`/returns/${r.id}/credit`, { method: "POST", body: mode === "none" ? { none: true, note } : { refund_method: refund > 0 ? method : null, note: note || null } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["return", r.id] });
      qc.invalidateQueries({ queryKey: ["list", "/returns"] });
      qc.invalidateQueries({ queryKey: ["returns-summary"] });
      qc.invalidateQueries({ queryKey: ["sale"] });
    },
  });

  return (
    <form onSubmit={(e) => { e.preventDefault(); run.mutate(); }} className="mt-6 space-y-3 rounded-2xl border border-line bg-surface p-4 print:hidden">
      <h2 className="font-semibold">Credit for this return</h2>
      <div className="inline-flex rounded-xl border border-line bg-white p-0.5 text-sm" role="group" aria-label="Credit or not">
        {([["credit", "Issue credit note"], ["none", "No credit"]] as const).map(([v, label]) => (
          <button key={v} type="button" aria-pressed={mode === v} onClick={() => setMode(v)}
            className={`min-h-9 rounded-lg px-3 font-medium transition ${mode === v ? "bg-[#f40009] text-white" : "text-ink-soft hover:text-ink"}`}>{label}</button>
        ))}
      </div>
      {mode === "credit" ? (
        <>
          <p className="text-sm">Credit value <b>{formatKobo(r.total)}</b>. {applied > 0 && <>{formatKobo(applied)} comes off what the customer still owes on {r.sale?.number}. </>}
            {refund > 0 && (method === "exchange" ? <>{formatKobo(refund)} is kept as exchange credit. No money goes back.</> : method === "later" ? <>{formatKobo(refund)} is owed to them, to pay back later.</> : <>{formatKobo(refund)} is paid back to them now.</>)}</p>
          {refund > 0 && <SelectField label="The rest is" value={method} onChange={setMethod} options={[{ value: "cash", label: "Paid back in cash" }, { value: "transfer", label: "Paid back by bank transfer" }, { value: "exchange", label: "Kept for an exchange" }, { value: "later", label: "Paid back later" }]} />}
          <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        </>
      ) : (
        <Field label="Why is no credit given?" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Swapped for the same product" required />
      )}
      {run.error && <ErrorNote>{(run.error as Error).message}</ErrorNote>}
      <div className="flex justify-end">
        <Button type="submit" busy={run.isPending} disabled={mode === "none" && !note.trim()}>{mode === "none" ? "Close with no credit" : "Issue credit note"}</Button>
      </div>
    </form>
  );
}

export default withSuspense(ReturnPage);

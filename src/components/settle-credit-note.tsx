"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../lib/api";
import { formatDate, formatKobo, koboToInput, nairaToKobo } from "../lib/format";
import type { SaleReturnDoc, TransferAccount } from "../lib/types";
import { Button, Field, Modal, SelectField } from "./ui";

type How = "cash" | "transfer" | "sale";

/**
 * Settle what a credit note still owes the customer: hand the money back (cash or transfer), or use the credit on a
 * sale they still owe on. Part of it can be settled now and the rest later.
 */
export function SettleCreditNote({ id, onClose, onDone }: { id: number; onClose: () => void; onDone?: () => void }) {
  const qc = useQueryClient();
  const cn = useQuery({ queryKey: ["return", id], queryFn: () => api<SaleReturnDoc>(`/returns/${id}`) });
  const accounts = useQuery({ queryKey: ["pos", "available"], queryFn: () => api<{ accounts: TransferAccount[] }>("/pos-terminals/available"), staleTime: 300_000 });
  const d = cn.data;
  const [how, setHow] = useState<How>("cash");
  const [amount, setAmount] = useState("");
  const [account, setAccount] = useState("");
  const [saleId, setSaleId] = useState("");
  const [note, setNote] = useState("");

  const sales = d?.payable_sales ?? [];
  const sale = sales.find((x) => String(x.id) === saleId);
  const max = d ? Math.min(d.open_amount, how === "sale" && sale ? sale.balance_due : d.open_amount) : 0;
  const value = amount === "" ? max : nairaToKobo(amount);
  const accountList = accounts.data?.accounts ?? [];

  const go = useMutation({
    mutationFn: () => api(`/returns/${id}/settle`, { method: "POST", body: {
      method: how, amount: value, note: note.trim() || null,
      ...(how === "transfer" && account ? { account_id: Number(account) } : {}),
      ...(how === "sale" ? { sale_id: Number(saleId) } : {}),
    } }),
    onSuccess: () => {
      for (const k of [["return", id], ["list", "/returns"], ["returns-summary"], ["list", "/sales"], ["sale"]]) qc.invalidateQueries({ queryKey: k });
      onDone?.();
      onClose();
    },
  });

  return (
    <Modal title={d ? `Settle ${d.credit_number ?? d.number}` : "Settle credit note"} onClose={onClose}>
      {!d ? <p className="text-sm text-ink-soft">{cn.error ? (cn.error as Error).message : "Loading…"}</p> : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); go.mutate(); }}>
          <p className="rounded-xl bg-paper p-3 text-sm">
            <b>{d.customer?.name ?? "Walk-in customer"}</b>{d.customer?.phone ? ` · ${d.customer.phone}` : ""}<br />
            Credit note for {formatKobo(d.total)} on {d.sale?.number}. Still owed to the customer: <b>{formatKobo(d.open_amount)}</b>.
          </p>

          <div role="radiogroup" aria-label="How" className="grid gap-2 sm:grid-cols-3">
            {([["cash", "Pay back in cash"], ["transfer", "Pay back by transfer"], ["sale", "Use on a sale they owe"]] as [How, string][]).map(([v, label]) => {
              const off = v === "sale" && sales.length === 0;
              return (
                <button key={v} type="button" role="radio" aria-checked={how === v} disabled={off} onClick={() => { setHow(v); setAmount(""); }}
                  className={`min-h-11 rounded-xl border px-3 text-sm font-semibold transition disabled:opacity-40 ${how === v ? "border-[#f40009] bg-[#fff1f1] text-[#c40008]" : "border-line bg-white"}`}>
                  {label}
                </button>
              );
            })}
          </div>
          {sales.length === 0 && <p className="-mt-2 text-xs text-ink-soft">{d.customer ? "This customer owes nothing on any sale, so the credit can only be paid back." : "A walk-in customer can only be paid back."}</p>}

          {how === "transfer" && (
            <SelectField label="Sent from" value={account} onChange={setAccount}
              options={[{ value: "", label: "Main bank account" }, ...accountList.map((a) => ({ value: String(a.id), label: `${a.name}${a.account_number ? ` · ${a.account_number}` : ""}` }))]} />
          )}
          {how === "sale" && (
            <SelectField label="Use it on" value={saleId} onChange={(v) => { setSaleId(v); setAmount(""); }}
              options={[{ value: "", label: "Choose a sale" }, ...sales.map((x) => ({ value: String(x.id), label: `${x.number} · ${formatDate(x.sold_at.slice(0, 10))} · owes ${formatKobo(x.balance_due)}` }))]} />
          )}

          <Field label="Amount (₦)" inputMode="decimal" value={amount === "" ? koboToInput(max) : amount} onChange={(e) => setAmount(e.target.value)}
            hint={value < d.open_amount ? `${formatKobo(d.open_amount - value)} stays open on the credit note.` : "This settles the credit note in full."} />
          <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} placeholder="e.g. collected by his driver" />

          {go.error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-[#c23a3a]">{(go.error as Error).message}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" type="button" onClick={onClose}>Cancel</Button>
            <Button type="submit" busy={go.isPending} disabled={value <= 0 || value > d.open_amount || (how === "sale" && !sale)}>
              {how === "sale" ? `Use ${formatKobo(value)}` : `Pay back ${formatKobo(value)}`}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

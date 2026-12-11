"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ApiError, api } from "../lib/api";
import { formatKobo, koboToInput, nairaToKobo } from "../lib/format";
import type { Customer, PosCatalogue, PosProduct, PosUnit, Sale } from "../lib/types";
import { formatQty, isPieceName, unitLabel } from "../lib/units";
import { CustomerPicker } from "./customer-picker";
import { TerminalSelect, terminalOf } from "./terminal-select";
import { TransferTarget, transferPayload, transferReady, type TransferValue } from "./transfer-target";
import { Button, ErrorNote, Field, ICON, Modal, SelectField, Svg, inputClass } from "./ui";

/*
 * Fixing what a sale left out, for accountants and cashiers (permission sales.amend):
 *  - AddItemsModal: add products that were left off an existing sale.
 *  - VanSaleModal:  enter a whole sale a van salesman forgot to record, from his van, on his trip.
 * Either way the payment is chosen each time: cash, transfer or card now, or left owing on the customer's account.
 */

type Line = { key: string; product: PosProduct; unit: PosUnit; qty: number };
type Pay = "cash" | "transfer" | "pos" | "owing";

/** Stock written the way it is sold ("3 Full crates + 4"), never in hidden pieces. */
function left(p: PosProduct, used: number) {
  const n = Math.max(0, p.stock - used);
  const ways = p.units.filter((u) => !u.is_group);
  if (ways.length <= 1) return (Math.floor((n / Math.max(1, ways[0]?.factor ?? 1)) * 100) / 100).toLocaleString("en-NG");
  const single = ways.find((u) => u.factor === 1);
  return formatQty(n, single ? single.name : null, null, ways.filter((u) => u.factor > 1).map((u) => ({ name: u.name, factor: u.factor }))).toLowerCase();
}

function ItemsPicker({ catalogue, lines, setLines }: { catalogue?: PosCatalogue; lines: Line[]; setLines: (f: (l: Line[]) => Line[]) => void }) {
  const [term, setTerm] = useState("");
  const used = (id: number) => lines.filter((l) => l.product.id === id && !l.unit.is_group).reduce((n, l) => n + l.qty * l.unit.factor, 0);
  const list = useMemo(() => {
    const t = term.trim().toLowerCase();
    return (catalogue?.products ?? []).filter((p) => (p.stock > 0 || p.units.some((u) => u.is_group)) && (!t || `${p.name} ${p.sku}`.toLowerCase().includes(t))).slice(0, 30);
  }, [catalogue, term]);

  const add = (p: PosProduct, u: PosUnit) => setLines((c) => {
    if (!u.is_group && p.stock - used(p.id) < u.factor) return c;
    const key = `${p.id}-${u.product_unit_id}`;
    return c.some((l) => l.key === key) ? c.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l)) : [...c, { key, product: p, unit: u, qty: 1 }];
  });
  const change = (key: string, by: number) => setLines((c) => c.flatMap((l) => {
    if (l.key !== key) return [l];
    if (by > 0 && !l.unit.is_group && l.product.stock - used(l.product.id) < l.unit.factor) return [l];
    return l.qty + by <= 0 ? [] : [{ ...l, qty: l.qty + by }];
  }));

  return (
    <div className="space-y-3">
      <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search products" aria-label="Search products" className={inputClass} />
      <div className="max-h-56 overflow-y-auto rounded-xl border border-line">
        {!catalogue && <p className="p-3 text-sm text-ink-soft">Loading products…</p>}
        {catalogue && list.length === 0 && <p className="p-3 text-sm text-ink-soft">No product with stock here matches.</p>}
        {list.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 last:border-0">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{p.name}</p>
              <p className="text-xs text-ink-soft">{left(p, used(p.id))} left</p>
            </div>
            {p.units.map((u) => (
              <button key={u.product_unit_id} type="button" onClick={() => add(p, u)}
                className="rounded-lg border border-[#ffd6d8] bg-[#fff5f5] px-2.5 py-1.5 text-left text-xs font-semibold text-[#c40008] transition hover:border-[#f40009]">
                {p.units.length > 1 && !isPieceName(u.name) ? `${u.name} · ` : "Add · "}{formatKobo(u.price)}
              </button>
            ))}
          </div>
        ))}
      </div>
      {lines.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {lines.map((l) => (
            <li key={l.key} className="flex items-center gap-2 px-3 py-2">
              <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{l.product.name}</p><p className="text-xs text-ink-soft">{unitLabel(l.unit.name) ? `${l.unit.name} · ` : ""}{formatKobo(l.unit.price)} each</p></div>
              <div className="flex items-center rounded-lg border border-line bg-white">
                <button type="button" aria-label="One less" onClick={() => change(l.key, -1)} className="grid size-8 place-items-center text-ink-soft"><Svg d={ICON.minus} className="size-3.5" /></button>
                <span className="w-8 text-center text-sm font-semibold">{l.qty}</span>
                <button type="button" aria-label="One more" onClick={() => change(l.key, 1)} className="grid size-8 place-items-center text-ink-soft"><Svg d={ICON.plus} className="size-3.5" /></button>
              </div>
              <p className="w-24 text-right text-sm font-bold tabular-nums">{formatKobo(l.qty * l.unit.price)}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function usePayment(total: number) {
  const [pay, setPay] = useState<Pay>("cash");
  const [amount, setAmount] = useState("");
  const [transfer, setTransfer] = useState<TransferValue>({});
  const [terminal, setTerminal] = useState<number | undefined>();
  const paid = pay === "owing" ? 0 : Math.min(total, amount === "" ? total : nairaToKobo(amount));
  return { pay, setPay, amount, setAmount, transfer, setTransfer, terminal, setTerminal, paid, owed: total - paid };
}
type Payment = ReturnType<typeof usePayment>;

function PaymentPicker({ p, catalogue, total, customerNamed }: { p: Payment; catalogue?: PosCatalogue; total: number; customerNamed: boolean }) {
  const terminals = catalogue?.terminals ?? [];
  const accounts = catalogue?.transfer_accounts ?? [];
  const opts: [Pay, string][] = [["cash", "Cash"], ["transfer", "Transfer"], ...(terminals.length ? [["pos", "POS card"] as [Pay, string]] : []), ["owing", "Leave owing"]];
  return (
    <div className="space-y-2 rounded-xl bg-paper p-3">
      <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">How was it paid?</p>
      <div className="flex flex-wrap gap-1.5">
        {opts.map(([k, label]) => (
          <button key={k} type="button" onClick={() => { p.setPay(k); p.setAmount(""); }}
            className={`min-h-10 rounded-xl border px-3 text-sm font-semibold transition ${p.pay === k ? "border-[#f40009] bg-[#ffe9ea] text-[#a50006]" : "border-line bg-white hover:border-[#ff3b3f]"}`}>{label}</button>
        ))}
      </div>
      {p.pay !== "owing" && (
        <label className="block text-sm font-medium">Amount paid (₦)
          <input inputMode="decimal" value={p.amount} placeholder={koboToInput(total)} onChange={(e) => p.setAmount(e.target.value.replace(/[^0-9.,]/g, ""))} className={`${inputClass} mt-1 text-right`} />
          <span className="mt-1 block text-xs font-normal text-ink-soft">Leave empty if all of it was paid.</span>
        </label>
      )}
      {p.pay === "transfer" && <TransferTarget accounts={accounts} terminals={terminals} value={p.transfer} terminal={p.terminal} indent={false} onChange={p.setTransfer} onTerminal={p.setTerminal} />}
      {p.pay === "pos" && <TerminalSelect terminals={terminals} value={terminalOf(p.terminal, terminals)} onChange={p.setTerminal} />}
      {p.owed > 0 && <p className={`text-xs font-semibold ${customerNamed ? "text-amber-700" : "text-[#c23a3a]"}`}>{customerNamed ? `${formatKobo(p.owed)} will be owed on the customer's account.` : `${formatKobo(p.owed)} unpaid: a walk-in must pay in full. Choose the customer.`}</p>}
    </div>
  );
}

function paymentsBody(p: Payment, catalogue?: PosCatalogue) {
  if (p.pay === "owing" || p.paid <= 0) return [];
  const terminals = catalogue?.terminals ?? [];
  if (p.pay === "transfer") return [{ method: "transfer", amount: p.paid, ...transferPayload(p.transfer, terminals, p.terminal) }];
  if (p.pay === "pos") return [{ method: "pos", amount: p.paid, pos_terminal_id: terminalOf(p.terminal, terminals) ?? null }];
  return [{ method: "cash", amount: p.paid }];
}
const paymentReady = (p: Payment, catalogue?: PosCatalogue) => p.pay !== "transfer" || transferReady(p.transfer, catalogue?.terminals ?? [], p.terminal);
const linesBody = (lines: Line[]) => lines.map((l) => ({ product_id: l.product.id, unit_id: l.unit.unit_id, quantity: l.qty }));
const errorOf = (e: unknown) => (e instanceof ApiError ? Object.values(e.errors ?? {}).flat()[0] ?? e.message : (e as Error | null)?.message);

/** Products left off a sale, added now. */
export function AddItemsModal({ sale, onClose, onDone }: { sale: Sale; onClose: () => void; onDone: () => void }) {
  const catalogue = useQuery({ queryKey: ["sale-catalogue", sale.id], queryFn: () => api<PosCatalogue>(`/sales/${sale.id}/catalogue`) });
  const [lines, setLines] = useState<Line[]>([]);
  const [note, setNote] = useState("");
  const total = lines.reduce((n, l) => n + l.qty * l.unit.price, 0);
  const p = usePayment(total);
  const run = useMutation({
    mutationFn: () => api(`/sales/${sale.id}/lines`, { method: "POST", body: { note: note || null, lines: linesBody(lines), payments: paymentsBody(p, catalogue.data) } }),
    onSuccess: () => { onDone(); onClose(); },
  });

  return (
    <Modal title={`Add items to ${sale.number}`} onClose={onClose} wide>
      <form onSubmit={(e) => { e.preventDefault(); run.mutate(); }} className="space-y-4">
        <p className="text-sm text-ink-soft">
          From {catalogue.data?.warehouse.name ?? "the sale's warehouse"}{sale.customer ? ` · for ${sale.customer.name}` : " · walk-in customer"}. The stock comes off now and the sale&apos;s total goes up.
        </p>
        <ItemsPicker catalogue={catalogue.data} lines={lines} setLines={setLines} />
        {lines.length > 0 && <PaymentPicker p={p} catalogue={catalogue.data} total={total} customerNamed={!!sale.customer} />}
        <Field label="Why was it left out? (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Driver forgot to add the second crate" />
        {(catalogue.error || run.error) && <ErrorNote>{errorOf(catalogue.error ?? run.error)}</ErrorNote>}
        <div className="flex items-center justify-between gap-2 border-t border-line pt-4">
          <p className="text-lg font-bold tabular-nums">{formatKobo(total)}</p>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" busy={run.isPending} disabled={!lines.length || !paymentReady(p, catalogue.data) || (p.owed > 0 && !sale.customer)}>Add to sale</Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

type OpenTrip = { id: number; number: string; opened_at: string; rep: { id: number; name: string } | null; van: { id: number; name: string } | null };

/** A sale the van salesman made on the road but never entered, recorded for him at the depot. */
export function VanSaleModal({ tripId, onClose }: { tripId?: number; onClose: () => void }) {
  const queryClient = useQueryClient();
  const trips = useQuery({ queryKey: ["van-sale-trips"], queryFn: () => api<{ data: OpenTrip[] }>("/van-sales/trips"), enabled: !tripId });
  const [picked, setPicked] = useState(tripId ? String(tripId) : "");
  const trip = picked || (trips.data?.data.length === 1 ? String(trips.data.data[0].id) : "");
  const catalogue = useQuery({ queryKey: ["van-sale-catalogue", trip], queryFn: () => api<PosCatalogue>(`/van-sales/trips/${trip}/catalogue`), enabled: !!trip });
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [note, setNote] = useState("");
  const total = lines.reduce((n, l) => n + l.qty * l.unit.price, 0);
  const p = usePayment(total);
  const [done, setDone] = useState<Sale | null>(null);

  const run = useMutation({
    mutationFn: () => api<Sale>(`/van-sales/trips/${trip}/sales`, { method: "POST", body: { customer_id: customer?.id ?? null, note: note || null, lines: linesBody(lines), payments: paymentsBody(p, catalogue.data) } }),
    onSuccess: (s) => {
      for (const key of [["list", "/sales"], ["sales-summary"], ["trip"], ["trips"], ["reps"], ["customers"], ["customer"]]) queryClient.invalidateQueries({ queryKey: key });
      setDone(s);
    },
  });

  if (done) {
    return (
      <Modal title="Van sale recorded" onClose={onClose}>
        <p className="text-sm">{done.number} · {formatKobo(done.total)}{done.customer ? ` · ${done.customer.name}` : ""}</p>
        <p className="mt-1 text-sm text-ink-soft">It is on the van salesman&apos;s trip: the stock came off his van, and cash he took is part of what he hands in.</p>
        <div className="mt-4 flex justify-end gap-2">
          <a href={`/sales/view?id=${done.id}`}><Button variant="secondary">Open the sale</Button></a>
          <Button onClick={onClose}>Done</Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Record a sale the van salesman forgot" onClose={onClose} wide>
      <form onSubmit={(e) => { e.preventDefault(); run.mutate(); }} className="space-y-4">
        {!tripId && (
          trips.data && trips.data.data.length === 0 ? <p className="rounded-xl bg-paper px-4 py-3 text-sm text-ink-soft">No van salesman is out right now. A sale can only be entered for one whose van has not been checked in yet.</p> : (
            <SelectField label="Van salesman" value={trip} onChange={(v) => { setPicked(v); setLines([]); }} required
              options={[{ value: "", label: trips.isLoading ? "Loading…" : "Choose…" }, ...(trips.data?.data ?? []).map((t) => ({ value: t.id, label: `${t.rep?.name ?? "?"} · ${t.van?.name ?? ""} · ${t.number}` }))]} />
          )
        )}
        {trip && (
          <>
            <CustomerPicker value={customer} onChange={setCustomer} />
            <ItemsPicker catalogue={catalogue.data} lines={lines} setLines={setLines} />
            {lines.length > 0 && <PaymentPicker p={p} catalogue={catalogue.data} total={total} customerNamed={!!customer} />}
            <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Sold on the road, forgot to enter it" />
          </>
        )}
        {(trips.error || catalogue.error || run.error) && <ErrorNote>{errorOf(trips.error ?? catalogue.error ?? run.error)}</ErrorNote>}
        <div className="flex items-center justify-between gap-2 border-t border-line pt-4">
          <p className="text-lg font-bold tabular-nums">{formatKobo(total)}</p>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" busy={run.isPending} disabled={!trip || !lines.length || !paymentReady(p, catalogue.data) || (p.owed > 0 && !customer)}>Record sale</Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

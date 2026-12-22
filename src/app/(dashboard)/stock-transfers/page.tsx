"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { emptyLine, LinesEditor, toBaseQty, type StockLine } from "../../../components/lines-editor";
import { formatQty } from "../../../lib/units";
import { Button, Field, Modal, PageHeader, SelectField, TableLoading } from "../../../components/ui";
import { useOptions } from "../../../hooks/options";
import { useSession } from "../../../hooks/session";
import { ApiError, api } from "../../../lib/api";
import { formatDateTime } from "../../../lib/format";
import type { Paginated, Transfer } from "../../../lib/types";

export default function TransfersPage() {
  const s = useSession();
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["list", "/stock-transfers", page],
    queryFn: () => api<Paginated<Transfer>>(`/stock-transfers?page=${page}`),
  });

  const th = "px-4 py-2.5 font-medium";

  return (
    <>
      <PageHeader
        title="Stock transfers"
        description="Move saleable stock between warehouses. Stock leaves one and arrives in the other in a single step."
        action={s.can("inventory.transfer") && <Button onClick={() => setCreating(true)}>New transfer</Button>}
      />

      <div className="relative overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm">
        <table className="w-full min-w-[44rem] text-left text-sm">
          <thead className="border-b border-line bg-[#fff5f5] text-[11px] tracking-wider text-ink-soft uppercase">
            <tr>
              <th scope="col" className={th}>Number</th>
              <th scope="col" className={th}>From</th>
              <th scope="col" className={th}>To</th>
              <th scope="col" className={th}>Products</th>
              <th scope="col" className={th}>By</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {isLoading && <TableLoading cols={6} />}
            {error && <tr><td colSpan={6} className="px-4 py-8 text-center text-[#c23a3a]">{(error as Error).message}</td></tr>}
            {data?.data.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-ink-soft">No transfers yet.</td></tr>}
            {data?.data.map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-3 font-medium">{t.number}<p className="text-xs font-normal text-ink-soft">{formatDateTime(t.posted_at)}</p></td>
                <td className="px-4 py-3">{t.from_warehouse?.name}</td>
                <td className="px-4 py-3">{t.to_warehouse?.name}</td>
                <td className="px-4 py-3">{t.lines_count}</td>
                <td className="px-4 py-3">{t.creator?.name}</td>
                <td className="px-4 py-3 text-right"><button onClick={() => setViewing(t.id)} className="font-semibold text-[#f40009] hover:underline">View</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data && data.last_page > 1 && (
        <div className="mt-3 flex items-center justify-between text-sm text-ink-soft">
          <span>Page {data.current_page} of {data.last_page}</span>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <Button variant="secondary" disabled={page >= data.last_page} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </div>
      )}

      {creating && <NewTransfer onClose={() => setCreating(false)} />}
      {viewing !== null && <ViewTransfer id={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

function ViewTransfer({ id, onClose }: { id: number; onClose: () => void }) {
  const doc = useQuery({ queryKey: ["transfer", id], queryFn: () => api<Transfer>(`/stock-transfers/${id}`) });
  const t = doc.data;
  const canLoad = useSession().can("trips.manage");

  return (
    <Modal title={t ? `${t.number}: ${t.from_warehouse?.name} → ${t.to_warehouse?.name}` : "Transfer"} onClose={onClose}>
      {!t ? <p className="text-sm text-ink-soft">Loading…</p> : (
        <div className="space-y-3">
          <p className="text-sm text-ink-soft">By {t.creator?.name} on {formatDateTime(t.posted_at)}{t.note && <><br />“{t.note}”</>}</p>
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {t.lines?.map((l) => (
              <li key={l.id} className="flex justify-between gap-3 px-3 py-2">
                <span>{l.product?.name} <span className="text-ink-soft">· {l.product?.sku}</span></span>
                <span className="font-medium">{formatQty(l.quantity, l.base_unit ?? null, null, l.packs ?? null)}</span>
              </li>
            ))}
          </ul>
          {/*
            Stock reaches the other branch on a van, so the branch would otherwise load the very same goods onto the
            very same driver product by product. This puts the whole transfer on his van in one go.
          */}
          {canLoad && (t.van_loaded_at
            ? <p className="rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink-soft">Already loaded onto a van salesman.</p>
            : <LoadOntoVan transfer={t} onDone={onClose} />)}
        </div>
      )}
    </Modal>
  );
}

/** Hand a whole transfer to a van salesman, so he can sell it without it being ticked off item by item. */
function LoadOntoVan({ transfer, onDone }: { transfer: Transfer; onDone: () => void }) {
  const [rep, setRep] = useState("");
  const qc = useQueryClient();
  // /reps answers with a plain list, not a paged envelope. Reading data off it gave an empty dropdown.
  // Only salesmen in the branch the goods arrived at can be loaded from its warehouse.
  const reps = useQuery({
    queryKey: ["reps", "for-transfer", transfer.to_warehouse?.id],
    queryFn: () => api<{ id: number; name: string; branch_id: number | null; van?: { name: string } | null }[]>("/reps"),
  });
  const branchId = transfer.to_warehouse?.branch_id ?? null;
  const choices = (reps.data ?? []).filter((r) => branchId === null || r.branch_id === branchId);
  const load = useMutation({
    mutationFn: () => api(`/stock-transfers/${transfer.id}/load-van`, { method: "POST", body: { rep_id: Number(rep) } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["transfer"] }); void qc.invalidateQueries({ queryKey: ["trips"] }); onDone(); },
  });

  return (
    <form onSubmit={(e) => { e.preventDefault(); load.mutate(); }} className="space-y-3 rounded-xl border border-line p-3.5">
      <p className="text-sm font-semibold">Load all of this onto a van salesman</p>
      <SelectField label="Van salesman" value={rep} onChange={setRep} required
        options={[{ value: "", label: reps.isLoading ? "Loading…" : choices.length === 0 ? "No van salesman in that branch" : "Choose…" },
          ...choices.map((r) => ({ value: String(r.id), label: r.van?.name ? `${r.name} · ${r.van.name}` : r.name }))]} />
      {load.error && <p className="text-sm text-[#c23a3a]">{(load.error as Error).message}</p>}
      <Button type="submit" busy={load.isPending} disabled={!rep}>Load the whole transfer</Button>
    </form>
  );
}

function NewTransfer({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const warehouses = useOptions("/warehouses");
  // Stock can go to any warehouse of the business, other branches included.
  const dest = useQuery({ queryKey: ["transfer-destinations"], queryFn: () => api<{ data: { id: number; name: string; branch: string | null }[] }>("/stock-transfers/destinations") });
  const multiBranch = new Set((dest.data?.data ?? []).map((w) => w.branch)).size > 1;
  const destinations = (dest.data?.data ?? []).map((w) => ({ value: w.id, label: multiBranch && w.branch ? `${w.name} · ${w.branch}` : w.name }));
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<StockLine[]>([emptyLine()]);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const complete = !!from && !!to && from !== to && lines.every((l) => l.product && toBaseQty(l) > 0);

  const save = useMutation({
    mutationFn: () =>
      api("/stock-transfers", {
        method: "POST",
        body: {
          from_warehouse_id: Number(from), to_warehouse_id: Number(to), note: note || null,
          lines: lines.map((l) => ({ product_id: l.product!.id, quantity: toBaseQty(l) })),
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["list"] });
      onClose();
    },
    onError: (e: Error) => { setFormError(e.message); setErrors(e instanceof ApiError ? (e.errors ?? {}) : {}); },
  });

  return (
    <Modal title="New stock transfer" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); setErrors({}); setFormError(null); save.mutate(); }} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="From warehouse" value={from} onChange={setFrom} required options={[{ value: "", label: "Select" }, ...warehouses]} error={errors.from_warehouse_id?.[0]} />
          <SelectField label="To warehouse" value={to} onChange={setTo} required options={[{ value: "", label: "Select" }, ...(destinations.length ? destinations : warehouses).filter((w) => String(w.value) !== from)]} error={errors.to_warehouse_id?.[0]} />
        </div>

        <LinesEditor lines={lines} setLines={setLines} errors={errors} stockIn={from} sign={-1} />

        <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />

        {formError && !Object.keys(errors).length && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-[#c23a3a]">{formError}</p>}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" busy={save.isPending} disabled={!complete}>Transfer stock</Button>
        </div>
      </form>
    </Modal>
  );
}

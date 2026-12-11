"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useOptions } from "../hooks/options";
import { ApiError, api } from "../lib/api";
import type { TripReport } from "../lib/types";
import { isPieceName, tripQty, unitLabel } from "../lib/units";
import { Button, ErrorNote, Field, Modal, SelectField } from "./ui";

const box = "min-h-10 w-full rounded-lg border border-line bg-surface px-2 text-right text-sm";
type Row = TripReport["lines"][number];
type Way = { unit_id: number; name: string; factor: number };

/**
 * Something went onto the van by mistake (wrong product, or too many). Take it straight back off: it returns to a
 * warehouse as saleable stock and the trip no longer counts it as loaded. Only what is still on the van can come off.
 */
export function UnloadModal({ report, onClose }: { report: TripReport; onClose: () => void }) {
  const queryClient = useQueryClient();
  const warehouses = useOptions("/warehouses");
  const rows = report.lines.filter((l) => l.with_rep > 0);

  const waysOf = (l: Row): Way[] => {
    const packs: Way[] = (l.packs ?? []).map((p) => ({ unit_id: p.unit_id, name: p.name, factor: p.factor }));
    const base: Way = { unit_id: l.base_unit_id ?? 0, name: unitLabel(l.base_unit) || "Single", factor: 1 };
    const odd = packs.length > 0 && !packs.some((p) => l.with_rep % p.factor === 0);
    return (l.base_sold !== false && !isPieceName(l.base_unit)) || packs.length === 0 || odd ? [...packs, base] : packs;
  };
  const [way, setWay] = useState<Record<number, number>>(() => Object.fromEntries(rows.map((l) => [l.product_id, waysOf(l)[0].unit_id])));
  const wayOf = (l: Row) => waysOf(l).find((w) => w.unit_id === way[l.product_id]) ?? waysOf(l)[0];
  const [qty, setQty] = useState<Record<number, string>>({});
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  const num = (v: string | undefined) => Math.max(0, Math.floor(Number(v) || 0));
  const picked = rows.filter((l) => num(qty[l.product_id]) > 0);
  const tooMany = (l: Row) => num(qty[l.product_id]) * wayOf(l).factor > l.with_rep;
  const warehouse = to || (warehouses.length === 1 ? String(warehouses[0].value) : "");

  const save = useMutation({
    mutationFn: () => api<TripReport>(`/trips/${report.trip.id}/unload`, {
      method: "POST",
      body: { to_warehouse_id: Number(warehouse), reason: reason || null, lines: picked.map((l) => ({ product_id: l.product_id, unit_id: wayOf(l).unit_id, quantity: num(qty[l.product_id]) })) },
    }),
    onSuccess: () => {
      for (const key of ["reps", "trips", "trip", "stock", "stock-now", "dashboard", "field"]) queryClient.invalidateQueries({ queryKey: [key] });
      onClose();
    },
    onError: (e: Error) => setErrors(e instanceof ApiError ? (e.errors ?? {}) : {}),
  });
  const problem = Object.values(errors).flat()[0] ?? (save.error && !Object.keys(errors).length ? (save.error as Error).message : null);

  return (
    <Modal title={`Remove items loaded by mistake · ${report.rep.name}`} onClose={onClose} wide>
      <form onSubmit={(e) => { e.preventDefault(); setErrors({}); save.mutate(); }} className="space-y-5">
        {rows.length === 0 ? (
          <p className="rounded-xl bg-paper px-4 py-3 text-sm text-ink-soft">Nothing is left on the van to take off.</p>
        ) : (
          <>
            <p className="text-sm text-ink-soft">Enter how much of each product to take off. It goes back into the warehouse and the trip will show it as never loaded. Leave the rest empty.</p>
            <div className="divide-y divide-line rounded-xl border border-line">
              {rows.map((l) => (
                <div key={l.product_id} className="grid gap-2 p-3 sm:grid-cols-[1fr_9rem_7rem] sm:items-end">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{l.name}</p>
                    <p className="text-xs text-ink-soft">On the van: {tripQty(l.with_rep, l)}</p>
                    {tooMany(l) && <p role="alert" className="mt-0.5 text-xs font-medium text-[#c23a3a]">More than is on the van</p>}
                  </div>
                  {waysOf(l).length > 1 ? (
                    <label className="text-xs font-medium text-ink-soft">In
                      <select value={wayOf(l).unit_id} onChange={(e) => setWay((w) => ({ ...w, [l.product_id]: Number(e.target.value) }))} className="mt-1 min-h-10 w-full rounded-lg border border-line bg-surface px-2 text-sm">
                        {waysOf(l).map((w) => <option key={w.unit_id} value={w.unit_id}>{w.name}</option>)}
                      </select>
                    </label>
                  ) : <p className="self-center text-xs text-ink-soft sm:text-right">{wayOf(l).name !== "Single" ? `${wayOf(l).name}s` : ""}</p>}
                  <label className="text-xs font-medium text-ink-soft">Take off
                    <input inputMode="numeric" value={qty[l.product_id] ?? ""} onChange={(e) => setQty((q) => ({ ...q, [l.product_id]: e.target.value.replace(/\D/g, "") }))} className={`${box} mt-1`} placeholder="0" />
                  </label>
                </div>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField label="Put it back into" value={warehouse} onChange={setTo} error={errors.to_warehouse_id?.[0]} required options={[{ value: "", label: "Choose…" }, ...warehouses]} />
              <Field label="What went wrong? (optional)" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Loaded Fanta instead of Sprite" />
            </div>
          </>
        )}
        {problem && <ErrorNote>{problem}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" busy={save.isPending} disabled={!picked.length || picked.some(tooMany) || !warehouse}>Take off the van</Button>
        </div>
      </form>
    </Modal>
  );
}

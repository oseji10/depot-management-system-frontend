"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../lib/api";
import type { Paginated, VariationType } from "../lib/types";
import { Badge, Button, ErrorNote, Field, Modal } from "./ui";

/** The business's variation types (active ones only with activeOnly). */
export function useVariationTypes(activeOnly = false) {
  return useQuery({
    queryKey: ["variation-types", activeOnly],
    queryFn: () => api<Paginated<VariationType>>(`/variation-types?per_page=200${activeOnly ? "&status=active" : ""}`).then((r) => r.data),
    staleTime: 30_000,
  });
}

/**
 * Variation types: a general name ("Coke-Fanta-Sprite variation") and its sub-variations (Small, Medium, Large), each with a
 * value and a usual quantity. Products using the type get these subs and can change the quantities.
 */
export function VariationTypesPanel({ canManage }: { canManage: boolean }) {
  const qc = useQueryClient();
  const list = useVariationTypes();
  const [editing, setEditing] = useState<VariationType | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: (id: number) => api(`/variation-types/${id}`, { method: "DELETE" }),
    onSuccess: () => { setError(null); for (const k of ["variation-types", "list", "products-summary", "product-picker"]) void qc.invalidateQueries({ queryKey: [k] }); },
    onError: (e: Error) => setError(e.message),
  });
  const rows = list.data ?? [];

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-2xl text-sm text-ink-soft">A variation type groups the sizes or packs several products share, e.g. <b>Coke-Fanta-Sprite</b> with Small, Medium and Large. Pick the type on a product and its sub-variations are filled in.</p>
        {canManage && <Button onClick={() => setEditing("new")}>Add variation type</Button>}
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {list.isLoading ? <p className="text-sm text-ink-soft">Loading…</p> : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface px-4 py-10 text-center">
          <p className="font-semibold">No variation types yet</p>
          <p className="mt-1 text-sm text-ink-soft">Add one, e.g. &ldquo;Coke-Fanta-Sprite&rdquo; with Small, Medium and Large.</p>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((t) => (
            <li key={t.id} className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">{t.name}</p>
                  <p className="text-xs text-ink-soft">{t.products_count} product{t.products_count === 1 ? "" : "s"} use this type</p>
                </div>
                {!t.is_active && <Badge tone="neutral">Switched off</Badge>}
              </div>
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {t.items.map((i) => (
                  <li key={i.id} className="rounded-lg border border-line bg-white px-2.5 py-1 text-sm">
                    <span className="font-medium">{i.name}</span>
                    {(i.value || i.quantity) && <span className="ml-1 text-xs text-ink-soft">{[i.value, i.quantity ? `× ${i.quantity}` : null].filter(Boolean).join(" · ")}</span>}
                  </li>
                ))}
              </ul>
              {canManage && (
                <div className="mt-3 flex gap-1 border-t border-line pt-2">
                  <button type="button" onClick={() => setEditing(t)} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-[#f40009] hover:bg-[#ffe9ea]">Edit</button>
                  <button type="button" onClick={() => {
                    const msg = t.products_count
                      ? `Delete the variation type ${t.name}?\n\n${t.products_count} product${t.products_count === 1 ? " uses" : "s use"} it. ${t.products_count === 1 ? "It becomes a Regular product" : "They become Regular products"}, sold one way only, and keep${t.products_count === 1 ? "s its" : " their"} stock and history.`
                      : `Delete the variation type ${t.name}?`;
                    if (window.confirm(msg)) remove.mutate(t.id);
                  }}
                    className="rounded-lg px-3 py-1.5 text-sm font-semibold text-[#c23a3a] hover:bg-red-50">Delete</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && <VariationTypeModal type={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => setEditing(null)} />}
    </section>
  );
}

type Sub = { name: string; value: string; quantity: string };
const blankSub = (): Sub => ({ name: "", value: "", quantity: "" });

/** Create or edit a variation type: its general name and its sub-variations. */
export function VariationTypeModal({ type, onClose, onSaved }: { type: VariationType | null; onClose: () => void; onSaved: (t: VariationType) => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(type?.name ?? "");
  const [active, setActive] = useState(type?.is_active ?? true);
  const [subs, setSubs] = useState<Sub[]>(type?.items.length ? type.items.map((i) => ({ name: i.name, value: i.value ?? "", quantity: i.quantity ? String(i.quantity) : "" })) : [blankSub(), blankSub(), blankSub()]);
  const set = (i: number, patch: Partial<Sub>) => setSubs((cur) => cur.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  const ready = subs.filter((s) => s.name.trim());

  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), is_active: active, items: ready.map((s) => ({ name: s.name.trim(), value: s.value.trim() || null, quantity: s.quantity ? Number(s.quantity) : null })) };
      return type ? api<VariationType>(`/variation-types/${type.id}`, { method: "PUT", body }) : api<VariationType>("/variation-types", { method: "POST", body });
    },
    onSuccess: (t) => {
      void qc.invalidateQueries({ queryKey: ["variation-types"] });
      void qc.invalidateQueries({ queryKey: ["variations-all"] });
      void qc.invalidateQueries({ queryKey: ["list", "/units"] });
      onSaved(t);
    },
  });

  return (
    <Modal title={type ? `Edit ${type.name}` : "Add variation type"} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-4">
        <Field label="General name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="e.g. Coke-Fanta-Sprite variation"
          hint="One name for the sizes several products share." />
        <div>
          <p className="mb-1.5 text-sm font-medium">Sub-variations</p>
          <div className="space-y-2">
            {subs.map((s, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_6rem_auto] items-end gap-2">
                <Field label={i === 0 ? "Name" : ""} aria-label={`Sub-variation ${i + 1} name`} value={s.name} onChange={(e) => set(i, { name: e.target.value })} placeholder={["Small", "Medium", "Large"][i] ?? "e.g. Crate"} />
                <Field label={i === 0 ? "Value (optional)" : ""} aria-label={`Sub-variation ${i + 1} value`} value={s.value} onChange={(e) => set(i, { value: e.target.value })} placeholder={["35cl", "50cl", "1L"][i] ?? "e.g. 24 bottles"} />
                <Field label={i === 0 ? "Quantity" : ""} aria-label={`Sub-variation ${i + 1} quantity`} inputMode="numeric" value={s.quantity} onChange={(e) => set(i, { quantity: e.target.value.replace(/[^\d]/g, "") })} placeholder={["1", "12", "24"][i] ?? ""} />
                <button type="button" onClick={() => setSubs((cur) => cur.filter((_, idx) => idx !== i))} disabled={subs.length === 1}
                  aria-label={`Remove sub-variation ${i + 1}`} className="mb-1 grid size-9 place-items-center rounded-lg text-[#c23a3a] hover:bg-red-50 disabled:opacity-30">×</button>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => setSubs((cur) => [...cur, blankSub()])} className="mt-2 text-sm font-semibold text-[#f40009] hover:underline">+ Add sub-variation</button>
          <p className="mt-2 text-xs text-ink-soft">Quantity is the usual number of single items in it (e.g. Small 1, Large 24). Each product using this type can change it.</p>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[#f40009]" checked={active} onChange={(e) => setActive(e.target.checked)} /> In use (shows when adding products)</label>
        {save.error && <ErrorNote>{(save.error as Error).message}</ErrorNote>}
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" busy={save.isPending} disabled={!name.trim() || ready.length === 0}>{type ? "Save changes" : "Add variation type"}</Button>
        </div>
      </form>
    </Modal>
  );
}

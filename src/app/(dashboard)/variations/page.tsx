"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { CrudPage } from "../../../components/crud-page";
import { AddVariationsModal } from "../../../components/product-variations";
import { VariationTypesPanel } from "../../../components/variation-types";
import { Button } from "../../../components/ui";
import { useSession } from "../../../hooks/session";
import type { Unit } from "../../../lib/types";

/** The list of variation names (Bottle, Can, Crate, Half crate…) every product picks from. */
export default function VariationsPage() {
  const s = useSession();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState<"types" | "all">("types");

  const tabs = (
    <div className="mb-4 inline-flex rounded-xl border border-line bg-white p-1 shadow-sm" role="tablist">
      {([["types", "Variation types"], ["all", "All sub-variations"]] as const).map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
          className={`min-h-9 rounded-lg px-4 text-sm font-semibold transition ${tab === k ? "bg-[#f40009] text-white" : "text-ink-soft hover:text-ink"}`}>{l}</button>
      ))}
    </div>
  );

  if (tab === "types") {
    return (
      <div className="mx-auto max-w-6xl">
        <h1 className="mb-1 text-2xl font-bold tracking-tight">Variations</h1>
        <p className="mb-4 text-sm text-ink-soft">How your products are sold beyond the single item: sizes and packs.</p>
        {tabs}
        <VariationTypesPanel canManage={s.can("products.manage")} />
      </div>
    );
  }

  return (
    <>
    <div className="mx-auto max-w-6xl">{tabs}</div>
    <CrudPage<Unit>
      title="All sub-variations"
      noun="variation"
      description="Every variation name in use, e.g. Small, Large, Full crate, Half crate. Variation types and products pick from this list."
      endpoint="/units"
      canCreate={s.can("products.manage")}
      createAction={s.can("products.manage") ? <Button onClick={() => setAdding(true)}>Add variation</Button> : null}
      canEdit={s.can("products.manage")}
      canDelete={s.can("products.manage")}
      columns={[
        { header: "Variation", cell: (u) => <span className="font-medium">{u.name}</span> },
        { header: "Value", cell: (u) => u.value ?? <span className="text-ink-soft">–</span> },
        { header: "Quantity", cell: (u) => (u.usual_size ? `${u.usual_size}` : <span className="text-ink-soft">–</span>) },
        { header: "Used by", cell: (u) => `${u.products_count ?? 0} product${u.products_count === 1 ? "" : "s"}` },
      ]}
      fields={[
        { name: "name", label: "Name", required: true, hint: "e.g. Bottle, Plastic bottle, Can, Crate, Half crate, Pack of 6." },
        { name: "value", label: "Value (optional)", hint: "Any text, e.g. 24 bottles." },
        { name: "usual_size", label: "Quantity (optional)", type: "number" },
        { name: "abbreviation", label: "Short code (optional)", hint: "Made for you if left empty." },
      ]}
    />
      {adding && <AddVariationsModal onClose={() => setAdding(false)} onCreated={() => { setAdding(false); void qc.invalidateQueries({ queryKey: ["list", "/units"] }); }} />}
    </>
  );
}

"use client";

import { VariationTypesPanel } from "../../../components/variation-types";
import { useSession } from "../../../hooks/session";

/** Variation types (e.g. Coke-Fanta-Sprite with Small, Medium and Large) that products pick from. */
export default function VariationsPage() {
  const s = useSession();

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Variations</h1>
      <p className="mb-4 text-sm text-ink-soft">How your products are sold beyond the single item: sizes and packs.</p>
      <VariationTypesPanel canManage={s.can("products.manage")} />
    </div>
  );
}

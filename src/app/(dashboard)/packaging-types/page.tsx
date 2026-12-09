"use client";

import { CrudPage } from "../../../components/crud-page";
import { Badge } from "../../../components/ui";
import { useSession } from "../../../hooks/session";
import type { PackagingType } from "../../../lib/types";
import { unitLabel } from "../../../lib/units";

/** How products are packed (RGB, PET, Can…): the list the product form and the bulk upload choose from. */
export default function PackagingTypesPage() {
  const s = useSession();
  const manage = s.can("products.manage");

  return (
    <CrudPage<PackagingType>
      title="Packaging types"
      noun="packaging type"
      description="How your products are packed, e.g. RGB, PET, CAN. Products and the bulk upload template choose from this list."
      endpoint="/packaging-types"
      canCreate={manage}
      canEdit={manage}
      canDelete={manage}
      initial={{ is_active: true, is_returnable: false }}
      toForm={(p) => ({ name: p.name, usual_unit: p.usual_unit ?? "", is_returnable: p.is_returnable, is_active: p.is_active, sort_order: p.sort_order })}
      columns={[
        { header: "Packaging type", cell: (p) => <span className="font-medium">{p.name}</span> },
        { header: "Single item", cell: (p) => unitLabel(p.usual_unit) || <span className="text-ink-soft">–</span> },
        { header: "Returnable", cell: (p) => (p.is_returnable ? <Badge tone="good">Returnable</Badge> : <span className="text-ink-soft">No</span>) },
        { header: "Products", cell: (p) => p.products_count ?? 0 },
        { header: "Status", cell: (p) => (p.is_active ? <Badge tone="good">In use</Badge> : <Badge tone="neutral">Switched off</Badge>) },
      ]}
      fields={[
        { name: "name", label: "Name", required: true, hint: "e.g. RGB, PET, CAN, Tetra pack." },
        { name: "usual_unit", label: "Single item is called", hint: "e.g. Bottle, Can, Pack. Used as the unit for new products of this type." },
        { name: "is_returnable", label: "Returnable (empties come back): ticks Returnable on new products", type: "checkbox" },
        { name: "sort_order", label: "Order in lists", type: "number", hint: "Smaller numbers show first." },
        { name: "is_active", label: "In use (shows when adding products)", type: "checkbox" },
      ]}
    />
  );
}

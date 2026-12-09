"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { useOptions } from "../hooks/options";
import { downloadTemplate } from "../lib/spreadsheet";
import { ImportModal } from "./import-modal";
import { VariationTypeModal, useVariationTypes } from "./variation-types";
import { Button, SelectField, Svg } from "./ui";

const UPLOAD = "M12 16V4m0 0-4 4m4-4 4 4M4 20h16";
const DOWNLOAD = "M12 4v12m0 0-4-4m4 4 4-4M4 20h16";

export function ImportCustomersButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}><Svg d={UPLOAD} /> Bulk upload</Button>
      {open && (
        <ImportModal
          title="Upload customers" endpoint="/imports/customers" extra={{}} batchSize={200} onClose={() => setOpen(false)}
          intro={<p>Upload your customer export (Excel). Name, phone, email, address and the <em>Group / Route</em> column are read; a group is created for each route and the customer is put in it. Duplicates (same phone number, or imported before) are skipped, so it is safe to upload the same file again. If any row is skipped or changed, you can download an Excel file listing each one and why.</p>}
          columns={[
            { name: "Customer ID" }, { name: "Name", required: true }, { name: "First Name" }, { name: "Last Name" }, { name: "Phone" }, { name: "Email" },
            { name: "Street" }, { name: "City" }, { name: "State" }, { name: "Group / Route" }, { name: "Created", date: true }, { name: "Date Added", date: true },
          ]}
          labels={{ customers_created: "new customers added", customers_existing: "duplicates skipped (already here)", phone_dropped: "added without a phone (number not valid)", grouped: "placed in a group", skipped_deleted: "deleted-customer placeholders skipped", skipped_walk_in: "walk-in placeholders skipped" }}
        />
      )}
    </>
  );
}

const PRODUCT_COLUMNS = ["Product ID", "Name", "Category", "Packaging type", "Unit", "Sold as", "Variation type", "Sub-variations", "Group name", "Group items"];

const PRODUCT_EXAMPLES = [
  ["FANTA50", "Fanta 50cl", "Soft drinks", "RGB", "Bottle", "Variation", "Coke-Fanta-Sprite", "Small:1, Medium:12, Large:24", "", ""],
  ["COKE50", "Coke 50cl", "Soft drinks", "RGB", "Bottle", "Group", "", "", "Party pack", "COKE50 x 6; FANTA50 x 6"],
  ["EVA75", "Eva Water 75cl", "Water", "PET", "Bottle", "Regular", "", "", "", ""],
];

const PRODUCT_HELP: [string, string][] = [
  ["Product ID", "Your own code for the product (SKU). Optional: made from the name if empty. Products you already have (same ID or name) are skipped."],
  ["Name", "Required."],
  ["Category", "Optional. A new category is created for you. Empty = the category chosen on the upload screen, else General."],
  ["Packaging type", "e.g. RGB, PET, Can, Other, or any packaging type you added. A new name becomes a new packaging type."],
  ["Unit", "What the single item is called, e.g. Bottle, Can. Empty = the packaging type's usual name."],
  ["Sold as", "One of Regular, Variation or Group (a product is only one of them). Empty = Group if Group items is filled, Variation if Variation type or Sub-variations is filled, else what is chosen on the upload screen."],
  ["Variation type", "For Variation: the type's general name, e.g. Coke-Fanta-Sprite. An existing type is used; a new one is created from Sub-variations."],
  ["Sub-variations", "Name:quantity, comma separated, e.g. Small:1, Medium:12, Large:24. Needed to create a new type; on an existing type it changes this product's quantities."],
  ["Group name", "For Group: what it is called when sold, e.g. Party pack. Empty = Group."],
  ["Group items", "For Group: Product ID or name x how many, separated by semicolons, e.g. COKE50 x 6; FANTA50 x 6. Add a variation after the number if needed (COKE50 x 1 Large). Those products must be above this row or already exist."],
];

const SOLD_AS = [["single", "Regular"], ["variations", "Variation"], ["group", "Group"]] as const;

export function ImportProductsButton() {
  const [open, setOpen] = useState(false);
  const [soldAs, setSoldAs] = useState<string[]>(["single"]); // always exactly one
  const [typeId, setTypeId] = useState("");
  const [newType, setNewType] = useState(false);
  const types = useVariationTypes(true);

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}><Svg d={UPLOAD} /> Bulk upload</Button>
      {open && (
        <ImportModal
          title="Upload products" endpoint="/imports/products" onClose={() => setOpen(false)}
          extra={soldAs.length ? { sold_as: soldAs, variation_type_id: soldAs.includes("variations") && typeId ? Number(typeId) : null } : null}
          intro={
            <div className="space-y-2">
              <p>Fill in the template (or upload your own export with the same column names) and choose the file. Only <strong>Name</strong> is required. A new <strong>Category</strong> or <strong>Packaging type</strong> in the file is created for you. Products you already have (same Product ID or same name) are skipped.</p>
              <p>Each product is one of <strong>Regular</strong>, <strong>Variation</strong> or <strong>Group</strong>. The file&apos;s <em>Sold as</em> column wins; rows without it use the choice below. The template&apos;s second sheet explains every column.</p>
              <p>Only the products are added: no stock and no prices. Set prices when you edit each product, and bring stock in with a goods receipt or a stock count.</p>
              <Button type="button" variant="secondary" onClick={() => void downloadTemplate("product-upload-template.xlsx", PRODUCT_COLUMNS, PRODUCT_EXAMPLES, PRODUCT_HELP)}>
                <Svg d={DOWNLOAD} /> Download template
              </Button>
            </div>
          }
          options={
            <div className="space-y-3 rounded-xl border border-line bg-paper p-3">
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium">Rows without &ldquo;Sold as&rdquo; are sold as</legend>
                <div className="flex flex-wrap gap-2">
                  {SOLD_AS.map(([k, l]) => (
                    <label key={k} className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm">
                      <input type="radio" name="sold-as" className="size-4 accent-[#f40009]" checked={soldAs[0] === k}
                        onChange={() => setSoldAs([k])} />
                      {l}
                    </label>
                  ))}
                </div>
                {soldAs.includes("group") && <p className="mt-1 text-xs text-ink-soft">Group rows need their Group items column filled in.</p>}
              </fieldset>
              {soldAs.includes("variations") && (
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-56 flex-1">
                    <SelectField label="Variation type for rows without one" value={typeId} onChange={setTypeId}
                      options={[{ value: "", label: types.isLoading ? "Loading…" : "None: use each row's columns" }, ...(types.data ?? []).map((t) => ({ value: t.id, label: `${t.name} (${t.items.map((i) => i.name).join(", ")})` }))]} />
                  </div>
                  <Button type="button" variant="secondary" onClick={() => setNewType(true)}>+ New variation type</Button>
                </div>
              )}
              {newType && typeof document !== "undefined" && createPortal(
                <VariationTypeModal type={null} onClose={() => setNewType(false)} onSaved={(t) => { setNewType(false); setTypeId(String(t.id)); }} />,
                document.body,
              )}
            </div>
          }
          columns={[
            { name: "Product ID" }, { name: "Name", required: true }, { name: "Category" }, { name: "Packaging type" }, { name: "Packaging" }, { name: "Unit" },
            { name: "Sold as" }, { name: "Variation type" }, { name: "Sub-variations" }, { name: "Group name" }, { name: "Group items" },
          ]}
          labels={{ created: "products added", with_variations: "with variations", groups: "with a group", existing: "already here (skipped)" }}
        />
      )}
    </>
  );
}

export function ImportOrdersButton() {
  const [open, setOpen] = useState(false);
  const [branch, setBranch] = useState("");
  const branches = useOptions("/branches");

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}><Svg d={UPLOAD} /> Bulk upload</Button>
      {open && (
        <ImportModal
          title="Upload past orders" endpoint="/imports/orders" batchSize={100} onClose={() => setOpen(false)}
          extra={branch ? { branch_id: Number(branch) } : null}
          intro={
            <div className="space-y-2">
              <p>Upload your order export (Excel) to bring in sales history. Upload <strong>products first</strong> (and customers, if you have that file) so each order can be tied to them.</p>
              <p>Imported orders are history only: they show in Sales, customer insights and sales reports, but they <strong>do not change stock and are not posted to the books</strong>. Cancelled and returned orders come in as voided. If an order was paid by two methods, the first method gets the whole amount. Uploading the same file again adds nothing twice.</p>
            </div>
          }
          columns={[
            { name: "Order #", required: true }, { name: "Order ID", required: true }, { name: "Order Date", required: true, date: true }, { name: "Customer ID" }, { name: "Customer" },
            { name: "Phone" }, { name: "Channel" }, { name: "Status" }, { name: "Shipping Status" }, { name: "Items" }, { name: "Subtotal" }, { name: "Total", required: true },
            { name: "Amount Paid" }, { name: "Amount Due" }, { name: "Payment Method" }, { name: "Created By" }, { name: "Note" },
          ]}
          options={<SelectField label="Branch these orders belong to" value={branch} onChange={setBranch} options={[{ value: "", label: "Choose…" }, ...branches]} />}
          labels={{ created: "orders added", created_void: "cancelled or returned orders added as voided", existing: "already imported (skipped)", lines: "order lines added", lines_skipped: "order lines left off (product not found)", customers_created: "customers created from orders", customers_existing: "orders matched to existing customers" }}
        />
      )}
    </>
  );
}

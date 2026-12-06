"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BundleBox, ProductModeToggles, VariationsBox, planVariations, type BundleRow, type ProductModes, type VariationRow } from "../../../components/product-variations";
import { useVariationTypes } from "../../../components/variation-types";
import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { ImportProductsButton } from "../../../components/import-buttons";
import { ProductThumb, shrinkImage, useProductImage } from "../../../components/product-image";
import { Badge, Button, Field, Modal, PageHeader, SelectField, StatusBadge } from "../../../components/ui";
import { useSession } from "../../../hooks/session";
import { usePackagingTypes } from "../../../hooks/packaging";
import { useOptions } from "../../../hooks/options";
import { ApiError, api } from "../../../lib/api";
import { formatQty } from "../../../lib/units";
import type { Paginated, Product, VariationType } from "../../../lib/types";

// Colour-coded avatar per packaging type
const PACKAGING_STYLE: Record<string, string> = {
  rgb: "bg-[#ffe9ea] text-[#f40009] ring-[#ff3b3f]/20",
  pet: "bg-sky-50 text-sky-700 ring-sky-200",
  can: "bg-amber-50 text-amber-700 ring-amber-200",
  other: "bg-slate-100 text-slate-600 ring-slate-200",
};

const ERR = "text-[#c23a3a]";

function Svg({ d, className = "size-4" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const I = {
  search: "m21 21-4.3-4.3M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15Z",
  chevron: "m6 9 6 6 6-6",
  edit: "M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4",
  box: "M21 8 12 3 3 8v8l9 5 9-5V8ZM3 8l9 5 9-5M12 13v8",
  x: "M6 6l12 12M18 6 6 18",
  plus: "M12 5v14M5 12h14",
  left: "m15 6-6 6 6 6",
  right: "m9 6 6 6-6 6",
  stats: "M4 20V10M10 20V4M16 20v-7M22 20H2",
};

const filterClass =
  "min-h-11 rounded-xl border border-line bg-white px-3.5 text-sm shadow-sm transition hover:border-[#ff3b3f]/40 focus:border-[#ff3b3f] focus:outline-none focus:ring-4 focus:ring-[#ff3b3f]/15";

export default function ProductsPage() {
  const s = useSession();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const [categoryId, setCategoryId] = useState("");
  const [packaging, setPackaging] = useState("");
  const [editing, setEditing] = useState<Product | "new" | null>(null);

  const categories = useOptions("/product-categories");

  const { data, isLoading, error } = useQuery({
    queryKey: ["list", "/products", page, deferred, categoryId, packaging],
    queryFn: () => {
      const q = new URLSearchParams({ page: String(page) });
      if (deferred) q.set("search", deferred);
      if (categoryId) q.set("category_id", categoryId);
      if (packaging) q.set("packaging", packaging);
      return api<Paginated<Product>>(`/products?${q}`);
    },
  });

  const canManage = s.can("products.manage");
  const [picked, setPicked] = useState<number[]>([]);
  const [unitName, setUnitName] = useState("");
  const [unitMsg, setUnitMsg] = useState<string | null>(null);
  const unitOptions = useOptions("/units");
  const pageIds = data?.data.map((p) => p.id) ?? [];
  const allPicked = pageIds.length > 0 && pageIds.every((id) => picked.includes(id));
  const bulkUnit = useMutation({
    mutationFn: () => api<{ changed: number; skipped: { name: string; reason: string }[] }>("/products/bulk-unit", { method: "POST", body: { product_ids: picked, base_unit_name: unitName.trim() } }),
    onSuccess: (r) => {
      setUnitMsg(`${r.changed} product${r.changed === 1 ? "" : "s"} now counted in ${unitName.trim()}.${r.skipped.length ? ` ${r.skipped.length} skipped: ${r.skipped.map((x) => x.name).join(", ")}.` : ""}`);
      setPicked([]); setUnitName("");
      void queryClient.invalidateQueries({ queryKey: ["list", "/products"] });
    },
    onError: (e: Error) => setUnitMsg(e.message),
  });
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: (id: number) => api(`/products/${id}`, { method: "DELETE" }),
    onSuccess: () => { setDeleteError(null); void queryClient.invalidateQueries({ queryKey: ["list", "/products"] }); },
    onError: (e: Error) => setDeleteError(e.message),
  });
  const hasFilters = Boolean(search || categoryId || packaging);
  const packagingTypes = usePackagingTypes();

  const clearFilters = () => {
    setSearch("");
    setCategoryId("");
    setPackaging("");
    setPage(1);
  };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Products"
        description="Everything you buy and sell, and the ways each one is sold (e.g. Full crate, Half crate, Pack)."
        action={<div className="flex flex-wrap gap-2"><Link href="/products/history" className="inline-flex min-h-11 items-center rounded-xl border border-line bg-white px-4 text-sm font-semibold shadow-sm hover:bg-paper">Product history</Link>{canManage && <><ImportProductsButton /><Button onClick={() => setEditing("new")}>Add product</Button></>}</div>}
      />

      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-2.5 rounded-2xl border border-line bg-surface p-3 shadow-sm">
        <div className="relative min-w-52 max-w-md flex-1">
          <label htmlFor="product-search" className="sr-only">Search products</label>
          <Svg d={I.search} className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-ink-soft" />
          <input
            id="product-search"
            type="search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search name, SKU or brand"
            className={`${filterClass} w-full pl-10`}
          />
        </div>

        <div className="relative">
          <label className="sr-only" htmlFor="filter-category">Category</label>
          <select id="filter-category" value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }} className={`${filterClass} appearance-none pr-9`}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
          <Svg d={I.chevron} className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-soft" />
        </div>

        <div className="relative">
          <label className="sr-only" htmlFor="filter-packaging">Packaging</label>
          <select id="filter-packaging" value={packaging} onChange={(e) => { setPackaging(e.target.value); setPage(1); }} className={`${filterClass} appearance-none pr-9`}>
            <option value="">All packaging</option>
            {packagingTypes.options().map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
          <Svg d={I.chevron} className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-soft" />
        </div>

        {hasFilters && (
          <button onClick={clearFilters} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-[#f40009] transition hover:bg-[#ffe9ea]">
            <Svg d={I.x} /> Clear
          </button>
        )}

        {data && <span className="ml-auto pr-1 text-sm text-ink-soft">{data.total} product{data.total === 1 ? "" : "s"}</span>}
      </div>

      {canManage && (picked.length > 0 || unitMsg) && (
        <div className="mb-3 flex flex-wrap items-center gap-2.5 rounded-2xl border border-line bg-[#fff5f5] p-3 text-sm shadow-sm">
          {picked.length > 0 ? (
            <>
              <strong>{picked.length} selected.</strong>
              <label className="flex flex-wrap items-center gap-2">Count them in
                <input list="bulk-unit-names" value={unitName} onChange={(e) => setUnitName(e.target.value)} placeholder="Bottle, Plastic bottle, Can…" className={`${filterClass} w-56`} />
              </label>
              <datalist id="bulk-unit-names">{unitOptions.map((u) => <option key={u.value} value={u.label} />)}</datalist>
              <Button busy={bulkUnit.isPending} disabled={!unitName.trim()} onClick={() => { setUnitMsg(null); bulkUnit.mutate(); }}>Apply</Button>
              <button type="button" onClick={() => setPicked([])} className="font-semibold text-ink-soft hover:underline">Clear selection</button>
            </>
          ) : null}
          {unitMsg && <span className="text-ink-soft">{unitMsg}</span>}
        </div>
      )}

      {/* Table */}
      <div className="relative overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm">
        <table className="w-full min-w-[52rem] text-left text-sm">
          <thead className="border-b border-line bg-[#fff5f5] text-[11px] tracking-wider text-ink-soft uppercase">
            <tr>
              {canManage && <th scope="col" className="w-10 py-3.5 pl-4"><input type="checkbox" aria-label="Select all products on this page" checked={allPicked} onChange={() => setPicked(allPicked ? picked.filter((id) => !pageIds.includes(id)) : [...new Set([...picked, ...pageIds])])} /></th>}
              <th scope="col" className="px-5 py-3.5 font-semibold">Product</th>
              <th scope="col" className="px-4 py-3.5 font-semibold">Category</th>
              <th scope="col" className="px-4 py-3.5 font-semibold">Rebate category</th>
              <th scope="col" className="px-4 py-3.5 font-semibold">Variations</th>
              <th scope="col" className="px-4 py-3.5 text-right font-semibold">In stock</th>
              <th scope="col" className="px-4 py-3.5 font-semibold">Status</th>
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {isLoading &&
              Array.from({ length: 6 }, (_, i) => (
                <tr key={i}>
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className="size-11 animate-pulse rounded-xl bg-line" />
                      <div className="space-y-2">
                        <div className="h-3.5 w-40 animate-pulse rounded bg-line" />
                        <div className="h-3 w-28 animate-pulse rounded bg-line/70" />
                      </div>
                    </div>
                  </td>
                  {[0, 1, 2, 3, 4].map((c) => (
                    <td key={c} className="px-4 py-4"><div className="h-3.5 w-24 animate-pulse rounded bg-line" /></td>
                  ))}
                  <td />
                </tr>
              ))}

            {error && (
              <tr><td colSpan={8} className={`px-4 py-10 text-center ${ERR}`}>{(error as Error).message}</td></tr>
            )}

            {data?.data.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-16 text-center">
                  <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#ffe9ea] text-[#f40009]">
                    <Svg d={I.box} className="size-7" />
                  </span>
                  <p className="mt-4 font-semibold">No products found</p>
                  <p className="mt-1 text-sm text-ink-soft">
                    {hasFilters ? "Try a different search or clear your filters." : "Add your first product to get started."}
                  </p>
                </td>
              </tr>
            )}

            {data?.data.map((p) => (
              <tr key={p.id} className="group transition-colors hover:bg-[#fff5f5]">
                {canManage && <td className="w-10 pl-4"><input type="checkbox" aria-label={`Select ${p.name}`} checked={picked.includes(p.id)} onChange={() => setPicked(picked.includes(p.id) ? picked.filter((id) => id !== p.id) : [...picked, p.id])} /></td>}
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <ProductThumb url={p.image_url} name={p.name} fallbackClass={PACKAGING_STYLE[p.packaging] ?? PACKAGING_STYLE.other} />
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">
                        {p.name} {p.is_returnable && <Badge tone="warn">Returnable</Badge>}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-soft">
                        {[p.sku, p.brand, p.size_label].filter(Boolean).map((x, i) => (
                          <span key={i} className={i === 0 ? "font-mono" : ""}>{x}</span>
                        ))}
                        <span className="rounded-md bg-paper px-1.5 py-0.5 font-medium">{packagingTypes.label(p.packaging)}</span>
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3.5">{p.category?.name ?? <span className="text-ink-soft">–</span>}</td>
                <td className="px-4 py-3.5">
                  {p.rebate_category?.name ? (
                    <span className="inline-flex rounded-full bg-[#ffe9ea] px-2.5 py-1 text-xs font-semibold text-[#f40009]">
                      {p.rebate_category.name}
                    </span>
                  ) : (
                    <span className="text-ink-soft">Not eligible</span>
                  )}
                </td>
                <td className="px-4 py-3.5">
                  {p.is_bundle ? (
                    <div className="flex flex-wrap gap-1.5">
                      <span className="rounded-lg bg-[#f40009] px-2 py-1 text-xs font-semibold text-white">Bundle</span>
                      {(p.bundle_items ?? []).map((b) => (
                        <span key={b.id} className="rounded-lg bg-paper px-2 py-1 text-xs font-medium text-ink ring-1 ring-line">{b.quantity} {b.unit?.name} {b.product?.name}</span>
                      ))}
                    </div>
                  ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {[...p.units]
                      .filter((u) => u.is_active && !u.is_group)
                      .sort((a, b) => a.factor - b.factor)
                      .map((u) => {
                        // Struck through when that way of selling is switched off (Regular for the single item, Variation for packs).
                        const off = u.is_base ? p.sells_single === false : p.sells_variations === false;
                        return (
                          <span key={u.unit_id} title={off ? "Not being sold this way right now" : undefined}
                            className={`rounded-lg px-2 py-1 text-xs font-medium ${off ? "bg-paper text-ink-soft line-through ring-1 ring-line" : u.is_base ? "bg-ink text-white" : "bg-paper text-ink ring-1 ring-line"}`}>
                            {u.is_base ? u.unit?.name : `${u.unit?.name} ×${u.factor}`}
                          </span>
                        );
                      })}
                    {p.sells_group && (
                      <span className="rounded-lg bg-[#f40009] px-2 py-1 text-xs font-semibold text-white" title={(p.bundle_items ?? []).map((b) => `${b.quantity} ${b.unit?.name ?? ""} ${b.product?.name ?? ""}`).join(" + ")}>
                        {p.units.find((u) => u.is_group && u.is_active)?.unit?.name ?? "Group"}
                      </span>
                    )}
                  </div>
                  )}
                </td>
                <td className="px-4 py-3.5 text-right">
                  {p.is_bundle ? <p className="text-xs text-ink-soft">Uses its products&apos; stock</p> : <p className={`font-semibold tabular-nums ${(p.stock_units ?? 0) <= 0 ? "text-[#c23a3a]" : ""}`}>{(p.stock_units ?? 0).toLocaleString("en-NG")}</p>}
                  {!p.is_bundle && (p.stock_units ?? 0) > 0 && p.units.filter((u) => u.is_active && !u.is_base && !u.is_group).length > 0 && (
                    <p className="text-xs text-ink-soft">{formatQty(p.stock_units ?? 0, p.base_unit?.name ?? null, null, p.units.filter((u) => u.is_active && !u.is_base && !u.is_group && u.unit).map((u) => ({ name: u.unit!.name, factor: u.factor })))}</p>
                  )}
                  {!p.is_bundle && p.sells_group && p.group_stock !== undefined && (
                    <p className="text-xs text-ink-soft">{p.group_stock.toLocaleString("en-NG")} {(p.units.find((u) => u.is_group && u.is_active)?.unit?.name ?? "group").toLowerCase()}{p.group_stock === 1 ? "" : "s"} can be made</p>
                  )}
                </td>
                <td className="px-4 py-3.5"><StatusBadge active={p.is_active} /></td>
                <td className="px-4 py-3.5 text-right">
                  <Link href={`/products/stats?id=${p.id}`} title={`Statistics for ${p.name}`} aria-label={`View statistics for ${p.name}`}
                    className="inline-flex items-center rounded-lg border border-transparent p-1.5 align-middle text-ink-soft transition hover:border-line hover:bg-paper hover:text-[#f40009]">
                    <Svg d={I.stats} className="size-[18px]" />
                  </Link>
                  <Link href={`/products/history?id=${p.id}`} className="inline-flex items-center rounded-lg border border-transparent px-3 py-1.5 text-sm font-semibold text-ink-soft transition hover:border-line hover:bg-paper">History</Link>
                  {canManage && (
                    <button
                      onClick={() => setEditing(p)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-transparent px-3 py-1.5 text-sm font-semibold text-[#f40009] transition hover:border-[#ff3b3f]/30 hover:bg-[#ffe9ea]"
                    >
                      <Svg d={I.edit} /> Edit
                    </button>
                  )}
                  {canManage && (
                    <button
                      onClick={() => { if (window.confirm(`Delete ${p.name}? This cannot be undone. Products that have been stocked or sold cannot be deleted.`)) remove.mutate(p.id); }}
                      className="ml-1 inline-flex items-center rounded-lg border border-transparent px-3 py-1.5 text-sm font-semibold text-[#c23a3a] transition hover:border-[#c23a3a]/30 hover:bg-red-50"
                    >
                      Delete
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {deleteError && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-[#c23a3a]">{deleteError}</p>}

      {/* Pagination */}
      {data && data.last_page > 1 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-soft">
          <span>
            Page <strong className="text-ink">{data.current_page}</strong> of {data.last_page} · {data.total} total
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <Svg d={I.left} /> Previous
            </Button>
            <Button variant="secondary" disabled={page >= data.last_page} onClick={() => setPage(page + 1)}>
              Next <Svg d={I.right} />
            </Button>
          </div>
        </div>
      )}

      {editing && (
        <ProductForm
          product={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            queryClient.invalidateQueries({ queryKey: ["list", "/products"] });
            queryClient.invalidateQueries({ queryKey: ["price-rows"] });
          }}
        />
      )}
    </div>
  );
}

type Pack = { name: string; factor: string; barcode: string };

function SectionTitle({ n, title, hint }: { n: string; title: string; hint?: string }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <span className="grid size-7 place-items-center rounded-lg bg-[#ffe9ea] text-xs font-bold text-[#f40009]">{n}</span>
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint && <p className="text-xs text-ink-soft">{hint}</p>}
      </div>
    </div>
  );
}

function ProductForm({ product, onClose, onSaved }: { product: Product | null; onClose: () => void; onSaved: () => void }) {
  const isNew = product === null;
  const packagingTypes = usePackagingTypes();
  const categories = useOptions("/product-categories");
  const rebateCategories = useOptions("/rebate-categories");

  const [v, setV] = useState({
    name: product?.name ?? "",
    sku: product?.sku ?? "",
    brand: product?.brand ?? "",
    size_label: product?.size_label ?? "",
    packaging: product?.packaging ?? "other",
    category_id: String(product?.category_id ?? ""),
    rebate_category_id: String(product?.rebate_category_id ?? ""),
    base_unit_name: product?.base_unit?.name ?? "",
    barcode: product?.units.find((u) => u.is_base)?.barcode ?? "",
    units_per_case: String(product?.units_per_case ?? ""),
    is_returnable: product?.is_returnable ?? false,
    tracks_expiry: product?.tracks_expiry ?? false,
    expiry_alert_days: String(product?.expiry_alert_days ?? ""),
    bottle_container_id: String(product?.bottle_container_id ?? ""),
    crate_container_id: String(product?.crate_container_id ?? ""),
    is_active: product?.is_active ?? true,
  });
  const [packs] = useState<Pack[]>(
    (product?.units ?? [])
      .filter((u) => !u.is_base && u.is_active && !u.is_group)
      .map((u) => ({ name: u.unit?.name ?? "", factor: String(u.factor), barcode: u.barcode ?? "" })),
  );
  // Regular = sold one way; with variations = several pack sizes, one of them the smallest (stock is counted in it).
  // Sold up to three ways, each on or off: Regular (single item), Variation (sizes/packs), Group (a mix of products sold as one).
  // An older bundle product only ever sells as its bundle.
  const legacyBundle = !!product?.is_bundle;
  const [modes, setModes] = useState<ProductModes>(legacyBundle
    ? { single: false, variations: false, group: true }
    : { single: product?.sells_single ?? true, variations: product?.sells_variations ?? packs.length > 0, group: product?.sells_group ?? false });
  const [variationTypeId, setVariationTypeId] = useState(String(product?.variation_type_id ?? ""));
  const variationTypes = useVariationTypes();
  const [groupName, setGroupName] = useState(product?.units.find((u) => u.is_group && u.is_active)?.unit?.name ?? "Group");
  const [bundle, setBundle] = useState<BundleRow[]>(() => (product?.bundle_items ?? []).map((b) => ({
    product_id: b.product_id, name: b.product?.name ?? "", unit_id: b.unit_id, quantity: String(b.quantity),
    units: ((b.product as Product | undefined)?.units ?? []).filter((u) => u.is_active).sort((x, y) => x.factor - y.factor).map((u) => ({ unit_id: u.unit_id, name: u.unit?.name ?? "", factor: u.factor }))
      .concat((b.product as Product | undefined)?.units?.some((u) => u.unit_id === b.unit_id) ? [] : [{ unit_id: b.unit_id, name: b.unit?.name ?? "", factor: 1 }]),
  })));
  // Each variation with its quantity: as typed, or (older products) how many of the smallest it holds.
  const [rows, setRows] = useState<VariationRow[]>(() => {
    if (!product) return [];
    const active = product.units.filter((u) => u.is_active && !u.is_group).sort((a, b) => a.factor - b.factor);
    const single = active.length <= 1;
    return active.map((u) => ({ name: u.unit?.name ?? "", qty: u.quantity ? String(u.quantity) : single ? "" : String(u.factor), barcode: u.barcode ?? "" }));
  });
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  // undefined = unchanged, string = new picture (data URL), null = remove
  const [picture, setPicture] = useState<string | null | undefined>(undefined);
  const [pictureError, setPictureError] = useState<string | null>(null);

  const choosePicture = async (file?: File) => {
    if (!file) return;
    setPictureError(null);
    try {
      setPicture(await shrinkImage(file));
    } catch (e) {
      setPictureError((e as Error).message);
    }
  };

  const current = useProductImage(product?.image_url);
  const shownPicture = picture === undefined ? current : picture;

  const set = <K extends keyof typeof v>(key: K, value: (typeof v)[K]) => setV((s) => ({ ...s, [key]: value }));
  const text = (key: "name" | "sku" | "brand" | "size_label" | "barcode" | "units_per_case") => (e: React.ChangeEvent<HTMLInputElement>) => set(key, e.target.value);

  const containerTypes = useQuery({ queryKey: ["container-types"], queryFn: () => api<{ data: { id: number; name: string; kind: string }[] }>("/container-types") });
  const ofKind = (k: string) => (containerTypes.data?.data ?? []).filter((c) => c.kind === k).map((c) => ({ value: c.id, label: c.name }));

  const plan = planVariations(rows);
  const baseRow = plan.base;
  // A regular product has no unit to choose: it keeps the one it has, or a new one is named after its packaging.
  const regularUnit = v.base_unit_name.trim() || packagingTypes.byCode(v.packaging)?.usual_unit || "Piece";
  // Variations kept on the product even while Variation is switched off, so switching it back on brings them back.
  const useRows = !legacyBundle && rows.some((r) => r.name.trim());
  const baseName = (legacyBundle ? (product?.base_unit?.name ?? "Bundle") : useRows ? baseRow?.name ?? "" : regularUnit).trim();
  const noMode = !modes.single && !modes.variations && !modes.group;
  const formBlocker = noMode ? "Choose at least one way to sell it: Regular, Variation or Group."
    : modes.variations && !useRows ? "Add the variations it is sold in, or switch Variation off."
    : useRows && plan.error ? plan.error
    : modes.group && (bundle.length === 0 || bundle.some((b) => !(Number(b.quantity) > 0))) ? "Add the products that go in the group, with how many of each."
    : !baseName ? "Name the product's single item." : null;

  // Choosing a variation type fills in its sub-variations with their usual quantities (barcodes already typed are kept).
  const chooseType = (id: string, given?: VariationType) => {
    setVariationTypeId(id);
    const t = given ?? (variationTypes.data ?? []).find((x) => String(x.id) === id);
    if (!t) return;
    setRows(t.items.map((i) => {
      const had = rows.find((r) => r.name.toLowerCase() === i.name.toLowerCase());
      return { name: i.name, qty: had?.qty || (i.quantity ? String(i.quantity) : ""), barcode: had?.barcode ?? "" };
    }));
    setModes((m) => ({ ...m, variations: true }));
  };

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {
        name: v.name,
        sku: v.sku,
        brand: v.brand || null,
        size_label: v.size_label || null,
        packaging: v.packaging,
        category_id: Number(v.category_id),
        rebate_category_id: v.rebate_category_id ? Number(v.rebate_category_id) : null,
        barcode: (useRows ? baseRow?.barcode : v.barcode) || null,
        units_per_case: v.units_per_case ? Number(v.units_per_case) : null,
        is_returnable: !legacyBundle && v.is_returnable,
        tracks_expiry: !legacyBundle && v.tracks_expiry,
        expiry_alert_days: v.tracks_expiry && v.expiry_alert_days ? Number(v.expiry_alert_days) : null,
        bottle_container_id: v.is_returnable && v.bottle_container_id ? Number(v.bottle_container_id) : null,
        crate_container_id: v.is_returnable && v.crate_container_id ? Number(v.crate_container_id) : null,
        is_active: v.is_active,
        ...(legacyBundle ? {
          bundle_items: bundle.map((b) => ({ product_id: b.product_id, unit_id: b.unit_id, quantity: Number(b.quantity) })),
          units: [],
        } : {
          sells_single: modes.single, sells_variations: modes.variations, sells_group: modes.group,
          variation_type_id: variationTypeId ? Number(variationTypeId) : null,
          ...(modes.group || bundle.length > 0 ? {
            group_name: groupName.trim() || "Group",
            bundle_items: bundle.map((b) => ({ product_id: b.product_id, unit_id: b.unit_id, quantity: Number(b.quantity) })),
          } : {}),
          ...(useRows ? { base_quantity: plan.baseQty } : {}),
          units: useRows ? plan.others : [],
        }),
      };
      if (isNew || baseName.toLowerCase() !== (product.base_unit?.name ?? "").toLowerCase()) body.base_unit_name = baseName;

      return (isNew ? api<Product>("/products", { method: "POST", body }) : api<Product>(`/products/${product.id}`, { method: "PUT", body })).then(async (saved) => {
        const id = saved.id ?? product?.id;
        if (picture) await api(`/products/${id}/image`, { method: "POST", body: { image: picture } });
        else if (picture === null && product?.image_url) await api(`/products/${id}/image`, { method: "DELETE" });
        return saved;
      });
    },
    onSuccess: onSaved,
    onError: (e: Error) => {
      setFormError(e.message);
      setErrors(e instanceof ApiError ? (e.errors ?? {}) : {});
    },
  });

  const toggleRow =
    "flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-white p-3.5 text-sm transition hover:border-[#ff3b3f]/40 hover:bg-[#fff5f5] has-[:checked]:border-[#ff3b3f]/50 has-[:checked]:bg-[#fff1f1]";

  return (
    <Modal title={isNew ? "Add product" : `Edit ${product.name}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); setErrors({}); setFormError(null); save.mutate(); }} className="space-y-6">
        <ProductModeToggles value={modes} onChange={(m) => {
          // Switching Variation on with nothing typed yet starts from the single item.
          if (m.variations && !modes.variations && rows.length === 0 && v.base_unit_name.trim()) setRows([{ name: v.base_unit_name.trim(), qty: "", barcode: v.barcode }]);
          setModes(m);
        }} legacyBundle={legacyBundle} error={errors.sells_single?.[0]} />

        {/* 1 — Basics */}
        <section>
          <SectionTitle n="1" title="Product details" hint="How this product is named and identified." />
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              {shownPicture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shownPicture} alt="" className="size-20 shrink-0 rounded-2xl bg-white object-cover ring-1 ring-line" />
              ) : (
                <span className="grid size-20 shrink-0 place-items-center rounded-2xl border border-dashed border-line bg-paper text-xs text-ink-soft">No picture</span>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-line bg-white px-3 text-sm font-semibold transition hover:bg-[#fff5f5]">
                    {shownPicture ? "Change picture" : "Add picture"}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { void choosePicture(e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                  {shownPicture && (
                    <button type="button" onClick={() => setPicture(null)} className={`min-h-10 rounded-lg px-3 text-sm font-semibold ${ERR} transition hover:bg-red-50`}>
                      Remove
                    </button>
                  )}
                </div>
                <p className="mt-1 text-xs text-ink-soft">JPEG, PNG or WebP. Resized automatically.</p>
                {(pictureError || errors.image?.[0]) && <p role="alert" className={`mt-1 text-xs ${ERR}`}>{pictureError ?? errors.image?.[0]}</p>}
              </div>
            </div>
            <Field label="Product name" value={v.name} onChange={text("name")} error={errors.name?.[0]} required />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="SKU" value={v.sku} onChange={text("sku")} error={errors.sku?.[0]} hint="Your own unique code." required />
              <Field label="Brand" value={v.brand} onChange={text("brand")} error={errors.brand?.[0]} />
              <Field label="Size" value={v.size_label} onChange={text("size_label")} placeholder="50cl" error={errors.size_label?.[0]} />
              <SelectField
                label="Packaging"
                value={v.packaging}
                onChange={(x) => setV((s) => ({ ...s, packaging: x, is_returnable: packagingTypes.byCode(x)?.is_returnable ? true : s.is_returnable }))}
                options={packagingTypes.options(v.packaging)}
                error={errors.packaging?.[0]}
              />
            </div>
          </div>
        </section>

        {/* 2 — Classification */}
        <section>
          <SectionTitle n="2" title="Classification" />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="Category" value={v.category_id} onChange={(x) => set("category_id", x)}
              options={[{ value: "", label: "Select a category" }, ...categories]} error={errors.category_id?.[0]} required />
            <SelectField label="Rebate category" value={v.rebate_category_id} onChange={(x) => set("rebate_category_id", x)}
              options={[{ value: "", label: "Not rebate-eligible" }, ...rebateCategories]} error={errors.rebate_category_id?.[0]}
              hint="Which Coca-Cola volume group this counts toward." />
          </div>
        </section>

        {/* 3 — How it is sold */}
        {modes.variations && !legacyBundle && (
          <>
            <SelectField label="Variation type" value={variationTypeId} onChange={chooseType} error={errors.variation_type_id?.[0]}
              options={[{ value: "", label: variationTypes.isLoading ? "Loading…" : "None: pick variations below" }, ...(variationTypes.data ?? []).filter((t) => t.is_active || String(t.id) === variationTypeId).map((t) => ({ value: t.id, label: `${t.name} (${t.items.map((i) => i.name).join(", ")})` }))]}
              hint="Fills in the type's sub-variations with their usual quantities. Add or edit types on the Variations page." />
            <VariationsBox rows={rows} onChange={setRows} errors={errors} baseError={errors.base_unit_id?.[0] ?? errors.base_unit_name?.[0]}
              only={(variationTypes.data ?? []).find((t) => String(t.id) === variationTypeId)?.items.map((i) => i.name)}
              onNewType={(t) => chooseType(String(t.id), t)} />
          </>
        )}
        {modes.group && (
          <section className="space-y-3">
            {!legacyBundle && (
              <Field label="Group name" value={groupName} onChange={(e) => setGroupName(e.target.value)} error={errors.group_name?.[0]} placeholder="Group"
                hint="What it is called when sold, e.g. Group, Party pack, Mixed crate. Set its price in your price list." />
            )}
            <BundleBox rows={bundle} onChange={setBundle} errors={errors} bundleId={product?.id} allowSelf={!legacyBundle} title={legacyBundle ? "Select products" : "Products in the group"} />
            {!legacyBundle && isNew && <p className="text-xs text-ink-soft">To put this product itself in its group, save it first, then edit it and add it.</p>}
          </section>
        )}
        {!useRows && !legacyBundle && <Field label="Barcode" value={v.barcode} onChange={text("barcode")} error={errors.barcode?.[0]} />}



        {/* 4 — Options */}
        <section>
          <SectionTitle n="4" title="Options" />
          <div className="grid gap-3 sm:grid-cols-2">
            {!legacyBundle && (
              <>
            <label className={toggleRow}>
              <input type="checkbox" className="mt-0.5 size-4 accent-[#f40009]" checked={v.is_returnable} onChange={(e) => set("is_returnable", e.target.checked)} />
              <span>
                <span className="block font-semibold">Returnable</span>
                <span className="text-xs text-ink-soft">Bottles and crates come back.</span>
              </span>
            </label>
            <label className={toggleRow}>
              <input type="checkbox" className="mt-0.5 size-4 accent-[#f40009]" checked={v.tracks_expiry} onChange={(e) => set("tracks_expiry", e.target.checked)} />
              <span>
                <span className="block font-semibold">Track expiry dates</span>
                <span className="text-xs text-ink-soft">Record an expiry date on each delivery. Oldest stock sells first and expired stock is blocked from sale.</span>
              </span>
            </label>
            {v.tracks_expiry && (
              <label className="text-sm font-medium">
                Warn me this many days before expiry
                <input inputMode="numeric" value={v.expiry_alert_days} onChange={(e) => set("expiry_alert_days", e.target.value.replace(/[^\d]/g, ""))} placeholder="30" className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm font-normal" />
              </label>
            )}
              </>
            )}
            <label className={toggleRow}>
              <input type="checkbox" className="mt-0.5 size-4 accent-[#f40009]" checked={v.is_active} onChange={(e) => set("is_active", e.target.checked)} />
              <span>
                <span className="block font-semibold">Product is active</span>
                <span className="text-xs text-ink-soft">Available to buy and sell.</span>
              </span>
            </label>
          </div>
        </section>

        {!legacyBundle && v.is_returnable && (
          <section className="rounded-2xl border border-line bg-[#fffafa] p-4">
            <SectionTitle n="5" title="Bottles and crates" hint="Which containers go out with this product, so deposits and empties can be tracked. Add container types under Stock › Crates & bottles." />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField label="Bottle" value={v.bottle_container_id} onChange={(x) => set("bottle_container_id", x)} options={[{ value: "", label: "Not tracked" }, ...ofKind("bottle")]} error={errors.bottle_container_id?.[0]} />
              <SelectField label="Crate" value={v.crate_container_id} onChange={(x) => set("crate_container_id", x)} options={[{ value: "", label: "Not tracked" }, ...ofKind("crate")]} error={errors.crate_container_id?.[0]}
                hint="Counted once for each full crate sold." />
            </div>
          </section>
        )}

        {formError && !Object.keys(errors).length && (
          <p role="alert" className={`rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm ${ERR}`}>{formError}</p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
          {formBlocker && <p className="mr-auto text-xs text-ink-soft">{formBlocker}</p>}
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" busy={save.isPending} disabled={!!formBlocker} title={formBlocker ?? undefined}>{isNew ? "Add product" : "Save changes"}</Button>
        </div>
      </form>
    </Modal>
  );
}
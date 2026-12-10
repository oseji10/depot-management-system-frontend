"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BundleBox, NewVariationTypeButton, ProductTypeCards, VariationsBox, planVariations, type BundleRow, type ProductModes, type VariationRow } from "../../../components/product-variations";
import { useVariationTypes } from "../../../components/variation-types";
import Link from "next/link";
import { useDeferredValue, useEffect, useRef, useState, type ReactNode } from "react";
import { ImportProductsButton } from "../../../components/import-buttons";
import { ProductThumb, shrinkImage, useProductImage } from "../../../components/product-image";
import { Badge, Button, Field, Modal, MoneyField, PageHeader, SelectField, StatusBadge } from "../../../components/ui";
import { formatKobo, formatNaira } from "../../../lib/format";
import { downloadTemplate } from "../../../lib/spreadsheet";
import { useSession } from "../../../hooks/session";
import { usePackagingTypes } from "../../../hooks/packaging";
import { useOptions } from "../../../hooks/options";
import { ApiError, api } from "../../../lib/api";
import { formatQty, isPieceName, unitLabel } from "../../../lib/units";
import type { Paginated, Product, VariationType } from "../../../lib/types";

// Colour-coded avatar per packaging type
const PACKAGING_STYLE: Record<string, string> = {
  rgb: "bg-[#ffe9ea] text-[#f40009] ring-[#ff3b3f]/20",
  pet: "bg-sky-50 text-sky-700 ring-sky-200",
  can: "bg-amber-50 text-amber-700 ring-amber-200",
  other: "bg-slate-100 text-slate-600 ring-slate-200",
};

const ERR = "text-[#c23a3a]";

/** A product is one of these: sold as its single item, in its sizes/packs, or as a mix of products sold as one. */
type Kind = "regular" | "variation" | "group";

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

type ProductSummary = {
  retail_value: number; inventory_value: number; units_sold: number; out_of_stock: number; products: number;
  in_stock?: number; in_stock_without_price?: number; in_stock_without_cost?: number;
  /** Each product in stock and what it adds to the two values (kobo), biggest first. */
  breakdown?: { id: number; name: string; stock: string; retail: number; inventory: number; has_price: boolean; has_cost: boolean }[];
};

/** ₦217.73m / ₦21.4k: short enough for a card at any width; the exact figure is shown under it. */
const shortNaira = (kobo: number) => {
  const n = kobo / 100;
  const abs = Math.abs(n);
  const [v, unit] = abs >= 1e9 ? [n / 1e9, "bn"] : abs >= 1e6 ? [n / 1e6, "m"] : abs >= 1e3 ? [n / 1e3, "k"] : [n, ""];
  return `₦${v.toLocaleString("en-NG", { maximumFractionDigits: unit ? 2 : 0 })}${unit}`;
};

const CARD_TONE = {
  red: "from-[#fff1f1] to-white text-[#c40008] ring-[#ffd6d8]",
  blue: "from-[#eef4ff] to-white text-[#244a8f] ring-[#d6e2fb]",
  amber: "from-[#fff7e8] to-white text-[#8a5a00] ring-[#f6e2b8]",
  rose: "from-[#fdf0f3] to-white text-[#a3243f] ring-[#f5d3dc]",
} as const;

/** A figure at the top of the Products page. Clickable when it can explain itself. */
function SummaryCard({ label, value, exact, note, tone, onClick }: { label: string; value: string; exact?: string; note?: ReactNode; tone: keyof typeof CARD_TONE; onClick?: () => void }) {
  const body = (
    <>
      <p className="text-[11px] font-semibold tracking-wider text-ink-soft uppercase">{label}</p>
      <p className={`mt-1.5 truncate text-2xl leading-tight font-bold tracking-tight tabular-nums sm:text-[1.7rem] ${CARD_TONE[tone].split(" ").find((c) => c.startsWith("text-"))}`} title={exact ?? value}>{value}</p>
      {exact && <p className="truncate text-xs font-medium text-ink tabular-nums" title={exact}>{exact}</p>}
      {note && <p className="mt-1 text-xs leading-snug text-ink-soft">{note}</p>}
      {onClick && <p className="mt-2 text-xs font-semibold text-[#f40009]">See how it adds up →</p>}
    </>
  );
  const cls = `min-w-0 rounded-2xl bg-gradient-to-b p-4 text-left ring-1 shadow-sm transition ${CARD_TONE[tone]}`;
  return onClick
    ? <button type="button" onClick={onClick} className={`${cls} hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-[#f40009]`}>{body}</button>
    : <div className={cls}>{body}</div>;
}

/** Every product in stock with what it adds to the retail and inventory values, so the totals can be checked. */
function ValueBreakdown({ data, onClose }: { data: ProductSummary; onClose: () => void }) {
  const rows = data.breakdown ?? [];
  return (
    <Modal title="How the stock values add up" onClose={onClose} wide>
      <p className="mb-3 text-sm text-ink-soft">
        Each product in stock: what it would sell for at today&apos;s selling price, and what it cost (its average cost from deliveries, or the cost price on the product).
        {(data.in_stock_without_price ?? 0) > 0 && <> <strong className="text-amber-800">{data.in_stock_without_price} with no selling price</strong> add nothing to the retail value.</>}
        {(data.in_stock_without_cost ?? 0) > 0 && <> <strong className="text-amber-800">{data.in_stock_without_cost} with no cost</strong> add nothing to the inventory value.</>}
      </p>
      <div className="overflow-x-auto rounded-2xl border border-line">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead className="bg-[#fff5f5] text-[11px] tracking-wider text-ink-soft uppercase">
            <tr><th className="px-3 py-2 font-medium">Product</th><th className="px-3 py-2 text-right font-medium">In stock</th><th className="px-3 py-2 text-right font-medium">Retail value</th><th className="px-3 py-2 text-right font-medium">Inventory value</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2 font-medium">{r.name}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap">{r.stock}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{r.has_price ? formatKobo(r.retail) : <span className="text-amber-800">No price</span>}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{r.has_cost ? formatKobo(r.inventory) : <span className="text-amber-800">No cost</span>}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-line bg-paper font-semibold">
            <tr><td className="px-3 py-2">Total ({rows.length} products)</td><td /><td className="px-3 py-2 text-right tabular-nums">{formatKobo(data.retail_value)}</td><td className="px-3 py-2 text-right tabular-nums">{formatKobo(data.inventory_value)}</td></tr>
          </tfoot>
        </table>
      </div>
    </Modal>
  );
}

const kindOf = (p: Product) => p.is_bundle ? "group" : p.kind ?? (p.sells_group && !p.sells_single ? "group" : p.sells_variations ? "variation" : "regular");

/** The ways a product is actually sold right now: its single item and/or its variations, never ones it no longer uses. */
function sellableUnits(p: Product) {
  const kind = kindOf(p);
  return p.units.filter((u) => u.is_active && !u.is_group && u.unit)
    .filter((u) => kind === "group" ? false : kind === "regular" ? u.is_base : u.is_base ? p.sells_single !== false : true)
    .sort((a, b) => a.factor - b.factor);
}
/** What a Regular product is really sold in: its single item, or its pack when it is counted in pieces. */
function regularSoldUnit(p: Product) {
  const base = p.units.find((u) => u.is_base);
  if (p.sells_single !== false || !isPieceName(base?.unit?.name)) return base;
  return p.units.filter((u) => u.is_active && !u.is_base && !u.is_group).sort((a, b) => b.factor - a.factor)[0] ?? base;
}

/** The variations shown in the table: none for a Regular product (its single item, e.g. Pcs, is not a variation). */
const variationChips = (p: Product) => (kindOf(p) === "variation" ? sellableUnits(p) : []);
/** Stock in the ways it is sold, e.g. "20 Larges" or "60 Bottles", never as a count of pieces. */
// Variation names only for a product with variations; a Regular product shows a plain number.
const stockText = (p: Product) => formatQty(p.stock_units ?? 0, kindOf(p) === "regular" ? null : p.base_unit?.name ?? null, null, packsOf(p).map((u) => ({ name: kindOf(p) === "regular" ? "" : u.unit!.name, factor: u.factor })));
/** Bigger packs used to write stock as "1 Crate + 6 Bottles": only for Variation products. */
const packsOf = (p: Product) => {
  const packs = p.units.filter((u) => !u.is_base && !u.is_group && u.unit);
  if (kindOf(p) === "variation") return packs.filter((u) => u.is_active);
  // A Regular product counted in pieces is written in the pack it came in (e.g. 20 Bigs), never as pieces.
  if (!isPieceName(p.base_unit?.name)) return [];
  const live = packs.filter((u) => u.is_active);
  return live.length ? live : [...packs].sort((a, b) => b.factor - a.factor).slice(0, 1);
};

/** "₦1,000.00 - ₦6,000.00" across the ways it is sold, from the standard price list. */
function priceRange(p: Product): string | null {
  const sold = [...(kindOf(p) === "regular" ? [regularSoldUnit(p)].filter((u): u is NonNullable<typeof u> => !!u) : sellableUnits(p)), ...p.units.filter((u) => u.is_group && u.is_active && (p.sells_group || p.is_bundle))];
  const prices = sold.map((u) => u.price).filter((x): x is number => x !== null && x !== undefined).map(Number);
  if (p.is_bundle && prices.length === 0) {
    const base = p.units.find((u) => u.is_base);
    if (base?.price !== null && base?.price !== undefined) prices.push(Number(base.price));
  }
  if (prices.length === 0) return null;
  const lo = Math.min(...prices), hi = Math.max(...prices);
  return lo === hi ? formatNaira(lo) : `${formatNaira(lo)} - ${formatNaira(hi)}`;
}

/** "₦900.00 - ₦5,600.00": the cost prices of the ways it is sold (only sent to people who may see prices). */
function costRange(p: Product): string | null {
  const sold = [...(kindOf(p) === "regular" ? [regularSoldUnit(p)].filter((u): u is NonNullable<typeof u> => !!u) : sellableUnits(p)), ...p.units.filter((u) => u.is_group && u.is_active && (p.sells_group || p.is_bundle))];
  const costs = sold.map((u) => u.cost_price).filter((x): x is number => x !== null && x !== undefined).map(Number);
  if (costs.length === 0) return null;
  const lo = Math.min(...costs), hi = Math.max(...costs);
  return lo === hi ? formatNaira(lo) : `${formatNaira(lo)} - ${formatNaira(hi)}`;
}

/** A small button that opens a list of links/actions; closes on outside click or Escape. */
function Menu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-white px-4 text-sm font-semibold shadow-sm hover:bg-paper">
        {label} <Svg d={I.chevron} className="size-4 text-ink-soft" />
      </button>
      {open && (
        <div role="menu" onClick={() => setOpen(false)} className="absolute right-0 z-30 mt-2 w-64 overflow-hidden rounded-xl border border-line bg-white py-1 shadow-lg">
          {children}
        </div>
      )}
    </div>
  );
}
const menuItem = "block w-full px-4 py-2.5 text-left text-sm hover:bg-paper";
function MenuLink({ href, title, text }: { href: string; title: string; text?: string }) {
  return <Link role="menuitem" href={href} className={menuItem}><span className="font-semibold">{title}</span>{text && <span className="block text-xs text-ink-soft">{text}</span>}</Link>;
}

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
  const summary = useQuery({ queryKey: ["products-summary"], queryFn: () => api<ProductSummary>("/products/summary") });
  const [showValues, setShowValues] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportProducts = async () => {
    setExporting(true);
    try {
      const all: Product[] = [];
      for (let pg = 1; pg <= 50; pg++) {
        const r = await api<Paginated<Product>>(`/products?page=${pg}&per_page=100`);
        all.push(...r.data);
        if (pg >= r.last_page) break;
      }
      const withCost = s.can("pricing.view");
      await downloadTemplate("products.xlsx", ["Name", "SKU", "Brand", "Category", "Sold as", "Variations", ...(withCost ? ["Cost price"] : []), withCost ? "Selling price" : "Price", "In stock", "Status"],
        all.map((p) => [p.name, p.sku ?? "", p.brand ?? "", p.category?.name ?? "",
          kindOf(p) === "group" ? "Group" : kindOf(p) === "variation" ? "Variation" : "Regular",
          variationChips(p).map((u) => `${u.unit!.name}${u.is_base ? "" : ` x${u.factor}`}`).join(", "),
          ...(withCost ? [costRange(p) ?? ""] : []), priceRange(p) ?? "", p.is_bundle ? "" : stockText(p), p.is_active ? "Active" : "Inactive"]));
    } finally { setExporting(false); }
  };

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
  const canCost = s.can("pricing.view");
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
        action={<div className="flex flex-wrap gap-2">
          <Menu label="History">
            <MenuLink href="/products/history" title="Product history" text="Track changes to every item" />
            {s.can("pricing.view") && <MenuLink href="/products/price-history" title="Price history" text="Track price changes" />}
          </Menu>
          <Menu label="Actions">
            <button type="button" role="menuitem" className={menuItem} disabled={exporting} onClick={() => void exportProducts()}>
              <span className="font-semibold">{exporting ? "Exporting…" : "Export"}</span><span className="block text-xs text-ink-soft">Download every product as a spreadsheet</span>
            </button>
            {s.can("audit.view") && <MenuLink href="/imports" title="Import history" text="Past bulk uploads" />}
            {s.can("pricing.view") && <MenuLink href="/price-lists" title="Price lists" text="Wholesale, retail and other lists" />}
          </Menu>
          {canManage && <><ImportProductsButton /><Button onClick={() => setEditing("new")}>Add product</Button></>}
        </div>}
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryCard tone="red" label="Retail value" value={summary.data ? shortNaira(summary.data.retail_value) : "…"} exact={summary.data ? formatKobo(summary.data.retail_value) : undefined}
          note={summary.data && (summary.data.in_stock_without_price ?? 0) > 0 ? <>Stock at selling price · <span className="text-amber-800">{summary.data.in_stock_without_price} unpriced</span></> : "Stock on hand at selling price"}
          onClick={summary.data?.breakdown ? () => setShowValues(true) : undefined} />
        <SummaryCard tone="blue" label="Inventory value" value={summary.data ? shortNaira(summary.data.inventory_value) : "…"} exact={summary.data ? formatKobo(summary.data.inventory_value) : undefined}
          note={summary.data && (summary.data.in_stock_without_cost ?? 0) > 0 ? <>Stock at cost · <span className="text-amber-800">{summary.data.in_stock_without_cost} without a cost</span></> : "Stock on hand at cost"}
          onClick={summary.data?.breakdown ? () => setShowValues(true) : undefined} />
        <SummaryCard tone="amber" label="Products sold" value={summary.data ? summary.data.units_sold.toLocaleString("en-NG") : "…"} note="All time, counted the way they were sold" />
        <SummaryCard tone="rose" label="Out of stock" value={summary.data ? summary.data.out_of_stock.toLocaleString("en-NG") : "…"} note={summary.data ? `of ${summary.data.products.toLocaleString("en-NG")} active products` : undefined} />
      </div>
      {showValues && summary.data && <ValueBreakdown data={summary.data} onClose={() => setShowValues(false)} />}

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
              <datalist id="bulk-unit-names">{unitOptions.filter((u) => !isPieceName(u.label)).map((u) => <option key={u.value} value={u.label} />)}</datalist>
              <Button busy={bulkUnit.isPending} disabled={!unitName.trim()} onClick={() => { setUnitMsg(null); bulkUnit.mutate(); }}>Apply</Button>
              <button type="button" onClick={() => setPicked([])} className="font-semibold text-ink-soft hover:underline">Clear selection</button>
            </>
          ) : null}
          {unitMsg && <span className="text-ink-soft">{unitMsg}</span>}
        </div>
      )}

      {/* Table */}
      <div className="relative overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm">
        <table className={`w-full ${canCost ? "min-w-[66rem]" : "min-w-[58rem]"} text-left text-sm`}>
          <thead className="border-b border-line bg-[#fff5f5] text-[11px] tracking-wider text-ink-soft uppercase">
            <tr>
              {canManage && <th scope="col" className="w-10 py-3.5 pl-4"><input type="checkbox" aria-label="Select all products on this page" checked={allPicked} onChange={() => setPicked(allPicked ? picked.filter((id) => !pageIds.includes(id)) : [...new Set([...picked, ...pageIds])])} /></th>}
              <th scope="col" className="px-5 py-3.5 font-semibold">Product</th>
              <th scope="col" className="px-4 py-3.5 font-semibold">Category</th>
              <th scope="col" className="px-4 py-3.5 font-semibold">Rebate category</th>
              <th scope="col" className="px-4 py-3.5 font-semibold">Variations</th>
              {canCost && <th scope="col" className="px-4 py-3.5 font-semibold">Cost price</th>}
              <th scope="col" className="px-4 py-3.5 font-semibold">{canCost ? "Selling price" : "Price"}</th>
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
                  {(canCost ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4, 5]).map((c) => (
                    <td key={c} className="px-4 py-4"><div className="h-3.5 w-24 animate-pulse rounded bg-line" /></td>
                  ))}
                  <td />
                </tr>
              ))}

            {error && (
              <tr><td colSpan={canCost ? 10 : 9} className={`px-4 py-10 text-center ${ERR}`}>{(error as Error).message}</td></tr>
            )}

            {data?.data.length === 0 && (
              <tr>
                <td colSpan={canCost ? 10 : 9} className="px-4 py-16 text-center">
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
                        <span key={b.id} className="rounded-lg bg-paper px-2 py-1 text-xs font-medium text-ink ring-1 ring-line">{b.quantity} {unitLabel(b.unit?.name)} {b.product?.name}</span>
                      ))}
                    </div>
                  ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {/* Only the ways it is sold now: a removed variation, or the counting unit it no longer sells, is not shown. */}
                    {variationChips(p).length === 0 && kindOf(p) !== "group" && <span className="text-ink-soft">–</span>}
                    {variationChips(p).map((u) => (
                      <span key={u.unit_id} className="rounded-lg bg-paper px-2 py-1 text-xs font-medium text-ink ring-1 ring-line">
                        {u.unit?.name}
                      </span>
                    ))}
                    {kindOf(p) === "group" && (
                      <span className="rounded-lg bg-[#f40009] px-2 py-1 text-xs font-semibold text-white" title={(p.bundle_items ?? []).map((b) => `${b.quantity} ${unitLabel(b.unit?.name)} ${b.product?.name ?? ""}`.replace(/\s+/g, " ")).join(" + ")}>
                        {p.units.find((u) => u.is_group && u.is_active)?.unit?.name ?? "Group"}
                      </span>
                    )}
                  </div>
                  )}
                </td>
                {canCost && <td className="px-4 py-3.5 whitespace-nowrap tabular-nums">{costRange(p) ?? <span className="text-ink-soft">Not set</span>}</td>}
                <td className="px-4 py-3.5 whitespace-nowrap tabular-nums">{priceRange(p) ?? <span className="text-ink-soft">No price</span>}</td>
                <td className="px-4 py-3.5 text-right">
                  {p.is_bundle ? <p className="text-xs text-ink-soft">Uses its products&apos; stock</p> : <p className={`font-semibold tabular-nums ${(p.stock_units ?? 0) <= 0 ? "text-[#c23a3a]" : ""}`}>{stockText(p)}</p>}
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
            queryClient.invalidateQueries({ queryKey: ["products-summary"] });
            queryClient.invalidateQueries({ queryKey: ["price-history"] });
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
  // Cost prices are only shown to (and set by) people who may see prices.
  const canCost = useSession().can("pricing.view");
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
  // A product is ONE of: Regular (sold as its single item), Variation (sold in its sizes or packs) or Group (a mix of
  // products sold as one item). An older bundle product is a Group.
  const legacyBundle = !!product?.is_bundle;
  const [kind, setKind] = useState<Kind>(legacyBundle ? "group" : product?.kind ?? (packs.length > 0 ? "variation" : "regular"));
  const modes: ProductModes = { single: kind !== "group", variations: kind === "variation", group: kind === "group" };
  // Selling prices (standard price list), by the name it is sold as. Starts from the prices already set.
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries((product?.units ?? [])
    .filter((u) => u.is_active && u.unit && u.price !== null && u.price !== undefined).map((u) => [u.unit!.name.toLowerCase(), String(u.price)])));
  const priceOf = (name: string) => prices[name.trim().toLowerCase()] ?? "";
  const setPrice = (name: string, value: string) => setPrices((cur) => ({ ...cur, [name.trim().toLowerCase()]: value }));
  // Cost prices (what the depot pays for one), by the name it is sold as. Starts from the cost prices already set.
  const [costs, setCosts] = useState<Record<string, string>>(() => Object.fromEntries((product?.units ?? [])
    .filter((u) => u.is_active && u.unit && u.cost_price !== null && u.cost_price !== undefined).map((u) => [u.unit!.name.toLowerCase(), String(u.cost_price)])));
  const costOf = (name: string) => costs[name.trim().toLowerCase()] ?? "";
  const setCost = (name: string, value: string) => setCosts((cur) => ({ ...cur, [name.trim().toLowerCase()]: value }));
  const amount = (x: string) => (x.trim() === "" ? null : Number(x.replace(/,/g, "")));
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
    // Only a Variation product has variations. Its single item is left out when it is just the hidden unit stock is
    // counted in (e.g. Pcs from a bulk upload), so it never shows up as a variation nobody created.
    if (!product || kindOf(product) !== "variation") return [];
    const active = product.units.filter((u) => u.is_active && !u.is_group && !(u.is_base && product.sells_single === false)).sort((a, b) => a.factor - b.factor);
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
  const regularUnit = v.base_unit_name.trim() || packagingTypes.byCode(v.packaging)?.usual_unit || "Unit";
  // Variations kept on the product even while Variation is switched off, so switching it back on brings them back.
  const useRows = !legacyBundle && kind === "variation" && rows.some((r) => r.name.trim());
  // Variations of sizes that are not whole numbers of the smallest (4, 6, 12, 24): stock is counted in single items,
  // a hidden unit (Pcs) that is never sold or shown.
  const singlesName = product && isPieceName(product.base_unit?.name) ? product.base_unit!.name : "Pcs";
  const baseName = (legacyBundle ? (product?.base_unit?.name ?? "Bundle") : useRows ? (plan.singles ? singlesName : baseRow?.name ?? "") : regularUnit).trim();
  // A Regular product counted in pieces is priced on the pack it is really sold in (e.g. Big), never on pieces.
  const soldAs = product && kind === "regular" ? regularSoldUnit(product) : undefined;
  const regularPriceName = soldAs && !soldAs.is_base && soldAs.unit ? soldAs.unit.name : baseName;
  const formBlocker = modes.variations && !useRows ? "Choose a variation type, or add a new one."
    : useRows && plan.error ? plan.error
    : modes.group && (bundle.length === 0 || bundle.some((b) => !(Number(b.quantity) > 0))) ? "Add the products that go in the group, with how many of each."
    : !baseName ? "Name the product's single item." : null;

  // With a type chosen, only its variations are kept: anything else on an older product (e.g. Pcs) is dropped.
  const typeItems = (variationTypes.data ?? []).find((t) => String(t.id) === variationTypeId)?.items;
  useEffect(() => {
    if (!typeItems) return;
    const names = typeItems.map((i) => i.name.toLowerCase());
    setRows((cur) => (cur.some((r) => !names.includes(r.name.trim().toLowerCase())) ? cur.filter((r) => names.includes(r.name.trim().toLowerCase())) : cur));
  }, [typeItems]);

  // Choosing a variation type fills in its variations with their usual quantities (barcodes already typed are kept).
  const chooseType = (id: string, given?: VariationType) => {
    setVariationTypeId(id);
    const t = given ?? (variationTypes.data ?? []).find((x) => String(x.id) === id);
    if (!t) { setRows([]); return; }
    setRows(t.items.map((i) => {
      const had = rows.find((r) => r.name.toLowerCase() === i.name.toLowerCase());
      return { name: i.name, qty: had?.qty || (i.quantity ? String(i.quantity) : ""), barcode: had?.barcode ?? "" };
    }));
    setKind("variation");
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
        barcode: (useRows ? (plan.singles ? null : baseRow?.barcode) : v.barcode) || null,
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
          kind,
          // The selling price (standard price list) and cost price of each way it is sold. Empty ones are left as they are.
          prices: (kind === "variation" ? rows.filter((r) => r.name.trim()).map((r) => r.name) : kind === "group" ? [groupName.trim() || "Group"] : [baseName])
            .map((name) => (kind === "regular" ? regularPriceName : name))
            .map((name) => ({ name, price: amount(priceOf(name)), ...(canCost ? { cost: amount(costOf(name)) } : {}) }))
            .filter((x) => x.price !== null || ("cost" in x && x.cost !== null)),
          variation_type_id: variationTypeId ? Number(variationTypeId) : null,
          ...(modes.group ? {
            group_name: groupName.trim() || "Group",
            bundle_items: bundle.map((b) => ({ product_id: b.product_id, unit_id: b.unit_id, quantity: Number(b.quantity) })),
          } : {}),
          ...(useRows ? { base_quantity: plan.baseQty, count_in_singles: !!plan.singles } : {}),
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
        <ProductTypeCards value={kind === "variation" ? "variations" : kind === "group" ? "bundle" : "regular"} lockedTo={legacyBundle ? "bundle" : undefined} onChange={(k) => {
          const next: Kind = k === "variations" ? "variation" : k === "bundle" ? "group" : "regular";
          // Switching to Variation with nothing typed yet starts from the single item.
          setKind(next);
        }} />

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
            {/* First pick a variation type (or add a new one); its sub-variations then show below. */}
            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <SelectField label="Variation type" value={variationTypeId} onChange={chooseType} error={errors.variation_type_id?.[0]}
                options={[{ value: "", label: variationTypes.isLoading ? "Loading…" : "Choose a variation type…" }, ...(variationTypes.data ?? []).filter((t) => t.is_active || String(t.id) === variationTypeId).map((t) => ({ value: t.id, label: `${t.name} (${t.items.map((i) => i.name).join(", ")})` }))]}
                hint="Its variations are filled in with their usual quantities." />
              <div className="sm:mb-6"><NewVariationTypeButton onNewType={(t) => chooseType(String(t.id), t)} /></div>
            </div>
            {/* Hidden until a variation type is chosen; then only that type's variations show. */}
            {variationTypeId && <VariationsBox rows={rows} onChange={setRows} errors={errors} baseError={errors.base_unit_id?.[0] ?? errors.base_unit_name?.[0]}
              only={(variationTypes.data ?? []).find((t) => String(t.id) === variationTypeId)?.items.map((i) => i.name)}
              onNewType={(t) => chooseType(String(t.id), t)} priceOf={priceOf} onPrice={setPrice}
              costOf={canCost ? costOf : undefined} onCost={canCost ? setCost : undefined} hideAdd />}
          </>
        )}
        {modes.group && (
          <section className="space-y-3">
            <div className={`grid gap-4 ${canCost && !legacyBundle ? "sm:grid-cols-2" : ""}`}>
              {canCost && !legacyBundle && <MoneyField label={`Cost price of one ${(groupName.trim() || "group").toLowerCase()}`} value={costOf(groupName.trim() || "Group")}
                onChange={(x) => setCost(groupName.trim() || "Group", x)} error={errors["prices.0.cost"]?.[0]} hint="What it costs you." />}
              <MoneyField label={`${canCost && !legacyBundle ? "Selling price" : "Price"} of one ${(legacyBundle ? baseName : groupName.trim() || "group").toLowerCase()}`} value={priceOf(legacyBundle ? baseName : groupName.trim() || "Group")}
                onChange={(x) => setPrice(legacyBundle ? baseName : groupName.trim() || "Group", x)} error={errors["prices.0.price"]?.[0]} hint="Selling price in your standard price list." />
            </div>
            {!legacyBundle && (
              <Field label="Group name" value={groupName} onChange={(e) => setGroupName(e.target.value)} error={errors.group_name?.[0]} placeholder="Group"
                hint="What it is called when sold, e.g. Group, Party pack, Mixed crate. Set its price in your price list." />
            )}
            <BundleBox rows={bundle} onChange={setBundle} errors={errors} bundleId={product?.id} allowSelf={!legacyBundle} title={legacyBundle ? "Select products" : "Products in the group"} />
            {!legacyBundle && isNew && <p className="text-xs text-ink-soft">To put this product itself in its group, save it first, then edit it and add it.</p>}
          </section>
        )}
        {kind === "regular" && !legacyBundle && (
          <div className="grid gap-4 sm:grid-cols-2">
            {canCost && <MoneyField label="Cost price" value={costOf(regularPriceName)} onChange={(x) => setCost(regularPriceName, x)}
              error={errors["prices.0.cost"]?.[0]} hint="What one costs you." />}
            <MoneyField label={canCost ? "Selling price" : "Price"} value={priceOf(regularPriceName)} onChange={(x) => setPrice(regularPriceName, x)}
              error={errors["prices.0.price"]?.[0]} hint="Selling price in your standard price list." />
            {!useRows && <Field label="Barcode" value={v.barcode} onChange={text("barcode")} error={errors.barcode?.[0]} />}
          </div>
        )}
        {kind === "group" && !useRows && !legacyBundle && <Field label="Barcode" value={v.barcode} onChange={text("barcode")} error={errors.barcode?.[0]} />}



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
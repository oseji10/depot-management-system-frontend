"use client";

import { useQuery } from "@tanstack/react-query";
import { unitLabel } from "../../../../lib/units";
import Link from "next/link";
import { useState } from "react";
import { withSuspense } from "../../../../components/suspense-page";
import { Badge, PageHeader, Pager, TableCard, TableEmpty, TableError, TableLoading, inputClass, theadClass, thClass } from "../../../../components/ui";
import { useIdParam } from "../../../../hooks/id-param";
import { useSession } from "../../../../hooks/session";
import { api } from "../../../../lib/api";
import { formatDateTime, formatNaira } from "../../../../lib/format";

type Change = {
  id: number; at: string; event: "created" | "updated" | "deleted" | string;
  product: { id: number; name: string; sku: string | null } | null;
  /** selling: a price in a price list. cost: the cost price set on the product. */
  type?: "selling" | "cost";
  sold_as: string | null; price_list: string | null;
  old_price: number | null; new_price: number | null; user: string | null;
};
type Page = { data: Change[]; current_page: number; last_page: number; total: number };

const money = (v: number | null) => (v === null ? "–" : formatNaira(v));

/** Every selling price set, changed or removed on a price list, and every cost price change, newest first. */
function PriceHistoryPage() {
  const productId = useIdParam();
  const canCost = useSession().can("pricing.view");
  const [type, setType] = useState<"" | "selling" | "cost">("");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);

  const q = useQuery({
    queryKey: ["price-history", productId, term, type, page],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page) });
      if (type) p.set("type", type);
      if (productId) p.set("product_id", productId);
      if (term) p.set("search", term);
      return api<Page>(`/products/price-history?${p}`);
    },
    placeholderData: (prev) => prev,
  });
  const rows = q.data?.data ?? [];
  const forProduct = productId ? rows[0]?.product?.name : null;

  return (
    <div className="mx-auto max-w-6xl">
      <p className="mb-2 text-sm"><Link href="/products" className="font-semibold text-[#f40009] hover:underline">← Products</Link></p>
      <PageHeader
        title={forProduct ? `Price history: ${forProduct}` : "Price history"}
        description={canCost ? "Every selling price and cost price change, newest first: the old and new price, the price list, and who changed it." : "Every price change, newest first: the old and new price, the price list, and who changed it."}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-ink-soft">{(q.data?.total ?? 0).toLocaleString("en-NG")} changes{productId && <> · <Link href="/products/price-history" className="font-semibold text-[#f40009] hover:underline">all products</Link></>}</p>
        {canCost && (
          <div className="flex rounded-xl border border-line bg-surface p-0.5 text-sm" role="group" aria-label="Which prices">
            {([["", "All"], ["selling", "Selling prices"], ["cost", "Cost prices"]] as const).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={type === k} onClick={() => { setType(k); setPage(1); }}
                className={`rounded-lg px-3 py-1.5 font-medium ${type === k ? "bg-[#f40009] text-white" : "text-ink-soft hover:text-ink"}`}>{label}</button>
            ))}
          </div>
        )}
        {!productId && (
          <form onSubmit={(e) => { e.preventDefault(); setTerm(search.trim()); setPage(1); }} className="flex">
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search product or SKU" aria-label="Search" className={`${inputClass} w-56 sm:w-64`} />
          </form>
        )}
      </div>

      <TableCard min={canCost ? "58rem" : "52rem"}>
        <thead className={theadClass}>
          <tr>
            <th className={thClass}>Date</th><th className={thClass}>Product</th><th className={thClass}>Sold as</th>{canCost && <th className={thClass}>Price</th>}<th className={thClass}>Price list</th>
            <th className={`${thClass} text-right`}>Old price</th><th className={`${thClass} text-right`}>New price</th><th className={`${thClass} text-right`}>Change</th><th className={thClass}>By</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {q.isPending ? <TableLoading cols={canCost ? 9 : 8} /> : q.isError ? <TableError cols={canCost ? 9 : 8} message="Could not load the price history." /> : rows.length === 0 ? <TableEmpty cols={canCost ? 9 : 8} title="No price changes yet" hint="Prices set on a product or a price list show up here." /> : rows.map((c) => {
            const diff = c.old_price !== null && c.new_price !== null ? c.new_price - c.old_price : null;
            return (
              <tr key={c.id}>
                <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{formatDateTime(c.at)}</td>
                <td className="px-4 py-3 font-medium">{c.product ? <Link href={`/products/price-history?id=${c.product.id}`} className="hover:underline">{c.product.name}</Link> : "–"}{c.product?.sku && <span className="block font-mono text-xs font-normal text-ink-soft">{c.product.sku}</span>}</td>
                <td className="px-4 py-3">{unitLabel(c.sold_as) || "–"}</td>
                {canCost && <td className="px-4 py-3 whitespace-nowrap">{c.type === "cost" ? <Badge tone="warn">Cost price</Badge> : <Badge>Selling price</Badge>}</td>}
                <td className="px-4 py-3">{c.type === "cost" ? <span className="text-ink-soft">–</span> : c.price_list ?? "–"}</td>
                <td className="px-4 py-3 text-right tabular-nums">{c.event === "created" ? <Badge>{c.type === "cost" ? "New cost" : "New price"}</Badge> : money(c.old_price)}</td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{c.event === "deleted" ? <Badge tone="warn">Removed</Badge> : money(c.new_price)}</td>
                <td className={`px-4 py-3 text-right tabular-nums ${diff === null ? "text-ink-soft" : diff > 0 ? "text-green-700" : diff < 0 ? "text-[#c23a3a]" : "text-ink-soft"}`}>
                  {diff === null ? "–" : `${diff > 0 ? "+" : diff < 0 ? "−" : ""}${formatNaira(Math.abs(diff))}`}
                </td>
                <td className="px-4 py-3">{c.user ?? "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </TableCard>
      {q.data && <Pager page={page} last={q.data.last_page} total={q.data.total} current={q.data.current_page} setPage={setPage} />}
    </div>
  );
}

export default withSuspense(PriceHistoryPage);

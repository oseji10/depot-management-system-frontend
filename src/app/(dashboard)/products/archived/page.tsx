"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { askConfirm } from "../../../../components/confirm";
import { Button, ICON, PageHeader, Pager, SearchBox, TableCard, TableEmpty, TableError, TableLoading, Toolbar, theadClass, thClass } from "../../../../components/ui";
import { useSession } from "../../../../hooks/session";
import { api } from "../../../../lib/api";
import { formatDateTime } from "../../../../lib/format";
import type { Paginated, Product } from "../../../../lib/types";

/** Products taken off the Products page because they have history and cannot be deleted. Restore brings one back. */
export default function ArchivedProductsPage() {
  const s = useSession();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ["list", "/products", "archived", search, page],
    queryFn: () => api<Paginated<Product>>(`/products?${new URLSearchParams({ archived: "1", page: String(page), ...(search ? { search } : {}) })}`),
  });
  const restore = useMutation({
    mutationFn: (id: number) => api(`/products/${id}/restore`, { method: "POST" }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["list", "/products"] }); void qc.invalidateQueries({ queryKey: ["products-summary"] }); },
  });
  const canManage = s.can("products.manage");
  const rows = list.data?.data ?? [];

  return (
    <div>
      <PageHeader
        crumb={<Link href="/products" className="hover:underline">← Products</Link>}
        title="Archived products"
        description="Products with sales or stock history that were taken off the Products page instead of being deleted. They are not sold, and all their history is kept. Restore one to sell it again."
      />
      <Toolbar>
        <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search name or SKU" />
        {list.data && <span className="ml-auto pr-1 text-sm text-ink-soft">{list.data.total} archived</span>}
      </Toolbar>
      <TableCard min="44rem">
        <thead className={theadClass}>
          <tr>
            <th scope="col" className={`${thClass} px-5`}>Product</th>
            <th scope="col" className={thClass}>Category</th>
            <th scope="col" className={thClass}>Archived</th>
            <th scope="col" className={thClass}><span className="sr-only">History</span></th>
            <th><span className="sr-only">Restore</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {list.isLoading && <TableLoading cols={5} />}
          {list.error && <TableError cols={5} message={(list.error as Error).message} />}
          {list.data && rows.length === 0 && <TableEmpty cols={5} title={search ? "No archived product matches" : "No archived products"} icon={ICON.box} hint="When a product with history is deleted from the Products page, you can archive it instead, and it shows here." />}
          {rows.map((p) => (
            <tr key={p.id}>
              <td className="px-5 py-3.5">
                <span className="font-semibold">{p.name}</span>
                <span className="block font-mono text-xs text-ink-soft">{p.sku}{p.size_label ? ` · ${p.size_label}` : ""}</span>
              </td>
              <td className="px-4 py-3.5 text-ink-soft">{p.category?.name ?? "–"}</td>
              <td className="px-4 py-3.5 text-ink-soft">{p.archived_at ? formatDateTime(p.archived_at) : "–"}</td>
              <td className="px-4 py-3.5 text-sm">
                <Link href={`/products/stats?id=${p.id}#sales`} className="font-semibold text-[#f40009] hover:underline">Sales</Link>
                <span className="px-1.5 text-ink-soft">·</span>
                <Link href={`/products/history?id=${p.id}&from=2020-01-01`} className="font-semibold text-[#f40009] hover:underline">Stock history</Link>
              </td>
              <td className="px-4 py-3.5 text-right">
                {canManage && (
                  <Button size="sm" variant="secondary" busy={restore.isPending && restore.variables === p.id}
                    onClick={() => void askConfirm({ title: `Restore ${p.name}?`, message: "It goes back on the Products page and can be sold again.", confirmLabel: "Restore", danger: false, action: () => restore.mutateAsync(p.id) })}>
                    Restore
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </TableCard>
      {list.data && <Pager page={page} last={list.data.last_page} total={list.data.total} current={rows.length} setPage={setPage} />}
    </div>
  );
}

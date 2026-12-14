"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Badge, Chips, ICON, PageHeader, Pager, SearchBox, TableCard, TableEmpty, TableError, TableLoading, Toolbar, theadClass, thClass } from "../../../components/ui";
import { api } from "../../../lib/api";
import { formatDateTime, formatKobo } from "../../../lib/format";
import type { SaleReturnDoc } from "../../../lib/types";

type Page = { data: SaleReturnDoc[]; current_page: number; last_page: number; total: number };
type Credit = "all" | "pending" | "issued" | "none";

/** Goods customers brought back. Each return's credit note is issued afterwards, from the return (see Credit notes). */
export default function ReturnsPage() {
  const [search, setSearch] = useState("");
  const [credit, setCredit] = useState<Credit>("all");
  const [page, setPage] = useState(1);
  const summary = useQuery({ queryKey: ["returns-summary"], queryFn: () => api<{ awaiting_credit?: number }>("/returns/summary") });
  const q = useQuery({
    queryKey: ["list", "/returns", "goods", search, credit, page],
    queryFn: () => api<Page>(`/returns?${new URLSearchParams({ page: String(page), ...(search ? { search } : {}), ...(credit !== "all" ? { credit } : {}) })}`),
  });
  const d = q.data;

  return (
    <div>
      <PageHeader title="Returns" description="Goods customers brought back, and where they went. Start a return from the sale itself, then issue its credit note from the return." />
      <Toolbar><SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Return or credit note number, sale, customer" /></Toolbar>
      <div className="mb-4">
        <Chips<Credit> label="Credit" value={credit} onChange={(v) => { setCredit(v); setPage(1); }}
          options={[{ value: "all", label: "All" }, { value: "pending", label: "Credit not issued", count: summary.data?.awaiting_credit }, { value: "issued", label: "Credit note issued" }, { value: "none", label: "No credit" }]} />
      </div>
      <TableCard min="52rem">
        <thead className={theadClass}>
          <tr>
            <th scope="col" className={`${thClass} px-5`}>Return</th><th scope="col" className={thClass}>Sale</th><th scope="col" className={thClass}>Customer</th>
            <th scope="col" className={thClass}>Items</th><th scope="col" className={`${thClass} text-right`}>Value</th><th scope="col" className={thClass}>Credit</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {q.isLoading && <TableLoading cols={6} />}
          {q.error && <TableError cols={6} message={(q.error as Error).message} />}
          {d && d.data.length === 0 && <TableEmpty cols={6} title="No returns" icon={ICON.doc} hint="Start a return from the sale the goods came from." />}
          {d?.data.map((r) => (
            <tr key={r.id}>
              <td className="px-5 py-3.5"><Link href={`/returns/view?id=${r.id}`} className="font-semibold hover:underline">{r.number}</Link><span className="block text-xs text-ink-soft">{formatDateTime(r.returned_at)}</span></td>
              <td className="px-4 py-3.5">{r.sale && <Link href={`/sales/view?id=${r.sale.id}`} className="hover:underline">{r.sale.number}</Link>}</td>
              <td className="px-4 py-3.5">{r.customer?.name ?? "Walk-in"}</td>
              <td className="px-4 py-3.5 text-xs text-ink-soft">{r.restock_status === "damaged" ? "Kept apart as damaged" : "Back on the shelf"}<span className="block truncate">{r.reason}</span></td>
              <td className="px-4 py-3.5 text-right font-semibold">{formatKobo(r.total)}</td>
              <td className="px-4 py-3.5">
                {r.credit_status === "pending" ? <Link href={`/returns/view?id=${r.id}`}><Badge tone="warn">Issue credit</Badge></Link>
                  : r.credit_status === "none" ? <Badge>No credit</Badge>
                  : <Link href={`/returns/view?id=${r.id}`} className="font-mono text-xs font-bold text-[#f40009] hover:underline">{r.credit_number ?? r.number}</Link>}
              </td>
            </tr>
          ))}
        </tbody>
      </TableCard>
      {d && <Pager page={page} last={d.last_page} total={d.total} current={d.data.length} setPage={setPage} />}
    </div>
  );
}

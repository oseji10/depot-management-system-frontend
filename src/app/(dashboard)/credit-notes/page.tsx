"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { SettleCreditNote } from "../../../components/settle-credit-note";
import { CreditNoteAnalytics } from "../../../components/credit-note-analytics";
import { Badge, Button, Chips, ICON, PageHeader, Pager, SearchBox, Stat, TableCard, TableEmpty, TableError, TableLoading, Toolbar, theadClass, thClass } from "../../../components/ui";
import { useSession } from "../../../hooks/session";
import { api } from "../../../lib/api";
import { formatDateTime, formatKobo } from "../../../lib/format";
import type { SaleReturnDoc } from "../../../lib/types";

type Status = "open" | "settled" | "all";
type Page = { data: SaleReturnDoc[]; current_page: number; last_page: number; total: number };
type Summary = { open: number; owed: number; settled_this_month: number };

/** How the credit was given at the time it was issued. */
function given(r: SaleReturnDoc): string {
  const parts: string[] = [];
  if (r.applied_to_balance > 0) parts.push(`${formatKobo(r.applied_to_balance)} off what they owed`);
  if (r.refunded > 0) parts.push(`${formatKobo(r.refunded)} paid back (${r.refund_method})`);
  if ((r.exchange_credit ?? 0) > 0) parts.push("kept for an exchange");
  if (r.refund_method === "later") parts.push("to be paid back later");
  return parts.join(" · ") || "–";
}

/** Credit notes, open first: what the business still owes customers for goods they brought back, settled in one click. */
export default function CreditNotesPage() {
  const s = useSession();
  const [status, setStatus] = useState<Status>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [settling, setSettling] = useState<number | null>(null);

  const summary = useQuery({ queryKey: ["returns-summary"], queryFn: () => api<Summary>("/returns/summary") });
  const q = useQuery({
    queryKey: ["list", "/returns", "credit-notes", status, search, page],
    queryFn: () => api<Page>(`/returns?${new URLSearchParams({ page: String(page), sort: "open_first", credit_notes: "1", ...(status !== "all" ? { status } : {}), ...(search ? { search } : {}) })}`),
  });
  const d = q.data;
  const m = summary.data;
  const canSettle = s.can("sales.refund");

  return (
    <div>
      <PageHeader title="Credit notes" description="Credit issued to customers for returned goods. Open ones still owe the customer money or goods: settle them here when the customer comes back. Returns still waiting for their credit are on the Returns page." />

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Open credit notes" value={m ? String(m.open) : "…"} icon={ICON.doc} tone={m && m.open > 0 ? "amber" : "green"} note="Not yet settled" />
        <Stat label="Owed to customers" value={m ? formatKobo(m.owed) : "…"} icon={ICON.cash} tone={m && m.owed > 0 ? "rose" : "green"} note="To pay back, or to use on a sale" />
        <Stat label="Settled this month" value={m ? formatKobo(m.settled_this_month) : "…"} icon={ICON.check} tone="blue" note="Paid back, or taken off what customers owed" />
      </div>

      <CreditNoteAnalytics />

      <Toolbar>
        <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Credit note, sale number, customer or phone" />
      </Toolbar>
      <div className="mb-4">
        <Chips<Status> label="Status" value={status} onChange={(v) => { setStatus(v); setPage(1); }}
          options={[{ value: "all", label: "All" }, { value: "open", label: "Still owed", count: m?.open }, { value: "settled", label: "Settled" }]} />
      </div>

      <TableCard min="60rem">
        <thead className={theadClass}>
          <tr>
            <th scope="col" className={`${thClass} px-5`}>Credit note</th>
            <th scope="col" className={thClass}>Customer</th>
            <th scope="col" className={thClass}>Sale</th>
            <th scope="col" className={`${thClass} text-right`}>Value</th>
            <th scope="col" className={thClass}>Given as</th>
            <th scope="col" className={`${thClass} text-right`}>Still owed</th>
            <th><span className="sr-only">Settle</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {q.isLoading && <TableLoading cols={7} />}
          {q.error && <TableError cols={7} message={(q.error as Error).message} />}
          {d && d.data.length === 0 && <TableEmpty cols={7} title={status === "open" ? "Nothing is owed to customers" : status === "settled" ? "No settled credit notes" : "No credit notes yet"} icon={ICON.doc} hint={status === "open" ? "Every credit note has been paid back or used. See All for the full list." : "Issue a credit note from a return."} />}
          {d?.data.map((r) => (
            <tr key={r.id}>
              <td className="px-5 py-3.5">
                <Link href={`/returns/view?id=${r.id}`} className="font-mono text-xs font-bold text-[#f40009] hover:underline">{r.credit_number ?? r.number}</Link>
                <span className="block text-xs text-ink-soft">{formatDateTime(r.credited_at ?? r.returned_at)}{r.credit_number && r.credit_number !== r.number ? ` · return ${r.number}` : ""}</span>
              </td>
              <td className="px-4 py-3.5">{r.customer?.name ?? <span className="text-ink-soft">Walk-in</span>}{r.customer?.phone && <span className="block text-xs text-ink-soft">{r.customer.phone}</span>}</td>
              <td className="px-4 py-3.5">{r.sale && <Link href={`/sales/view?id=${r.sale.id}`} className="hover:underline">{r.sale.number}</Link>}</td>
              <td className="px-4 py-3.5 text-right font-semibold">{formatKobo(r.total)}</td>
              <td className="px-4 py-3.5 text-xs text-ink-soft">{given(r)}{(r.settled ?? 0) > 0 && <span className="block">{formatKobo(r.settled!)} settled since</span>}</td>
              <td className="px-4 py-3.5 text-right">{r.open_amount > 0 ? <span className="font-bold text-[#c40008]">{formatKobo(r.open_amount)}</span> : <Badge tone="good">Settled</Badge>}</td>
              <td className="px-4 py-3.5 text-right">{r.open_amount > 0 && canSettle && <Button size="sm" onClick={() => setSettling(r.id)}>Settle</Button>}</td>
            </tr>
          ))}
        </tbody>
      </TableCard>
      {d && <Pager page={page} last={d.last_page} total={d.total} current={d.data.length} setPage={setPage} />}

      {settling !== null && <SettleCreditNote id={settling} onClose={() => setSettling(null)} />}
    </div>
  );
}

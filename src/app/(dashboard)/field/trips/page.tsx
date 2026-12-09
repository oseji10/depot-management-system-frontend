"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { DispatchNote } from "../../../../components/dispatch-note";
import { withSuspense } from "../../../../components/suspense-page";
import { Badge, Button, Chips, ICON, Modal, PageHeader, Pager, Stat, Svg, TableCard, TableEmpty, TableError, TableLoading, theadClass, thClass } from "../../../../components/ui";
import { api } from "../../../../lib/api";
import { formatDateTime, formatKobo } from "../../../../lib/format";
import type { Paginated, Rep, TripReport, TripRow } from "../../../../lib/types";

type Filter = "all" | "open" | "closed";
type Summary = { trips: number; open: number; sales_total: number; orders: number; first_at: string | null; last_at: string | null };
type Load = TripReport["loads"][number];

/** "2 days 3 hrs" between going out and coming back. */
function away(from: string, to: string | null): string {
  const mins = Math.max(0, Math.round(((to ? new Date(to) : new Date()).getTime() - new Date(from).getTime()) / 60_000));
  const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
  return [d && `${d} day${d === 1 ? "" : "s"}`, h && `${h} hr${h === 1 ? "" : "s"}`, !d && `${m} min`].filter(Boolean).join(" ");
}

/** Every outing (trip) a van went on, or all of one van salesman's outings with ?rep=ID: when they went out, when they came back, what they sold. */
function TripsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const repId = params.get("rep") ?? "";
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<Filter>("all");
  const [passFor, setPassFor] = useState<number | null>(null);

  const reps = useQuery({ queryKey: ["reps"], queryFn: () => api<Rep[]>("/reps") });
  const list = useQuery({
    queryKey: ["trips", page, filter, repId],
    queryFn: () => api<Paginated<TripRow> & { summary?: Summary }>(`/trips?page=${page}${filter === "all" ? "" : `&status=${filter}`}${repId ? `&rep_id=${repId}` : ""}`),
    refetchInterval: 30_000,
  });
  const rep = (reps.data ?? []).find((r) => String(r.id) === repId);
  const sum = list.data?.summary;

  return (
    <>
      <PageHeader
        crumb={repId ? <Link href="/field" className="hover:underline">← Van Salesmen</Link> : undefined}
        title={rep ? `${rep.name}: outings` : "Trips"}
        description={rep ? "Every time they went out with stock: when they left, when they came back, and what they sold. Print the gate pass for any outing." : "Every time stock went out on a van: what was loaded, what was sold and how it ended."}
      />

      {repId && sum && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Outings" value={sum.trips.toLocaleString("en-NG")} note={sum.open ? "1 on the road now" : "All checked in"} />
          <Stat label="Total sales" value={formatKobo(sum.sales_total)} note="All outings" tone="blue" />
          <Stat label="Orders" value={sum.orders.toLocaleString("en-NG")} note={sum.trips ? `About ${Math.round(sum.orders / sum.trips)} per outing` : undefined} tone="amber" />
          <Stat label="Last went out" value={sum.last_at ? formatDateTime(sum.last_at) : "–"} note={sum.first_at ? `First: ${formatDateTime(sum.first_at)}` : undefined} tone="rose" />
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Chips label="Status" value={filter} onChange={(v) => { setFilter(v); setPage(1); }}
          options={[{ value: "all", label: "All trips" }, { value: "open", label: "On the road" }, { value: "closed", label: "Checked in" }]} />
        <label className="sr-only" htmlFor="trip-rep">Van salesman</label>
        <select id="trip-rep" value={repId} onChange={(e) => { setPage(1); router.replace(e.target.value ? `/field/trips?rep=${e.target.value}` : "/field/trips"); }}
          className="ml-auto min-h-11 rounded-xl border border-line bg-white px-3 text-sm shadow-sm">
          <option value="">All van salesmen</option>
          {(reps.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </div>

      <TableCard min="56rem">
        <thead className={theadClass}>
          <tr>
            <th scope="col" className={`${thClass} px-5`}>Trip</th>
            {!repId && <th scope="col" className={thClass}>Van Salesman</th>}
            <th scope="col" className={thClass}>Went out</th>
            <th scope="col" className={thClass}>Came back</th>
            <th scope="col" className={`${thClass} text-right`}>Sales</th>
            <th scope="col" className={`${thClass} text-right`}>Cash</th>
            <th scope="col" className={thClass}><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {list.isLoading ? <TableLoading cols={repId ? 6 : 7} /> : list.error ? <TableError cols={repId ? 6 : 7} message={(list.error as Error).message} /> : list.data?.data.length === 0 ? (
            <TableEmpty cols={repId ? 6 : 7} title="No trips yet" hint="A trip starts the first time stock is issued to a van salesman." />
          ) : list.data?.data.map((t) => (
            <tr key={t.id} className="transition hover:bg-[#fff5f5]">
              <td className="px-5 py-3.5"><Link href={`/field/trips/view?id=${t.id}`} className="font-semibold text-[#f40009] hover:underline">{t.number}</Link></td>
              {!repId && <td className="px-4 py-3.5">{t.rep ? <Link href={`/field/trips?rep=${t.rep.id}`} className="hover:underline">{t.rep.name}</Link> : "—"}</td>}
              <td className="px-4 py-3.5 whitespace-nowrap">{formatDateTime(t.opened_at)}</td>
              <td className="px-4 py-3.5">
                {t.status === "open" ? <Badge tone="good">On the road</Badge> : <span className="whitespace-nowrap">{t.closed_at ? formatDateTime(t.closed_at) : "—"}</span>}
                <p className="text-xs text-ink-soft">{t.status === "open" ? `Out for ${away(t.opened_at, null)}` : `Away ${away(t.opened_at, t.closed_at)}`}</p>
              </td>
              <td className="px-4 py-3.5 text-right"><p className="font-semibold tabular-nums">{formatKobo(t.sales_total)}</p><p className="text-xs text-ink-soft">{t.orders} order{t.orders === 1 ? "" : "s"}</p></td>
              <td className="px-4 py-3.5 text-right">
                {t.cash_variance === null ? <span className="text-ink-soft">—</span> : t.cash_variance === 0 ? <Badge tone="good">Balanced</Badge> : <Badge tone={t.cash_variance < 0 ? "bad" : "warn"}>{t.cash_variance < 0 ? "Short" : "Over"} {formatKobo(Math.abs(t.cash_variance))}</Badge>}
              </td>
              <td className="px-4 py-3.5 text-right">
                <Button size="sm" variant="secondary" onClick={() => setPassFor(t.id)}><Svg d={ICON.print} /> Gate pass</Button>
              </td>
            </tr>
          ))}
        </tbody>
      </TableCard>

      {list.data && <Pager page={page} last={list.data.last_page} total={list.data.total} current={list.data.data.length} setPage={setPage} />}
      {passFor !== null && <GatePassFor tripId={passFor} onClose={() => setPassFor(null)} />}
    </>
  );
}

/** Loads the trip, then shows its gate pass. With top-ups there is one pass per load: pick which. */
function GatePassFor({ tripId, onClose }: { tripId: number; onClose: () => void }) {
  const doc = useQuery({ queryKey: ["trip", String(tripId)], queryFn: () => api<TripReport>(`/trips/${tripId}`) });
  const [chosen, setChosen] = useState<Load | null>(null);
  const issues = (doc.data?.loads ?? []).filter((l) => l.kind === "issue").sort((a, b) => a.id - b.id);
  const load = chosen ?? (issues.length === 1 ? issues[0] : null);

  if (doc.data && load) return <DispatchNote report={doc.data} load={load} onClose={onClose} />;
  return (
    <Modal title="Print gate pass" onClose={onClose}>
      {doc.isLoading ? <p className="text-sm text-ink-soft">Loading…</p> : doc.error ? <p className="text-sm text-[#c23a3a]">{(doc.error as Error).message}</p> : issues.length === 0 ? (
        <p className="text-sm text-ink-soft">No stock was loaded on this trip.</p>
      ) : (
        <>
          <p className="mb-3 text-sm text-ink-soft">Stock was loaded {issues.length} times on this outing. Each load has its own gate pass.</p>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {issues.map((l, i) => (
              <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div><p className="font-semibold">{i === 0 ? "First load" : `Top-up ${i}`} · {formatDateTime(l.at)}</p><p className="text-xs text-ink-soft">{l.lines.length} product{l.lines.length === 1 ? "" : "s"}{l.by ? ` · by ${l.by}` : ""}</p></div>
                <Button size="sm" onClick={() => setChosen(l)}><Svg d={ICON.print} /> Print</Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}

export default withSuspense(TripsPage);

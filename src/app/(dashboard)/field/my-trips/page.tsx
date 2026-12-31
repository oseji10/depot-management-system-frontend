"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Badge, ErrorNote, PageHeader, Pager, Stat } from "../../../../components/ui";
import { useSession } from "../../../../hooks/session";
import { api } from "../../../../lib/api";
import { formatDateTime, formatKobo } from "../../../../lib/format";
import type { Paginated } from "../../../../lib/types";

type MyTrip = {
  id: number; number: string; status: "open" | "closed"; opened_at: string; closed_at: string | null;
  orders: number; sales_total: number; returned: number; still_owed: number; cash: number; transfer: number; pos: number;
};
type MyTrips = Paginated<MyTrip> & { summary: { trips: number; orders: number; sales_total: number; still_owed: number } };

/** A van salesman's own outings, newest first, with what each one sold and how it was paid. */
export default function MyTripsPage() {
  const s = useSession();
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ["field", "my-trips", page],
    queryFn: () => api<MyTrips>(`/field/my-trips?page=${page}`),
    enabled: !!s.van,
    refetchInterval: 30_000,
  });

  if (!s.van) return <ErrorNote>This page is for van salesmen.</ErrorNote>;
  const sum = list.data?.summary;

  return (
    <>
      <PageHeader title="My trips" description="Every time you went out with stock, and what you sold on each trip." />

      {sum && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Total sales" value={formatKobo(sum.sales_total)} note="All trips" tone="blue" />
          <Stat label="Trips" value={sum.trips.toLocaleString("en-NG")} />
          <Stat label="Orders" value={sum.orders.toLocaleString("en-NG")} tone="amber" />
          <Stat label="Still owed by customers" value={formatKobo(sum.still_owed)} tone="rose" />
        </div>
      )}

      {list.isLoading ? <p className="text-sm text-ink-soft">Loading…</p>
        : list.error ? <ErrorNote>{(list.error as Error).message}</ErrorNote>
        : list.data?.data.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line bg-surface px-4 py-12 text-center text-sm text-ink-soft">
            No trips yet. Your first one starts when the warehouse loads your van.
          </p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {list.data?.data.map((t) => (
              <li key={t.id} className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{t.number}</p>
                    <p className="text-xs text-ink-soft">Went out {formatDateTime(t.opened_at)}</p>
                    {t.closed_at && <p className="text-xs text-ink-soft">Came back {formatDateTime(t.closed_at)}</p>}
                  </div>
                  {t.status === "open" && <Badge tone="good">On the road</Badge>}
                </div>

                <div className="mt-3 flex items-baseline justify-between gap-3">
                  <p className="text-2xl font-bold tracking-tight tabular-nums">{formatKobo(t.sales_total)}</p>
                  <p className="text-sm text-ink-soft">{t.orders} order{t.orders === 1 ? "" : "s"}</p>
                </div>

                <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
                  {([["Cash you took", t.cash], ["Transfers", t.transfer], ["Card (POS)", t.pos], ["Still owed", t.still_owed], ["Goods returned", t.returned]] as const)
                    .filter(([, v]) => v > 0)
                    .map(([label, v]) => (
                      <div key={label} className="flex justify-between gap-3">
                        <dt className="text-ink-soft">{label}</dt>
                        <dd className="font-semibold tabular-nums">{formatKobo(v)}</dd>
                      </div>
                    ))}
                </dl>
              </li>
            ))}
          </ul>
        )}

      {list.data && <Pager page={page} last={list.data.last_page} total={list.data.total} current={list.data.data.length} setPage={setPage} />}
    </>
  );
}
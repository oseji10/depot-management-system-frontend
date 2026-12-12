"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CHART_CSS, ChartCard, ColumnChart, Delta, Donut, RankBars, Stat } from "./charts";
import { api } from "../lib/api";
import { formatDate, formatKobo } from "../lib/format";

type Top = { label: string; value: number; count: number };
type Data = {
  from: string; to: string; days: number; monthly: boolean;
  issued: { count: number; value: number }; previous: { count: number; value: number };
  sales: number; return_rate: number | null;
  given_back: { key: string; label: string; value: number }[];
  series: { date: string; value: number }[];
  products: { name: string; qty: string; value: number }[];
  reasons: Top[]; customers: Top[]; staff: Top[];
};

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const PERIODS = [
  { id: "month", label: "This month", range: () => { const n = new Date(); return [new Date(n.getFullYear(), n.getMonth(), 1), n]; } },
  { id: "lastmonth", label: "Last month", range: () => { const n = new Date(); return [new Date(n.getFullYear(), n.getMonth() - 1, 1), new Date(n.getFullYear(), n.getMonth(), 0)]; } },
  { id: "30d", label: "Last 30 days", range: () => { const n = new Date(); const a = new Date(n); a.setDate(a.getDate() - 29); return [a, n]; } },
  { id: "year", label: "This year", range: () => { const n = new Date(); return [new Date(n.getFullYear(), 0, 1), n]; } },
] as const;
type Period = (typeof PERIODS)[number]["id"];

function label(date: string, monthly: boolean) {
  const d = new Date(monthly ? `${date}-01T00:00:00` : `${date}T00:00:00`);
  return monthly ? d.toLocaleDateString("en-NG", { month: "short" }) : d.toLocaleDateString("en-NG", { day: "numeric", month: "short" });
}
const times = (n: number) => `${n} credit note${n === 1 ? "" : "s"}`;

/** A small look at returns for a period: how many, how much, how it went back, and where they come from. */
export function CreditNoteAnalytics() {
  const [period, setPeriod] = useState<Period>("month");
  const [open, setOpen] = useState(true);
  const [a, b] = PERIODS.find((p) => p.id === period)!.range();
  const from = ymd(a);
  const to = ymd(b);
  const q = useQuery({ queryKey: ["returns-analytics", from, to], enabled: open, queryFn: () => api<Data>(`/returns/analytics?from=${from}&to=${to}`), placeholderData: (prev) => prev });
  const d = q.data;

  return (
    <section className="viz mb-6">
      <style>{CHART_CSS}</style>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Returns at a glance{d && <span className="ml-2 text-xs font-normal text-ink-soft">{formatDate(d.from)} – {formatDate(d.to)}</span>}</h2>
        <div className="flex items-center gap-2">
          {open && (
            <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Period" className="min-h-10 rounded-xl border border-line bg-white px-3 text-sm">
              {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          )}
          <button type="button" onClick={() => setOpen(!open)} className="text-sm font-semibold text-[#f40009] hover:underline">{open ? "Hide" : "Show"}</button>
        </div>
      </div>

      {open && q.error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-[#c23a3a]">{(q.error as Error).message}</p>}
      {open && !d && q.isLoading && <p className="py-8 text-center text-sm text-ink-soft">Working it out…</p>}
      {open && d && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat label="Value returned" value={formatKobo(d.issued.value)} delta={<Delta now={d.issued.value} before={d.previous.value} upIsGood={false} />} />
            <Stat label="Credit notes" value={String(d.issued.count)} delta={<Delta now={d.issued.count} before={d.previous.count} upIsGood={false} />} />
            <Stat label="Return rate" value={d.return_rate === null ? "–" : `${d.return_rate}%`} hint={`of ${formatKobo(d.sales)} sold in the period`} />
            <Stat label="Still owed to customers" value={formatKobo(d.given_back.find((g) => g.key === "open")?.value ?? 0)} hint="from this period's credit notes" />
          </div>

          {d.issued.count === 0 ? <p className="rounded-2xl border border-line bg-surface py-8 text-center text-sm text-ink-soft">No credit notes in this period.</p> : (
            <div className="grid gap-4 lg:grid-cols-2">
              <ChartCard title={d.monthly ? "Value returned each month" : "Value returned each day"} table={{ head: ["Date", "Value"], rows: d.series.map((x) => [label(x.date, d.monthly), formatKobo(x.value)]) }}>
                <ColumnChart name="Value returned" items={d.series.map((x) => ({ label: label(x.date, d.monthly), value: x.value }))} highlightMax />
              </ChartCard>
              <ChartCard title="How the value went back to customers" table={{ head: ["How", "Value"], rows: d.given_back.map((g) => [g.label, formatKobo(g.value)]) }}>
                <Donut items={d.given_back.map((g) => ({ label: g.label, value: g.value }))} centre={formatKobo(d.issued.value)} />
              </ChartCard>
              <ChartCard title="Products brought back most" table={{ head: ["Product", "Quantity", "Value"], rows: d.products.map((p) => [p.name, p.qty, formatKobo(p.value)]) }}>
                <RankBars items={d.products.map((p) => ({ label: p.name, value: p.value, note: p.qty }))} />
              </ChartCard>
              <ChartCard title="Why they came back" table={{ head: ["Reason", "Credit notes", "Value"], rows: d.reasons.map((r) => [r.label, r.count, formatKobo(r.value)]) }}>
                <RankBars items={d.reasons.map((r) => ({ label: r.label, value: r.value, note: times(r.count) }))} />
              </ChartCard>
              <ChartCard title="Customers returning the most" table={{ head: ["Customer", "Credit notes", "Value"], rows: d.customers.map((r) => [r.label, r.count, formatKobo(r.value)]) }}>
                <RankBars items={d.customers.map((r) => ({ label: r.label, value: r.value, note: times(r.count) }))} />
              </ChartCard>
              <ChartCard title="Issued by" table={{ head: ["Staff", "Credit notes", "Value"], rows: d.staff.map((r) => [r.label, r.count, formatKobo(r.value)]) }}>
                <RankBars items={d.staff.map((r) => ({ label: r.label, value: r.value, note: times(r.count) }))} />
              </ChartCard>
            </div>
          )}
        </>
      )}
    </section>
  );
}

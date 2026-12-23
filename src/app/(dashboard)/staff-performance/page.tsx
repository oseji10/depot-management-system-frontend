"use client";

import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { CHART_CSS, ChartCard, Delta, RankBars, Stat } from "../../../components/charts";
import { DateInput } from "../../../components/date-input";
import { Badge, Chips, PageHeader, TableCard, TableEmpty, TableError, TableLoading, theadClass, thClass } from "../../../components/ui";
import { useSession } from "../../../hooks/session";
import { api } from "../../../lib/api";
import { formatDate, formatDateTime, formatKobo } from "../../../lib/format";

type Who = "all" | "van" | "depot";
type Person = {
  id: number; name: string; roles: string[];
  orders: number; sales: number; share: number; average: number; profit: number; margin: number | null;
  collected: number; credit: number; discounts: number; customers: number; days: number; per_day: number;
  van_share: number; last_sale_at: string | null; previous: number;
  products: { name: string; qty: string; sales: number }[];
};
type Data = {
  from: string; to: string; days: number;
  previous: { from: string; to: string; sales: number; orders: number };
  totals: { sales: number; orders: number; profit: number; collected: number; credit: number; staff: number };
  staff: Person[];
  roles: { id: number; name: string }[];
};

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const PRESETS = [
  { id: "today", label: "Today", range: () => [new Date(), new Date()] },
  { id: "yesterday", label: "Yesterday", range: () => [addDays(new Date(), -1), addDays(new Date(), -1)] },
  { id: "7d", label: "Last 7 days", range: () => [addDays(new Date(), -6), new Date()] },
  { id: "month", label: "This month", range: () => { const n = new Date(); return [new Date(n.getFullYear(), n.getMonth(), 1), n]; } },
  { id: "lastmonth", label: "Last month", range: () => { const n = new Date(); return [new Date(n.getFullYear(), n.getMonth() - 1, 1), new Date(n.getFullYear(), n.getMonth(), 0)]; } },
  { id: "30d", label: "Last 30 days", range: () => [addDays(new Date(), -29), new Date()] },
  { id: "year", label: "This year", range: () => { const n = new Date(); return [new Date(n.getFullYear(), 0, 1), n]; } },
  { id: "custom", label: "Custom", range: () => [addDays(new Date(), -29), new Date()] },
] as const;
type Preset = (typeof PRESETS)[number]["id"];

const WHO_LABEL: Record<Who, string> = { all: "everyone", van: "van salesmen", depot: "cashiers at the depot" };
const fieldClass = "mt-1 block min-h-11 rounded-xl border border-line bg-white px-3 text-sm text-ink";

export default function StaffPerformancePage() {
  const s = useSession();
  const [who, setWho] = useState<Who>("all");
  const [role, setRole] = useState("");
  const [preset, setPreset] = useState<Preset>("month");
  const [from, setFrom] = useState(() => { const n = new Date(); return ymd(new Date(n.getFullYear(), n.getMonth(), 1)); });
  const [to, setTo] = useState(() => ymd(new Date()));
  const [open, setOpen] = useState<number | null>(null);

  const pick = (id: Preset) => {
    setPreset(id);
    const [a, b] = PRESETS.find((p) => p.id === id)!.range();
    if (id !== "custom") { setFrom(ymd(a)); setTo(ymd(b)); }
  };

  const valid = !!from && !!to && from <= to;
  const q = useQuery({
    queryKey: ["staff-performance", who, role, from, to],
    enabled: valid,
    queryFn: () => api<Data>(`/staff-performance?from=${from}&to=${to}&where=${who}${role ? `&role_id=${role}` : ""}`),
    placeholderData: (prev) => prev,
  });
  const d = q.data;
  const T = d?.totals;

  if (!s.can("reports.view")) return <p className="text-sm text-ink-soft">You do not have access to staff performance.</p>;

  return (
    <div className="viz">
      <style>{CHART_CSS}</style>
      <PageHeader title="Staff performance" description="How much each person sold, their share of sales and what they sold: van salesmen, cashiers, or both, for any period." />

      <div className="mb-3">
        <Chips<Who>
          label="Who" value={who} onChange={(v) => { setWho(v); setOpen(null); }}
          options={[
            { value: "all", label: "Everyone" },
            { value: "van", label: "Van salesmen" },
            { value: "depot", label: "Cashiers (depot sales)" },
          ]}
        />
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-3 shadow-sm">
        <label className="text-xs font-medium text-ink-soft">Period
          <select value={preset} onChange={(e) => pick(e.target.value as Preset)} className={fieldClass}>
            {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-ink-soft">From
          <DateInput value={from} max={to} onChange={(v) => { setFrom(v); setPreset("custom"); }} className={fieldClass} />
        </label>
        <label className="text-xs font-medium text-ink-soft">To
          <DateInput value={to} min={from} onChange={(v) => { setTo(v); setPreset("custom"); }} className={fieldClass} />
        </label>
        {(d?.roles.length ?? 0) > 0 && (
          <label className="text-xs font-medium text-ink-soft">Role
            <select value={role} onChange={(e) => setRole(e.target.value)} className={fieldClass}>
              <option value="">Any role</option>
              {d!.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </label>
        )}
        {q.isFetching && <span className="pb-3 text-xs text-ink-soft">Updating…</span>}
      </div>

      {!valid && <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm">Pick a start date that is on or before the end date.</p>}
      {q.error && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-[#c23a3a]">{(q.error as Error).message}</p>}
      {d && <p className="mb-3 text-xs text-ink-soft">Sales by {WHO_LABEL[who]}, {formatDate(d.from)}{d.to !== d.from ? ` – ${formatDate(d.to)}` : ""}, compared with the {d.days} day{d.days === 1 ? "" : "s"} before ({formatDate(d.previous.from)}{d.previous.to !== d.previous.from ? ` – ${formatDate(d.previous.to)}` : ""}).</p>}

      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Total sales" value={T ? formatKobo(T.sales) : "…"} delta={d ? <Delta now={T!.sales} before={d.previous.sales} /> : undefined} />
        <Stat label="Orders" value={T ? T.orders.toLocaleString("en-NG") : "…"} delta={d ? <Delta now={T!.orders} before={d.previous.orders} /> : undefined} />
        <Stat label="Staff who sold" value={T ? String(T.staff) : "…"} hint={T && T.staff ? `${formatKobo(Math.round(T.sales / T.staff))} each on average` : undefined} />
        <Stat label="Still to pay" value={T ? formatKobo(T.credit) : "…"} tone={T && T.credit > 0 ? "amber" : "neutral"} hint={T ? `${formatKobo(T.collected)} collected` : undefined} />
      </div>

      {d && d.staff.length > 0 && (
        <div className="mb-5">
          <ChartCard title="Share of sales" sub="Each person's sales in the period" table={{ head: ["Staff", "Sales", "Share"], rows: d.staff.map((p) => [p.name, formatKobo(p.sales), `${p.share}%`]) }}>
            <RankBars items={d.staff.map((p) => ({ label: p.name, value: p.sales, note: `${p.share}% of sales · ${p.orders} order${p.orders === 1 ? "" : "s"}` }))} />
          </ChartCard>
        </div>
      )}

      <TableCard min="68rem">
        <thead className={theadClass}>
          <tr>
            <th scope="col" className={`${thClass} px-5`}>Staff</th>
            <th scope="col" className={`${thClass} text-right`}>Orders</th>
            <th scope="col" className={`${thClass} text-right`}>Sales</th>
            <th scope="col" className={`${thClass} text-right`}>Share</th>
            <th scope="col" className={`${thClass} text-right`}>vs before</th>
            <th scope="col" className={`${thClass} text-right`}>Average order</th>
            <th scope="col" className={`${thClass} text-right`}>Per day worked</th>
            <th scope="col" className={`${thClass} text-right`}>Still to pay</th>
            <th scope="col" className={`${thClass} text-right`}>Gross profit</th>
            <th><span className="sr-only">Products</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {!d && q.isLoading && <TableLoading cols={10} />}
          {q.error && !d && <TableError cols={10} message={(q.error as Error).message} />}
          {d?.staff.length === 0 && <TableEmpty cols={10} title="No sales in this period" hint="Try a longer period, or Everyone instead of one group." />}
          {d?.staff.map((p) => (
            <Fragment key={p.id}>
              <tr className="cursor-pointer" onClick={() => setOpen(open === p.id ? null : p.id)}>
                <td className="min-w-[15rem] px-5 py-3.5">
                  <span className="font-semibold">{p.name}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-1">
                    {p.roles.map((r) => <Badge key={r}>{r}</Badge>)}
                    {who === "all" && p.van_share > 0 && <Badge tone="warn">{p.van_share === 100 ? "Van" : `${p.van_share}% from van`}</Badge>}
                  </span>
                  {p.last_sale_at && <span className="mt-1 block whitespace-nowrap text-xs text-ink-soft">Last sale {formatDateTime(p.last_sale_at)}</span>}
                </td>
                <td className="px-4 py-3.5 text-right tabular-nums">{p.orders.toLocaleString("en-NG")}</td>
                <td className="px-4 py-3.5 text-right font-semibold tabular-nums">{formatKobo(p.sales)}</td>
                <td className="px-4 py-3.5 text-right">
                  <span className="font-semibold tabular-nums">{p.share}%</span>
                  <span className="mt-1 flex justify-end"><span className="block h-1.5 w-20 rounded-full bg-paper"><span className="block h-full rounded-full" style={{ width: `${Math.max(2, p.share)}%`, background: "var(--viz-brand)" }} /></span></span>
                </td>
                <td className="min-w-[8.5rem] px-4 py-3.5 text-right text-xs"><Delta now={p.sales} before={p.previous} /></td>
                <td className="px-4 py-3.5 text-right tabular-nums">{formatKobo(p.average)}</td>
                <td className="px-4 py-3.5 text-right tabular-nums">{formatKobo(p.per_day)}<span className="block text-xs text-ink-soft">{p.days} day{p.days === 1 ? "" : "s"}</span></td>
                <td className={`px-4 py-3.5 text-right tabular-nums ${p.credit > 0 ? "font-semibold text-amber-700" : "text-ink-soft"}`}>{p.credit > 0 ? formatKobo(p.credit) : "–"}</td>
                <td className="px-4 py-3.5 text-right tabular-nums">{formatKobo(p.profit)}{p.margin !== null && <span className="block text-xs text-ink-soft">{p.margin}% margin</span>}</td>
                <td className="px-4 py-3.5 text-right">
                  <button type="button" aria-expanded={open === p.id} className="text-sm font-semibold text-[#f40009] hover:underline">{open === p.id ? "Hide" : "Products"}</button>
                </td>
              </tr>
              {open === p.id && (
                <tr className="bg-paper/60">
                  <td colSpan={10} className="px-5 py-4">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">What {p.name} sold · {p.customers} customer{p.customers === 1 ? "" : "s"}{p.discounts > 0 ? ` · ${formatKobo(p.discounts)} given as discount` : ""}</p>
                    {p.products.length === 0 ? <p className="text-sm text-ink-soft">No products.</p> : (
                      <ul className="grid gap-x-8 gap-y-1.5 sm:grid-cols-2 xl:grid-cols-3">
                        {p.products.map((x) => (
                          <li key={x.name} className="flex items-baseline justify-between gap-3 border-b border-line py-1 text-sm">
                            <span className="min-w-0 truncate">{x.name} – <b>{x.qty}</b></span>
                            <span className="shrink-0 tabular-nums text-ink-soft">{formatKobo(x.sales)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </TableCard>
    </div>
  );
}

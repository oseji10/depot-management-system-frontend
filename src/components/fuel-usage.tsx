"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../lib/api";
import { formatKobo } from "../lib/format";

type Totals = { amount: number; litres: number; vouchers: number; average_price: number | null };
type Point = { key: string; amount: number; litres: number };
type Top = { name: string; litres: number; amount: number; vouchers: number };
type Usage = {
  label: string; from: string; to: string; by: "day" | "month";
  total: Totals; previous: Totals & { from: string; to: string };
  points: Point[]; top_people: Top[]; top_vehicles: Top[];
};

const PERIODS = [[1, "Last 1 month"], [3, "Last 3 months"], [6, "Last 6 months"], [12, "Last 1 year"]] as const;
const L = (n: number) => `${n.toLocaleString("en-NG", { maximumFractionDigits: 2 })} L`;
const monthName = (ym: string, style: "short" | "long" = "short") => new Date(`${ym}-01T00:00:00`).toLocaleDateString("en-NG", { month: style, year: style === "long" ? "numeric" : undefined });
const dayLabel = (ymd: string) => String(Number(ymd.slice(8, 10)));
const dmy = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`;
/** The last 24 calendar months, newest first, as YYYY-MM. */
const recentMonths = () => Array.from({ length: 24 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; });

function Change({ now, before }: { now: number; before: number }) {
  if (before <= 0) return null;
  const pct = Math.round(((now - before) / before) * 100);
  return <span className={pct > 0 ? "text-[#c23a3a]" : pct < 0 ? "text-green-700" : "text-ink-soft"}>{pct > 0 ? "▲" : pct < 0 ? "▼" : ""} {Math.abs(pct)}%</span>;
}

/** Fuel used over a chosen period (last 1/3/6/12 months) or one chosen month, compared with the period before it. */
export function FuelUsage() {
  const [period, setPeriod] = useState<number>(6);
  const [month, setMonth] = useState("");
  const q = useQuery({
    queryKey: ["fuel", "usage", month || period],
    queryFn: () => api<Usage>(`/fuel-usage?${month ? `month=${month}` : `period=${period}`}`),
    placeholderData: (prev) => prev,
  });
  if (q.isError) return null;
  const u = q.data;
  const max = Math.max(1, ...(u?.points ?? []).map((m) => m.litres));
  const prevName = month ? monthName(u?.previous.from.slice(0, 7) ?? month, "long") : "the period before";
  const chip = (on: boolean) => `rounded-lg px-3 py-1.5 text-sm ${on ? "bg-gradient-to-b from-[#ff3b3f] to-[#f40009] font-semibold text-white shadow-sm" : "text-ink-soft hover:bg-paper"}`;
  const many = (u?.points.length ?? 0) > 16;

  return (
    <section aria-labelledby="fuel-usage-title" className="mb-4 rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h2 id="fuel-usage-title" className="text-base font-semibold">Fuel usage</h2>
          <p className="text-xs text-ink-soft">{u ? `${u.label} · ${dmy(u.from)} – ${dmy(u.to)}` : "…"} · vouchers issued, less any voided</p>
        </div>
        <div role="group" aria-label="Period" className="inline-flex flex-wrap rounded-xl border border-line bg-white p-1">
          {PERIODS.map(([n, l]) => (
            <button key={n} type="button" aria-pressed={!month && period === n} onClick={() => { setMonth(""); setPeriod(n); }} className={chip(!month && period === n)}>{l.replace("Last ", "")}</button>
          ))}
        </div>
        <label className="sr-only" htmlFor="fuel-month">Analyse one month</label>
        <select id="fuel-month" value={month} onChange={(e) => setMonth(e.target.value)}
          className={`min-h-10 rounded-xl border px-3 text-sm ${month ? "border-[#f40009] font-semibold text-[#f40009]" : "border-line text-ink-soft"} bg-white`}>
          <option value="">Pick a month…</option>
          {recentMonths().map((m) => <option key={m} value={m}>{monthName(m, "long")}</option>)}
        </select>
      </div>

      <div className={`grid gap-5 lg:grid-cols-[1.4fr_1fr] ${q.isFetching ? "opacity-60" : ""}`}>
        <div>
          <dl className="mb-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div><dt className="text-ink-soft">Litres used</dt><dd className="mt-1 text-lg font-bold tabular-nums">{u ? L(u.total.litres) : "…"}</dd>
              {u && <dd className="text-xs text-ink-soft"><Change now={u.total.litres} before={u.previous.litres} /> {u.previous.litres > 0 && `vs ${prevName}`}</dd>}</div>
            <div><dt className="text-ink-soft">Amount</dt><dd className="mt-1 text-lg font-bold tabular-nums">{u ? formatKobo(u.total.amount) : "…"}</dd>
              {u && <dd className="text-xs text-ink-soft tabular-nums">Before: {formatKobo(u.previous.amount)}</dd>}</div>
            <div><dt className="text-ink-soft">Vouchers</dt><dd className="mt-1 text-lg font-bold tabular-nums">{u ? u.total.vouchers.toLocaleString("en-NG") : "…"}</dd>
              {u && <dd className="text-xs text-ink-soft tabular-nums">Before: {u.previous.vouchers.toLocaleString("en-NG")}</dd>}</div>
            <div><dt className="text-ink-soft">Average price</dt><dd className="mt-1 text-lg font-bold tabular-nums">{u?.total.average_price ? formatKobo(u.total.average_price) : "–"}</dd>
              <dd className="text-xs text-ink-soft">per litre</dd></div>
          </dl>

          {/* Litres per day (one month) or per month: value on hover. */}
          <div className={`flex h-36 items-end border-b border-line ${many ? "gap-0.5" : "gap-2"}`} role="img"
            aria-label={u ? `Litres used per ${u.by}: ${u.points.map((m) => `${u.by === "day" ? dmy(m.key) : monthName(m.key, "long")} ${L(m.litres)}`).join(", ")}` : "Loading"}>
            {(u?.points ?? []).map((m) => (
              <div key={m.key} className="group relative flex h-full flex-1 flex-col justify-end">
                <div className="mx-auto w-full max-w-12 rounded-t-[4px] bg-[#f40009]/70 transition group-hover:bg-[#f40009]"
                  style={{ height: `${m.litres > 0 ? Math.max((m.litres / max) * 100, 3) : 0}%` }} />
                <span className="pointer-events-none absolute -top-6 left-1/2 z-10 hidden -translate-x-1/2 rounded bg-ink px-1.5 py-0.5 text-[11px] whitespace-nowrap text-white group-hover:block">
                  {u?.by === "day" ? dmy(m.key) : monthName(m.key, "long")}: {L(m.litres)} · {formatKobo(m.amount)}
                </span>
              </div>
            ))}
          </div>
          <div className={`mt-1.5 flex text-center text-[11px] text-ink-soft ${many ? "gap-0.5" : "gap-2"}`}>
            {(u?.points ?? []).map((m, i) => (
              <span key={m.key} className="flex-1">{u?.by === "day" ? (i % (many ? 5 : 1) === 0 ? dayLabel(m.key) : "") : monthName(m.key)}</span>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <TopList title="Most fuel: people" rows={u?.top_people} />
          <TopList title="Most fuel: vehicles" rows={u?.top_vehicles} />
        </div>
      </div>
    </section>
  );
}

function TopList({ title, rows }: { title: string; rows?: Top[] }) {
  const max = Math.max(1, ...(rows ?? []).map((r) => r.litres));
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold tracking-wider text-ink-soft uppercase">{title}</h3>
      {!rows ? <p className="text-sm text-ink-soft">…</p> : rows.length === 0 ? <p className="text-sm text-ink-soft">No vouchers in this period.</p> : (
        <ol className="space-y-2">
          {rows.map((r) => (
            <li key={r.name} className="text-sm">
              <div className="flex justify-between gap-2"><span className="truncate">{r.name}</span><span className="shrink-0 font-semibold tabular-nums">{L(r.litres)}</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-paper"><div className="h-1.5 rounded-full bg-[#f40009]/70" style={{ width: `${(r.litres / max) * 100}%` }} /></div>
              <p className="mt-0.5 text-[11px] text-ink-soft tabular-nums">{formatKobo(r.amount)} · {r.vouchers} voucher{r.vouchers === 1 ? "" : "s"}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { formatKobo } from "../lib/format";

type Month = { month: string; amount: number; litres: number };
type Top = { name: string; litres: number; amount: number; vouchers: number };
type Usage = {
  months: Month[];
  this_month: Month & { vouchers: number; average_price: number | null };
  last_month: Month;
  top_people: Top[];
  top_vehicles: Top[];
};

const L = (n: number) => `${n.toLocaleString("en-NG", { maximumFractionDigits: 2 })} L`;
const monthName = (ym: string, long = false) => new Date(`${ym}-01T00:00:00`).toLocaleDateString("en-NG", { month: long ? "long" : "short" });

/** Fuel used over the last six months: litres per month, this month against last, and who/what used the most. */
export function FuelUsage() {
  const q = useQuery({ queryKey: ["fuel", "usage"], queryFn: () => api<Usage>("/fuel-usage") });
  if (q.isError) return null;
  const u = q.data;
  const max = Math.max(1, ...(u?.months ?? []).map((m) => m.litres));
  const change = u && u.last_month.litres > 0 ? Math.round(((u.this_month.litres - u.last_month.litres) / u.last_month.litres) * 100) : null;

  return (
    <section aria-labelledby="fuel-usage-title" className="mb-4 rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="fuel-usage-title" className="text-base font-semibold">Fuel usage</h2>
        <p className="text-xs text-ink-soft">Last 6 months · vouchers issued, less any voided</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <dl className="mb-4 grid grid-cols-3 gap-3 text-sm">
            <div><dt className="text-ink-soft">This month</dt><dd className="mt-1 text-lg font-bold tabular-nums">{u ? L(u.this_month.litres) : "…"}</dd>
              <dd className="text-xs text-ink-soft tabular-nums">{u ? `${formatKobo(u.this_month.amount)} · ${u.this_month.vouchers} voucher${u.this_month.vouchers === 1 ? "" : "s"}` : ""}</dd>
              {change !== null && <dd className={`text-xs ${change > 0 ? "text-[#c23a3a]" : "text-green-700"}`}>{change > 0 ? "▲" : change < 0 ? "▼" : ""} {Math.abs(change)}% vs last month</dd>}</div>
            <div><dt className="text-ink-soft">Last month</dt><dd className="mt-1 text-lg font-bold tabular-nums">{u ? L(u.last_month.litres) : "…"}</dd>
              <dd className="text-xs text-ink-soft tabular-nums">{u ? formatKobo(u.last_month.amount) : ""}</dd></div>
            <div><dt className="text-ink-soft">Average price</dt><dd className="mt-1 text-lg font-bold tabular-nums">{u?.this_month.average_price ? formatKobo(u.this_month.average_price) : "–"}</dd>
              <dd className="text-xs text-ink-soft">per litre, this month</dd></div>
          </dl>

          {/* Litres per month: one bar each, value on hover and in the label under it. */}
          <div className="flex h-36 items-end gap-2 border-b border-line" role="img" aria-label={u ? `Litres used per month: ${u.months.map((m) => `${monthName(m.month, true)} ${L(m.litres)}`).join(", ")}` : "Loading"}>
            {(u?.months ?? Array.from({ length: 6 }, (_, i) => ({ month: String(i), litres: 0, amount: 0 }))).map((m, i, all) => (
              <div key={m.month} className="group relative flex h-full flex-1 flex-col justify-end">
                <div title={u ? `${monthName(m.month, true)}: ${L(m.litres)} · ${formatKobo(m.amount)}` : undefined}
                  className={`mx-auto w-full max-w-12 rounded-t-[4px] transition ${i === all.length - 1 ? "bg-[#f40009]" : "bg-[#f40009]/35 group-hover:bg-[#f40009]/60"} ${u ? "" : "animate-pulse bg-line"}`}
                  style={{ height: `${Math.max(u ? (m.litres / max) * 100 : 30, m.litres > 0 ? 3 : 0)}%` }} />
                {u && m.litres > 0 && <span className="pointer-events-none absolute -top-5 left-1/2 hidden -translate-x-1/2 rounded bg-ink px-1.5 py-0.5 text-[11px] whitespace-nowrap text-white group-hover:block">{L(m.litres)}</span>}
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex gap-2 text-center text-[11px] text-ink-soft">
            {(u?.months ?? []).map((m) => <span key={m.month} className="flex-1">{monthName(m.month)}</span>)}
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
      {!rows ? <p className="text-sm text-ink-soft">…</p> : rows.length === 0 ? <p className="text-sm text-ink-soft">No vouchers in the last 6 months.</p> : (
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

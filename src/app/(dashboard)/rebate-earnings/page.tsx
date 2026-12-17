"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { AreaChart, CHART_CSS, ChartCard, RankBars } from "../../../components/charts";
import { DateInput } from "../../../components/date-input";
import { Badge, PageHeader, Stat, TableCard, TableEmpty, TableError, TableLoading, theadClass, thClass } from "../../../components/ui";
import { api } from "../../../lib/api";
import { formatKobo } from "../../../lib/format";
import { REBATE_LABEL, REBATE_TONE } from "../../../lib/status";
import type { RebateEarnings } from "../../../lib/types";

const monthLabel = (ym: string) => new Date(`${ym}-01T00:00:00`).toLocaleDateString("en-NG", { month: "short", year: "2-digit" });
const cases = (n: number) => new Intl.NumberFormat("en-NG", { maximumFractionDigits: 1 }).format(n);

const yearStart = () => `${new Date().getFullYear()}-01-01`;
const today = () => new Date().toISOString().slice(0, 10);

/**
 * What the business has earned from rebates over a period, and how much of it has actually been paid.
 * A rebate is earned when its claim is approved and received when it is settled, so the two are kept apart.
 */
export default function RebateEarningsPage() {
  const [from, setFrom] = useState(yearStart);
  const [to, setTo] = useState(today);

  const q = useQuery({
    queryKey: ["rebate-earnings", from, to],
    queryFn: () => api<RebateEarnings>(`/rebate-earnings?from=${from}&to=${to}`),
  });
  const d = q.data;
  const T = d?.totals;

  return (
    <div className="mx-auto">
      <style>{CHART_CSS}</style>
      <PageHeader
        title="Rebate earnings"
        description="What your purchases from Coca-Cola have earned you back over a period, and how much of it has been paid."
        action={
          <div className="flex items-center gap-1.5 rounded-xl border border-line bg-white px-2">
            <DateInput aria-label="From" value={from} max={to} onChange={setFrom} className="min-h-10 bg-transparent text-sm" />
            <span className="text-ink-soft">–</span>
            <DateInput aria-label="To" value={to} min={from} onChange={setTo} className="min-h-10 bg-transparent text-sm" />
          </div>
        }
      />

      {q.error && <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-[#c23a3a]">{(q.error as Error).message}</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Earned" value={formatKobo(T?.earned ?? 0)} tone="green"
          note={T ? `${T.claims} month${T.claims === 1 ? "" : "s"} claimed · ${cases(T.cases)} cases` : undefined} />
        <Stat label="Paid to you" value={formatKobo(T?.settled ?? 0)} tone="good" note="Settled by cash or credit note" />
        <Stat label="Still owed to you" value={formatKobo(T?.awaiting_settlement ?? 0)} tone={T?.awaiting_settlement ? "amber" : "neutral"}
          note="Approved but not yet settled" />
        <Stat label="Rate earned" value={T ? `${T.rate}%` : "–"} tone="blue"
          note={T ? `on ${formatKobo(T.eligible)} of qualifying purchases` : undefined} />
      </div>

      {!!T?.draft && (
        <p className="mt-3 rounded-xl border border-line bg-paper px-4 py-3 text-sm text-ink-soft">
          A further <b>{formatKobo(T.draft)}</b> has been worked out but not approved yet, so it is not counted above.
        </p>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <ChartCard wide title="Rebate earned by month" value={formatKobo(T?.earned ?? 0)} sub={d ? `${d.from} to ${d.to}` : undefined}
          table={{ head: ["Month", "Rebate"], rows: (d?.months ?? []).map((m) => [monthLabel(m.month), formatKobo(m.rebate)]) }}>
          <AreaChart name="Rebate" points={(d?.months ?? []).map((m) => ({ label: monthLabel(m.month), value: m.rebate }))} />
        </ChartCard>
        <ChartCard wide title="Which product groups earned it" sub="Rebate by category, over the whole period"
          table={{ head: ["Category", "Cases", "Rebate"], rows: (d?.by_category ?? []).map((c) => [c.name, cases(c.cases), formatKobo(c.rebate)]) }}>
          <RankBars empty="No approved rebates in this period."
            items={(d?.by_category ?? []).map((c) => ({ label: c.name, value: c.rebate, note: `${cases(c.cases)} cases` }))} />
        </ChartCard>
      </div>

      <h2 className="mt-8 mb-3 text-sm font-semibold tracking-wide text-ink-soft uppercase">Month by month</h2>
      <TableCard min="52rem">
        <thead className={theadClass}>
          <tr>
            <th scope="col" className={`${thClass} px-5`}>Month</th>
            <th scope="col" className={thClass}>Cluster</th>
            <th scope="col" className={`${thClass} text-right`}>Cases</th>
            <th scope="col" className={`${thClass} text-right`}>Qualifying purchases</th>
            <th scope="col" className={`${thClass} text-right`}>Rate</th>
            <th scope="col" className={`${thClass} text-right`}>Rebate</th>
            <th scope="col" className={thClass}>Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {q.isLoading && <TableLoading cols={7} />}
          {q.error && <TableError cols={7} message={(q.error as Error).message} />}
          {d?.periods.length === 0 && <TableEmpty cols={7} title="No rebates in this period" hint="Calculate a month under Rebates to claim one." />}
          {d?.periods.map((p) => (
            <tr key={p.id} className="transition-colors hover:bg-[#fff5f5]">
              <td className="px-5 py-3.5 font-semibold">
                <Link href={`/rebates/view?id=${p.id}`} className="hover:underline">{monthLabel(p.period)}</Link>
                <span className="block text-xs font-normal text-ink-soft">{p.number}</span>
              </td>
              <td className="px-4 py-3.5">{p.cluster}</td>
              <td className="px-4 py-3.5 text-right tabular-nums">{cases(p.cases)}</td>
              <td className="px-4 py-3.5 text-right tabular-nums">{formatKobo(p.eligible)}</td>
              <td className="px-4 py-3.5 text-right tabular-nums">{p.rate}%</td>
              <td className="px-4 py-3.5 text-right font-semibold tabular-nums">{formatKobo(p.rebate)}</td>
              <td className="px-4 py-3.5">
                <Badge tone={REBATE_TONE[p.status]}>{REBATE_LABEL[p.status]}</Badge>
                {p.settled_on && <span className="block text-xs text-ink-soft">{p.settlement_method === "credit_note" ? "credit note" : "paid"} {p.settled_on}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </TableCard>

      <p className="mt-3 text-xs text-ink-soft">
        A rebate counts as earned once its month has been approved, and as paid once it has been settled. Months still
        being worked out, and any that were cancelled, are left out of the totals above.
      </p>
    </div>
  );
}

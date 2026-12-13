"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { withSuspense } from "../../../../components/suspense-page";
import { Badge, Chips, PageHeader, Pager, Stat, theadClass, thClass } from "../../../../components/ui";
import { useIdParam } from "../../../../hooks/id-param";
import { api } from "../../../../lib/api";
import { formatDateTime, formatKobo } from "../../../../lib/format";
import { formatQty, unitLabel } from "../../../../lib/units";
import type { Product } from "../../../../lib/types";

type Stats = {
  product: Product;
  days: number;
  from: string;
  sales: { units: number; revenue: number; cost: number | null; profit: number | null; orders: number; customers: number; average_price: number | null; last_sold_at: string | null };
  months: { month: string; units: number; revenue: number }[];
  by_unit: { unit: string; quantity: number; revenue: number }[];
  top_customers: { id: number | null; name: string; units: number; revenue: number }[];
  stock: { on_hand: number; other: number; days_cover: number | null; by_warehouse: { warehouse: string; is_van: boolean; saleable: number; other: number }[] };
  movement: { received: number; returned: number; adjusted: number; last_received_at: string | null };
};

const RANGES = [30, 90, 180, 365];
const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-NG", { month: "short" });

/** One product's statistics: sales, profit, stock and who buys it. Opened from the chart icon on the Products table. */
function ProductStatsPage() {
  const id = useIdParam();
  const [days, setDays] = useState(90);
  const q = useQuery({ queryKey: ["products", id, "stats", days], queryFn: () => api<Stats>(`/products/${id}/stats?days=${days}`), enabled: !!id });
  const d = q.data;
  const p = d?.product;
  const packs = (p?.units ?? []).filter((u) => u.is_active && !u.is_base && !u.is_group && u.unit).map((u) => ({ name: u.unit!.name, factor: u.factor }));
  const qty = (n: number) => formatQty(n, p?.base_unit?.name ?? null, null, packs);
  // Prices are quoted per the biggest variation (the way it is normally sold), not per piece.
  const top = packs.length ? packs.reduce((a, b) => (b.factor > a.factor ? b : a)) : null;

  return (
    <div className="mx-auto">
      <p className="mb-2 text-sm"><Link href="/products" className="font-semibold text-[#f40009] hover:underline">← Products</Link></p>
      <PageHeader
        title={p ? p.name : "Product statistics"}
        description={p ? [p.sku, p.category?.name, p.brand].filter(Boolean).join(" · ") : "Loading…"}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-line bg-white p-1 shadow-sm" role="radiogroup" aria-label="Period">
              {RANGES.map((r) => (
                <button key={r} type="button" role="radio" aria-checked={days === r} onClick={() => setDays(r)}
                  className={`min-h-9 rounded-lg px-3 text-sm font-semibold transition ${days === r ? "bg-[#f40009] text-white" : "text-ink-soft hover:text-ink"}`}>
                  {r === 365 ? "1 year" : `${r} days`}
                </button>
              ))}
            </div>
            {id && <Link href={`/products/history?id=${id}`} className="inline-flex min-h-11 items-center rounded-xl border border-line bg-white px-4 text-sm font-semibold shadow-sm hover:bg-paper">Stock history</Link>}
          </div>
        }
      />

      {q.isError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-[#c23a3a]">{(q.error as Error).message}</p>}
      {q.isLoading && <p className="text-sm text-ink-soft">Loading statistics…</p>}

      {d && p && (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label={`Sales, last ${d.days} days`} value={formatKobo(d.sales.revenue)} note={`${d.sales.orders} order${d.sales.orders === 1 ? "" : "s"} · ${d.sales.customers} customer${d.sales.customers === 1 ? "" : "s"}`} />
            <Stat label="Quantity sold" value={qty(d.sales.units)} tone="blue" note={d.sales.average_price !== null ? `Average ${formatKobo(d.sales.average_price * (top?.factor ?? 1))} per ${top?.name ?? p.base_unit?.name ?? "unit"}` : "Not sold in this period"} />
            {d.sales.profit !== null
              ? <Stat label="Gross profit" value={formatKobo(d.sales.profit)} tone={d.sales.profit < 0 ? "rose" : "green"} note={d.sales.revenue > 0 ? `${Math.round((d.sales.profit / d.sales.revenue) * 100)}% margin · cost ${formatKobo(d.sales.cost ?? 0)}` : undefined} />
              : <Stat label="Last sold" value={d.sales.last_sold_at ? formatDateTime(d.sales.last_sold_at) : "Never"} tone="green" />}
            <Stat label="In stock now" value={qty(d.stock.on_hand)} tone={d.stock.on_hand <= 0 ? "rose" : "amber"}
              note={d.stock.days_cover !== null ? `About ${d.stock.days_cover} day${d.stock.days_cover === 1 ? "" : "s"} of sales at the recent rate` : d.stock.other ? `${qty(d.stock.other)} damaged or set aside` : undefined} />
          </div>

          <MonthlyChart months={d.months} qty={qty} />

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm">
              <h3 className="border-b border-line px-4 py-3 text-sm font-semibold">How it sells (last {d.days} days)</h3>
              <table className="w-full text-left text-sm">
                <thead className={theadClass}><tr><th className={thClass}>Sold as</th><th className={`${thClass} text-right`}>Quantity</th><th className={`${thClass} text-right`}>Sales</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {d.by_unit.length === 0 ? <tr><td colSpan={3} className="px-4 py-6 text-center text-ink-soft">No sales in this period.</td></tr>
                    : d.by_unit.map((u) => (
                      <tr key={u.unit}><td className="px-4 py-2.5">{unitLabel(u.unit) || "Single"}</td><td className="px-4 py-2.5 text-right tabular-nums">{u.quantity.toLocaleString("en-NG")}</td><td className="px-4 py-2.5 text-right tabular-nums">{formatKobo(u.revenue)}</td></tr>
                    ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm">
              <h3 className="border-b border-line px-4 py-3 text-sm font-semibold">Top customers (last {d.days} days)</h3>
              <table className="w-full text-left text-sm">
                <thead className={theadClass}><tr><th className={thClass}>Customer</th><th className={`${thClass} text-right`}>Quantity</th><th className={`${thClass} text-right`}>Sales</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {d.top_customers.length === 0 ? <tr><td colSpan={3} className="px-4 py-6 text-center text-ink-soft">No sales in this period.</td></tr>
                    : d.top_customers.map((c) => (
                      <tr key={c.id ?? "walk-in"}>
                        <td className="px-4 py-2.5">{c.id ? <Link href={`/customers/view?id=${c.id}`} className="font-medium hover:text-[#f40009]">{c.name}</Link> : <span className="text-ink-soft">{c.name}</span>}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{qty(c.units)}</td><td className="px-4 py-2.5 text-right tabular-nums">{formatKobo(c.revenue)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm">
              <h3 className="border-b border-line px-4 py-3 text-sm font-semibold">Where the stock is</h3>
              <table className="w-full text-left text-sm">
                <thead className={theadClass}><tr><th className={thClass}>Warehouse or van</th><th className={`${thClass} text-right`}>Saleable</th><th className={`${thClass} text-right`}>Damaged / set aside</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {d.stock.by_warehouse.length === 0 ? <tr><td colSpan={3} className="px-4 py-6 text-center text-ink-soft">No stock anywhere.</td></tr>
                    : d.stock.by_warehouse.map((w) => (
                      <tr key={w.warehouse}><td className="px-4 py-2.5">{w.warehouse} {w.is_van && <Badge tone="neutral">Van</Badge>}</td><td className="px-4 py-2.5 text-right tabular-nums">{qty(w.saleable)}</td><td className="px-4 py-2.5 text-right tabular-nums text-ink-soft">{w.other ? qty(w.other) : "–"}</td></tr>
                    ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm">
              <h3 className="border-b border-line px-4 py-3 text-sm font-semibold">Stock in and out (last {d.days} days)</h3>
              <dl className="divide-y divide-line text-sm">
                {[
                  ["Received from suppliers", qty(d.movement.received)],
                  ["Last received", d.movement.last_received_at ? formatDateTime(d.movement.last_received_at) : "Never"],
                  ["Returned by customers", qty(d.movement.returned)],
                  ["Adjusted or counted", `${d.movement.adjusted > 0 ? "+" : d.movement.adjusted < 0 ? "−" : ""}${qty(Math.abs(d.movement.adjusted))}`],
                  ["Last sold", d.sales.last_sold_at ? formatDateTime(d.sales.last_sold_at) : "Never"],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 px-4 py-2.5"><dt className="text-ink-soft">{k}</dt><dd className="font-medium tabular-nums">{v}</dd></div>
                ))}
              </dl>
            </div>
          </div>
          <ProductSales productId={id} qty={qty} />
        </div>
      )}
    </div>
  );
}

type SaleRow = { sale_id: number; number: string; sold_at: string; status: "completed" | "void"; voided_at: string | null; void_reason: string | null; customer: string | null; seller: string | null; base: number; unit_price: number; line_total: number };
type SalesPage = { data: SaleRow[]; current_page: number; last_page: number; total: number; counts: { completed: number; completed_value: number; void: number; void_value: number } };

/** Every sale of this product, newest first, voided ones too (marked, with the reason). */
function ProductSales({ productId, qty }: { productId: string; qty: (n: number) => string }) {
  const [status, setStatus] = useState<"" | "completed" | "void">("");
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ["products", productId, "sales", status, page],
    queryFn: () => api<SalesPage>(`/products/${productId}/sales?${new URLSearchParams({ page: String(page), ...(status ? { status } : {}) })}`),
    enabled: !!productId,
    placeholderData: (prev) => prev,
  });
  const d = q.data;
  const c = d?.counts;
  // Opened from Archived products (…#sales): scroll to this list once it has loaded.
  const loaded = !!d;
  useEffect(() => {
    if (loaded && window.location.hash === "#sales") document.getElementById("sales")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [loaded]);

  return (
    <section id="sales" className="scroll-mt-24 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h2 className="font-semibold">Every sale <span className="font-normal text-ink-soft">· all time, voided ones included</span></h2>
        <Chips<"" | "completed" | "void"> label="Which sales" value={status} onChange={(v) => { setStatus(v); setPage(1); }}
          options={[{ value: "", label: "All", count: c ? c.completed + c.void : undefined }, { value: "completed", label: "Completed", count: c?.completed }, { value: "void", label: "Voided", count: c?.void }]} />
      </div>
      {c && (c.completed > 0 || c.void > 0) && (
        <p className="border-b border-line px-4 py-2 text-xs text-ink-soft">{formatKobo(c.completed_value)} in completed sales{c.void > 0 ? ` · ${formatKobo(c.void_value)} in voided sales (not counted)` : ""}</p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-left text-sm">
          <thead className={theadClass}>
            <tr><th className={`${thClass} px-4`}>Sale</th><th className={thClass}>Customer</th><th className={thClass}>Sold by</th><th className={`${thClass} text-right`}>Quantity</th><th className={`${thClass} text-right`}>Amount</th><th className={thClass}>Status</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {q.isLoading && <tr><td colSpan={6} className="px-4 py-6 text-center text-ink-soft">Loading sales…</td></tr>}
            {q.error && <tr><td colSpan={6} className="px-4 py-6 text-center text-[#c23a3a]">{(q.error as Error).message}</td></tr>}
            {d && d.data.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-ink-soft">{status === "void" ? "No voided sales." : "Never sold."}</td></tr>}
            {d?.data.map((r, i) => (
              <tr key={`${r.sale_id}-${i}`} className={r.status === "void" ? "bg-paper/60" : ""}>
                <td className="px-4 py-2.5"><Link href={`/sales/view?id=${r.sale_id}`} className="font-mono text-xs font-bold text-[#f40009] hover:underline">{r.number}</Link><span className="block text-xs text-ink-soft">{formatDateTime(r.sold_at)}</span></td>
                <td className="px-4 py-2.5">{r.customer ?? <span className="text-ink-soft">Walk-in</span>}</td>
                <td className="px-4 py-2.5 text-ink-soft">{r.seller ?? "–"}</td>
                <td className={`px-4 py-2.5 text-right tabular-nums ${r.status === "void" ? "text-ink-soft line-through" : ""}`}>{qty(r.base)}</td>
                <td className={`px-4 py-2.5 text-right tabular-nums ${r.status === "void" ? "text-ink-soft line-through" : "font-semibold"}`}>{formatKobo(r.line_total)}</td>
                <td className="px-4 py-2.5">{r.status === "void"
                  ? <><Badge tone="bad">Voided</Badge>{(r.void_reason || r.voided_at) && <span className="mt-0.5 block max-w-56 text-xs text-ink-soft">{r.void_reason}{r.voided_at ? ` · ${formatDateTime(r.voided_at)}` : ""}</span>}</>
                  : <Badge tone="good">Completed</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {d && d.last_page > 1 && <div className="px-4 pb-3"><Pager page={page} last={d.last_page} total={d.total} current={d.data.length} setPage={setPage} /></div>}
    </section>
  );
}

/** Sales per month for the last 12 months, as bars; hover or tap a bar for the figures. */
function MonthlyChart({ months, qty }: { months: Stats["months"]; qty: (n: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...months.map((m) => m.revenue));
  const W = 720, H = 200, PAD = 28, gap = 8;
  const bw = (W - PAD * 2 - gap * (months.length - 1)) / months.length;
  const shown = hover !== null ? months[hover] : null;

  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
        <h3 className="text-sm font-semibold">Sales by month (last 12 months)</h3>
        <p className="text-xs text-ink-soft tabular-nums" aria-live="polite">
          {shown ? `${new Date(`${shown.month}-01T00:00:00`).toLocaleDateString("en-NG", { month: "long", year: "numeric" })}: ${formatKobo(shown.revenue)} · ${qty(shown.units)} sold` : "Hover a bar for details"}
        </p>
      </div>
      <div className="px-2 py-3">
        <svg viewBox={`0 0 ${W} ${H + 24}`} className="h-auto w-full" role="img" aria-label="Sales by month">
          {[0.5, 1].map((f) => (
            <line key={f} x1={PAD} x2={W - PAD} y1={H - (H - 16) * f} y2={H - (H - 16) * f} stroke="currentColor" className="text-line" strokeDasharray="3 4" />
          ))}
          <line x1={PAD} x2={W - PAD} y1={H} y2={H} stroke="currentColor" className="text-line" />
          {months.map((m, i) => {
            const h = m.revenue > 0 ? Math.max(3, ((H - 16) * m.revenue) / max) : 0;
            const x = PAD + i * (bw + gap);
            return (
              <g key={m.month} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => setHover(i)}>
                <rect x={x - gap / 2} y={0} width={bw + gap} height={H + 24} fill="transparent" />
                {h > 0 && <rect x={x} y={H - h} width={bw} height={h} rx={4} fill="#f40009" opacity={hover === null || hover === i ? 1 : 0.35} />}
                <text x={x + bw / 2} y={H + 16} textAnchor="middle" className="fill-ink-soft text-[11px]">{monthName(m.month)}</text>
                <title>{`${m.month}: ${formatKobo(m.revenue)}`}</title>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export default withSuspense(ProductStatsPage);

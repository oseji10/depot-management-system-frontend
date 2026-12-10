"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { api } from "../lib/api";
import { formatDate, formatDateTime, formatNaira } from "../lib/format";
import type { Pack } from "../lib/types";
import { MOVEMENT_LABEL, STATUS_LABEL, formatQty } from "../lib/units";
import { Badge, Modal } from "./ui";

type Detail = {
  product: { id: number; name: string; sku: string; size_label: string | null; category: string | null; base_unit: string | null; pack: Pack | null; packs: Pack[] };
  where: { warehouse: string | null; saleable: number; damaged: number; expired: number }[];
  supply: {
    receipt_id: number; number: string; received_on: string; status: "posted" | "reversed"; supplier: string | null; supplier_reference: string | null; warehouse: string | null;
    unit: string | null; factor: number; delivered: number; accepted: number; damaged: number; rejected: number; accepted_base: number; unit_cost: number | null; value: number | null;
  }[];
  supply_summary: { deliveries: number; received_base: number; value: number | null; last_received_on: string | null; suppliers: string[] };
  movements: { id: number; at: string; type: string; status: string; quantity: number; reference: string | null; warehouse: string | null; user: string | null }[];
};

/** One product from the Stock on hand page: where it is, every delivery of it (supply history) and its latest movements. */
export function StockProductPanel({ productId, name, onClose }: { productId: number; name: string; onClose: () => void }) {
  const [tab, setTab] = useState<"supply" | "moves">("supply");
  const q = useQuery({ queryKey: ["stock-product", productId], queryFn: () => api<Detail>(`/stock/products/${productId}`) });
  const d = q.data;
  const qty = (n: number) => (d ? formatQty(n, d.product.base_unit, d.product.pack, d.product.packs) : String(n));
  const total = d ? d.where.reduce((n, w) => n + w.saleable, 0) : 0;

  return (
    <Modal title={name} onClose={onClose} wide>
      {q.isPending ? <p className="text-sm text-ink-soft">Loading…</p> : q.isError ? <p className="text-sm text-[#c23a3a]">{(q.error as Error).message}</p> : d && (
        <div className="space-y-5">
          <p className="-mt-2 text-sm text-ink-soft">{[d.product.sku, d.product.size_label, d.product.category].filter(Boolean).join(" · ")}</p>

          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Saleable now" value={qty(total)} note={d.where.length > 1 ? `in ${d.where.length} warehouses` : d.where[0]?.warehouse ?? "Nothing in stock"} />
            <Stat label="Deliveries" value={d.supply_summary.deliveries.toLocaleString("en-NG")} note={d.supply_summary.last_received_on ? `Last on ${formatDate(d.supply_summary.last_received_on)}` : "None yet"} />
            <Stat label="Received in all" value={qty(d.supply_summary.received_base)} note={d.supply_summary.value !== null ? `Worth ${formatNaira(d.supply_summary.value)}` : d.supply_summary.suppliers.join(", ") || "–"} />
          </div>

          {d.where.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold">Where it is</h3>
              <div className="overflow-x-auto rounded-2xl border border-line">
                <table className="w-full min-w-[28rem] text-left text-sm">
                  <thead className="bg-[#fff5f5] text-[11px] tracking-wider text-ink-soft uppercase">
                    <tr><th className="px-4 py-2 font-medium">Warehouse</th><th className="px-4 py-2 text-right font-medium">Saleable</th><th className="px-4 py-2 text-right font-medium">Damaged</th><th className="px-4 py-2 text-right font-medium">Expired</th></tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {d.where.map((w, i) => (
                      <tr key={i}>
                        <td className="px-4 py-2.5">{w.warehouse ?? "–"}</td>
                        <td className="px-4 py-2.5 text-right font-medium">{qty(w.saleable)}</td>
                        <td className="px-4 py-2.5 text-right">{w.damaged ? qty(w.damaged) : <span className="text-ink-soft">–</span>}</td>
                        <td className="px-4 py-2.5 text-right">{w.expired ? qty(w.expired) : <span className="text-ink-soft">–</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div role="tablist" aria-label="Details" className="inline-flex rounded-xl border border-line bg-surface p-1 text-sm shadow-sm">
                {([["supply", "Supply history"], ["moves", "Latest movements"]] as const).map(([k, label]) => (
                  <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                    className={`rounded-lg px-3 py-1.5 ${tab === k ? "bg-gradient-to-b from-[#ff3b3f] to-[#f40009] font-semibold text-white shadow-sm" : "text-ink-soft"}`}>{label}</button>
                ))}
              </div>
              <Link href={`/products/history?id=${d.product.id}`} className="text-sm font-semibold text-[#f40009] hover:underline">Full stock history →</Link>
            </div>

            {tab === "supply" ? (
              d.supply.length === 0 ? <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-ink-soft">No deliveries of this product have been received yet.</p> : (
                <div className="overflow-x-auto rounded-2xl border border-line">
                  <table className="w-full min-w-[42rem] text-left text-sm">
                    <thead className="bg-[#fff5f5] text-[11px] tracking-wider text-ink-soft uppercase">
                      <tr>
                        <th className="px-3 py-2 font-medium">Date</th><th className="px-3 py-2 font-medium">Receipt</th><th className="px-3 py-2 font-medium">Supplier</th>
                        <th className="px-3 py-2 text-right font-medium">Received</th><th className="px-3 py-2 text-right font-medium">Damaged / rejected</th>
                        {d.supply.some((x) => x.unit_cost !== null) && <><th className="px-3 py-2 text-right font-medium">Cost</th><th className="px-3 py-2 text-right font-medium">Value</th></>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {d.supply.map((x) => (
                        <tr key={`${x.receipt_id}-${x.number}-${x.accepted}-${x.factor}`} className={x.status === "reversed" ? "text-ink-soft" : ""}>
                          <td className="px-3 py-2.5 whitespace-nowrap">{formatDate(x.received_on)}</td>
                          <td className="px-3 py-2.5">
                            <Link href={`/goods-receipts/view?id=${x.receipt_id}`} className="font-medium whitespace-nowrap text-[#f40009] hover:underline">{x.number}</Link>
                            {x.status === "reversed" && <span className="ml-1.5"><Badge tone="bad">Reversed</Badge></span>}
                            <span className="block text-xs text-ink-soft">{[x.warehouse, x.supplier_reference].filter(Boolean).join(" · ")}</span>
                          </td>
                          <td className="px-3 py-2.5">{x.supplier ?? "–"}</td>
                          <td className="px-3 py-2.5 text-right font-medium whitespace-nowrap">{qty(x.accepted_base)}</td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">{x.damaged || x.rejected ? `${x.damaged ? qty(x.damaged * x.factor) : "0"} / ${x.rejected ? qty(x.rejected * x.factor) : "0"}` : <span className="text-ink-soft">–</span>}</td>
                          {x.unit_cost !== null && <>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">{formatNaira(x.unit_cost)}{x.unit && <span className="block text-xs text-ink-soft">per {x.unit.toLowerCase()}</span>}</td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">{x.value !== null ? formatNaira(x.value) : "–"}</td>
                          </>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : (
              d.movements.length === 0 ? <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-ink-soft">No stock movements yet.</p> : (
                <div className="overflow-x-auto rounded-2xl border border-line">
                  <table className="w-full min-w-[40rem] text-left text-sm">
                    <thead className="bg-[#fff5f5] text-[11px] tracking-wider text-ink-soft uppercase">
                      <tr><th className="px-4 py-2 font-medium">When</th><th className="px-4 py-2 font-medium">What</th><th className="px-4 py-2 font-medium">Document</th><th className="px-4 py-2 font-medium">Warehouse</th><th className="px-4 py-2 text-right font-medium">Quantity</th></tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {d.movements.map((m) => (
                        <tr key={m.id}>
                          <td className="px-4 py-2.5 whitespace-nowrap text-ink-soft">{formatDateTime(m.at)}</td>
                          <td className="px-4 py-2.5">{MOVEMENT_LABEL[m.type] ?? m.type}{m.status !== "saleable" && <span className="ml-1 text-xs text-ink-soft">({STATUS_LABEL[m.status]?.toLowerCase() ?? m.status})</span>}</td>
                          <td className="px-4 py-2.5">{m.reference ?? "–"}{m.user && <span className="block text-xs text-ink-soft">{m.user}</span>}</td>
                          <td className="px-4 py-2.5">{m.warehouse ?? "–"}</td>
                          <td className={`px-4 py-2.5 text-right font-medium whitespace-nowrap ${m.quantity < 0 ? "text-[#c23a3a]" : "text-green-700"}`}>{m.quantity > 0 ? "+" : ""}{qty(m.quantity)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </section>
        </div>
      )}
    </Modal>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <p className="text-xs font-medium text-ink-soft">{label}</p>
      <p className="mt-1 text-xl font-bold tracking-tight break-words">{value}</p>
      <p className="mt-0.5 truncate text-xs text-ink-soft">{note}</p>
    </div>
  );
}

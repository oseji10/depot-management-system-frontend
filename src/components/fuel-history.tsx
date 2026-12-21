"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../lib/api";
import { formatDate, formatKobo } from "../lib/format";
import { useSession } from "../hooks/session";
import { DateInput } from "./date-input";
import { Badge, Button, ErrorNote, Field, Modal, Stat, TableEmpty, TableError, TableLoading } from "./ui";

type StationSummary = {
  id: number; name: string; location: string | null; is_active: boolean; tracks_litres: boolean;
  topped_up: number; topped_up_litres: number; top_ups: number; used: number; used_litres: number; vouchers: number;
  left: number; left_litres: number; last_top_up: string | null;
};
type Entry = {
  id: number; type: "top_up" | "redeemed" | "reversal"; amount: number; litres: number | null; entry_date: string; method: string | null; reference: string | null;
  /** Set on a top-up that has been taken back off the station. */
  reversed_at?: string | null; reverse_reason?: string | null;
  station?: { id: number; name: string }; creator?: { id: number; name: string } | null;
  voucher?: { id: number; number: string; recipient_name: string | null; driver?: { id: number; name: string } | null } | null;
};
type History = {
  from: string; to: string; stations: StationSummary[];
  totals: { topped_up: number; topped_up_litres: number; top_ups: number; used: number; used_litres: number; vouchers: number; left: number; left_litres: number };
  entries: { data: Entry[]; current_page: number; last_page: number; total: number };
};

const L = (n: number) => `${n.toLocaleString("en-NG", { maximumFractionDigits: 2 })} L`;
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const TYPE: Record<Entry["type"], { label: string; tone: "good" | "neutral" | "warn" }> = {
  top_up: { label: "Top-up", tone: "good" },
  redeemed: { label: "Voucher", tone: "neutral" },
  reversal: { label: "Voucher voided", tone: "warn" },
};

/** Top-ups, vouchers drawn and what is left, for every fuel station, over a period. */
export function FuelHistory({ stations }: { stations: { id: number; name: string }[] }) {
  const today = new Date();
  const [from, setFrom] = useState(ymd(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(ymd(today));
  const [station, setStation] = useState("");
  const [undo, setUndo] = useState<Entry | null>(null);
  const canManage = useSession().can("fuel.manage");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ["fuel", "history", from, to, station, type, page],
    queryFn: () => api<History>(`/fuel-history?from=${from}&to=${to}&page=${page}${station ? `&fuel_station_id=${station}` : ""}${type ? `&type=${type}` : ""}`),
  });
  const d = q.data;
  const th = "px-4 py-2.5 font-medium";
  const head = "border-b border-line bg-[#fff5f5] text-[11px] tracking-wider text-ink-soft uppercase";
  const sel = "min-h-11 rounded-xl border border-line bg-white px-3 text-sm shadow-sm";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-3 shadow-sm">
        <label className="sr-only" htmlFor="fh-station">Station</label>
        <select id="fh-station" value={station} onChange={(e) => { setStation(e.target.value); setPage(1); }} className={sel}>
          <option value="">All stations</option>
          {stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <label className="sr-only" htmlFor="fh-type">Kind</label>
        <select id="fh-type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} className={sel}>
          <option value="">Top-ups and vouchers</option>
          <option value="top_up">Top-ups only</option>
          <option value="redeemed">Vouchers only</option>
          <option value="reversal">Voided vouchers only</option>
        </select>
        <DateInput aria-label="From" value={from} max={to} onChange={(v) => { if (v) { setFrom(v); setPage(1); } }} className={sel} />
        <span className="text-ink-soft">–</span>
        <DateInput aria-label="To" value={to} min={from} onChange={(v) => { if (v) { setTo(v); setPage(1); } }} className={sel} />
      </div>

      {d && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Topped up in this period" value={formatKobo(d.totals.topped_up)} note={`${L(d.totals.topped_up_litres)} · ${d.totals.top_ups} top-up${d.totals.top_ups === 1 ? "" : "s"}`} />
          <Stat label="Used in this period" value={formatKobo(d.totals.used)} tone="amber" note={`${L(d.totals.used_litres)} · ${d.totals.vouchers} voucher${d.totals.vouchers === 1 ? "" : "s"}`} />
          <Stat label="Left with the stations now" value={formatKobo(d.totals.left)} tone="blue" note={L(d.totals.left_litres)} />
        </div>
      )}

      <div className="relative overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm">
        <table className="w-full min-w-[52rem] text-left text-sm">
          <thead className={head}>
            <tr><th className={th}>Station</th><th className={`${th} text-right`}>Topped up</th><th className={`${th} text-right`}>Used</th><th className={`${th} text-right`}>Left now</th><th className={th}>Last top-up</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {q.isLoading ? <TableLoading cols={5} /> : q.error ? <TableError cols={5} message={(q.error as Error).message} />
              : (d?.stations.length ?? 0) === 0 ? <TableEmpty cols={5} title="No fuel stations" />
              : d!.stations.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3"><p className="font-medium">{s.name}{!s.is_active && <span className="ml-2"><Badge tone="neutral">Switched off</Badge></span>}</p>{s.location && <p className="text-xs text-ink-soft">{s.location}</p>}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatKobo(s.topped_up)}<span className="block text-xs text-ink-soft">{L(s.topped_up_litres)} · {s.top_ups} top-up{s.top_ups === 1 ? "" : "s"}</span></td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatKobo(s.used)}<span className="block text-xs text-ink-soft">{L(s.used_litres)} · {s.vouchers} voucher{s.vouchers === 1 ? "" : "s"}</span></td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatKobo(s.left)}<span className="block text-xs font-normal text-ink-soft">{s.tracks_litres ? L(s.left_litres) : "Litres not tracked"}</span></td>
                  <td className="px-4 py-3">{s.last_top_up ? formatDate(s.last_top_up) : <span className="text-ink-soft">Never</span>}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      <div className="relative overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm">
        <h3 className="border-b border-line px-4 py-3 text-sm font-semibold">Every top-up and voucher ({d ? `${formatDate(d.from)} – ${formatDate(d.to)}` : "…"})</h3>
        <table className="w-full min-w-[52rem] text-left text-sm">
          <thead className={head}>
            <tr><th className={th}>Date</th><th className={th}>Station</th><th className={th}>What</th><th className={th}>Details</th><th className={`${th} text-right`}>Litres</th><th className={`${th} text-right`}>Amount</th><th className={`${th} text-right`}><span className="sr-only">Correct</span></th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {q.isLoading ? <TableLoading cols={7} /> : (d?.entries.data.length ?? 0) === 0 ? <TableEmpty cols={7} title="Nothing in this period" hint="Change the dates or the station." />
              : d!.entries.data.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDate(e.entry_date)}</td>
                  <td className="px-4 py-3">{e.station?.name}</td>
                  <td className="px-4 py-3"><Badge tone={TYPE[e.type]?.tone ?? "neutral"}>{TYPE[e.type]?.label ?? e.type}</Badge></td>
                  <td className="px-4 py-3 text-xs text-ink-soft">
                    {e.type === "top_up"
                      ? [e.method === "cash" ? "Paid in cash" : e.method === "bank" ? "Paid by bank" : null, e.reference, e.creator ? `by ${e.creator.name}` : null].filter(Boolean).join(" · ")
                      : [e.voucher?.number ?? e.reference, e.voucher?.driver?.name ?? e.voucher?.recipient_name].filter(Boolean).join(" · ")}
                  </td>
                  <td className={`px-4 py-3 text-right tabular-nums ${e.amount < 0 ? "" : "text-emerald-700"}`}>{e.litres !== null ? `${e.litres > 0 ? "+" : ""}${L(e.litres)}` : "–"}</td>
                  <td className={`px-4 py-3 text-right font-semibold tabular-nums ${e.amount < 0 ? "" : "text-emerald-700"}`}>{e.amount > 0 ? "+" : "−"}{formatKobo(Math.abs(e.amount))}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {e.type === "top_up" && (e.reversed_at
                      ? <span className="text-xs text-ink-soft" title={e.reverse_reason ?? undefined}>Taken back</span>
                      : canManage && <Button size="sm" variant="secondary" onClick={() => setUndo(e)}>Take back</Button>)}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        {undo && <TakeBackModal entry={undo} onClose={() => setUndo(null)} />}
        {d && d.entries.last_page > 1 && (
          <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-3 text-sm text-ink-soft">
            <span>Page {d.entries.current_page} of {d.entries.last_page} · {d.entries.total} entries</span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <Button variant="secondary" size="sm" disabled={page >= d.entries.last_page} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Take a top-up back off a station.
 *
 * Topping up the wrong station is easy to do and there was no way back from it: the litres simply sat on the wrong
 * station's books. This puts the money and the litres back, and leaves the original on the history marked as undone.
 */
function TakeBackModal({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: () => api(`/fuel-entries/${entry.id}/reverse`, { method: "POST", body: { reason: reason.trim() } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["fuel"] }); onClose(); },
  });

  return (
    <Modal title="Take back this top-up" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-4">
        <p className="text-sm text-ink-soft">
          {formatKobo(entry.amount)}{entry.litres ? ` and ${L(entry.litres)}` : ""} goes back off {entry.station?.name ?? "this station"}.
          The top-up stays on the history with your reason, so the books show what happened. If vouchers have already
          drawn on it, void those first.
        </p>
        <Field label="Why is it being taken back?" value={reason} onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Topped up the wrong station" required autoFocus />
        {save.error && <ErrorNote>{(save.error as Error).message}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Leave it</Button>
          <Button type="submit" variant="danger" busy={save.isPending} disabled={reason.trim().length < 3}>Take it back</Button>
        </div>
      </form>
    </Modal>
  );
}

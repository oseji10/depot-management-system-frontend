"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { Badge, Button, Chips, ErrorNote, Field, ICON, Modal, MoneyField, PageHeader, SelectField, Stat, Svg, TableEmpty, TableError, TableLoading } from "../../../components/ui";
import { useSession } from "../../../hooks/session";
import { api } from "../../../lib/api";
import { formatDateTime, formatKobo, nairaToKobo } from "../../../lib/format";

type Advance = { id: number; number: string; amount: number; method: string; note: string | null; issued_by: string | null; issued_at: string };
type HandBack = { id: number; number: string; amount: number; method: string; note: string | null; received_by: string | null; received_at: string };

type Row = {
  trip_id: number;
  trip: string | null;
  trip_status: string | null;
  opened_at: string | null;
  closed_at: string | null;
  driver_id: number;
  driver: string | null;
  issued: number;
  spent: number;
  returned: number;
  balance: number;
  can_collect: boolean;
  status: "holding" | "settled" | "over" | "closed";
  advances: Advance[];
  hand_backs: HandBack[];
};

type Totals = { issued: number; spent: number; returned: number; out: number; owed_to_drivers: number; drivers: number };

const STATUS: Record<Row["status"], { label: string; tone: "neutral" | "good" | "warn" | "bad" }> = {
  holding: { label: "Holding money", tone: "warn" },
  settled: { label: "Nothing left", tone: "good" },
  over: { label: "Spent over", tone: "bad" },
  closed: { label: "Trip closed", tone: "neutral" },
};

const FILTERS = [
  { value: "holding", label: "Holding money" },
  { value: "over", label: "Spent over" },
  { value: "settled", label: "Nothing left" },
  { value: "closed", label: "Closed trips" },
  { value: "all", label: "Everyone" },
] as const;

export default function ImprestPage() {
  const s = useSession();
  const qc = useQueryClient();
  const manage = s.can("imprest.manage");

  const [status, setStatus] = useState<(typeof FILTERS)[number]["value"]>("holding");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [collecting, setCollecting] = useState<Row | null>(null);

  const params = new URLSearchParams({ status, ...(q ? { q } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) });
  const list = useQuery({
    queryKey: ["imprests", status, q, from, to],
    queryFn: () => api<{ data: Row[]; totals: Totals }>(`/imprests?${params}`),
  });

  const rows = list.data?.data ?? [];
  const t = list.data?.totals;
  const th = "px-4 py-2.5 font-medium";
  const head = "border-b border-line bg-[#fff5f5] text-[11px] tracking-wider text-ink-soft uppercase";

  return (
    <>
      <PageHeader
        title="Imprest"
        description="Running money handed to drivers for a trip. What they spend on the road comes off it, and whatever is left is taken back here or at check-in — until then it is the depot's money in someone else's pocket."
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Out with drivers" value={formatKobo(t?.out ?? 0)} tone="amber" note={`${t?.drivers ?? 0} driver${t?.drivers === 1 ? "" : "s"} in this list`} />
        <Stat label="Given" value={formatKobo(t?.issued ?? 0)} note="Over the trips shown" />
        <Stat label="Spent on the road" value={formatKobo(t?.spent ?? 0)} note="Logged as expenses" />
        <Stat label="Handed back" value={formatKobo(t?.returned ?? 0)} tone="green" note="Taken off drivers so far" />
      </div>

      {!!t?.owed_to_drivers && (
        <p className="mb-4 rounded-xl bg-[#fff5f5] px-4 py-3 text-sm font-semibold text-[#a50006]">
          {formatKobo(t.owed_to_drivers)} is owed back to drivers who spent more than they were given.
        </p>
      )}

      <div className="mb-3 flex flex-wrap items-end gap-3">
        <Chips label="Show" value={status} onChange={setStatus} options={FILTERS.map((f) => ({ value: f.value, label: f.label }))} />
        <div className="ml-auto flex flex-wrap items-end gap-2">
          <Field label="Driver or trip" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" />
          <Field label="Given from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Field label="to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm">
        <table className="w-full min-w-[56rem] text-sm">
          <thead className={head}>
            <tr className="text-left">
              <th className={th}>Driver</th>
              <th className={th}>Trip</th>
              <th className={`${th} text-right`}>Given</th>
              <th className={`${th} text-right`}>Spent</th>
              <th className={`${th} text-right`}>Handed back</th>
              <th className={`${th} text-right`}>Still holding</th>
              <th className={th}>Status</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {list.isLoading && <TableLoading cols={8} />}
            {list.error && <TableError cols={8} message={(list.error as Error).message} />}
            {!list.isLoading && !list.error && rows.length === 0 && (
              <TableEmpty cols={8} title="Nobody is holding running money"
                hint={status === "holding" ? "Imprest shows here from the moment it is given until the driver hands it back." : "Nothing matches what you are looking for."} />
            )}
            {rows.map((r) => (
              <Fragment key={r.trip_id}>
                <tr className="border-b border-line/60 last:border-0">
                  <td className={`${th} font-semibold`}>{r.driver ?? "—"}</td>
                  <td className={`${th} text-ink-soft`}>
                    {r.trip ?? "—"}
                    <span className="block text-xs">{r.opened_at ? `Opened ${formatDateTime(r.opened_at)}` : ""}</span>
                  </td>
                  <td className={`${th} text-right tabular-nums`}>{formatKobo(r.issued)}</td>
                  <td className={`${th} text-right tabular-nums text-ink-soft`}>{formatKobo(r.spent)}</td>
                  <td className={`${th} text-right tabular-nums text-ink-soft`}>{formatKobo(r.returned)}</td>
                  <td className={`${th} text-right font-bold tabular-nums ${r.balance < 0 ? "text-[#c23a3a]" : ""}`}>{formatKobo(r.balance)}</td>
                  <td className={th}><Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge></td>
                  <td className={`${th} text-right whitespace-nowrap`}>
                    <button type="button" onClick={() => setOpen(open === r.trip_id ? null : r.trip_id)}
                      className="mr-3 text-xs font-semibold text-ink-soft hover:text-ink">
                      {open === r.trip_id ? "Hide" : "Details"}
                    </button>
                    {manage && r.can_collect && <Button onClick={() => setCollecting(r)}>Take it back</Button>}
                  </td>
                </tr>
                {open === r.trip_id && (
                  <tr className="border-b border-line/60 bg-paper/60">
                    <td colSpan={8} className="px-4 py-3">
                      <div className="grid gap-5 md:grid-cols-2">
                        <div>
                          <p className="mb-1.5 text-[11px] font-semibold tracking-wider text-ink-soft uppercase">What he was given</p>
                          <ul className="space-y-1 text-sm">
                            {r.advances.map((a) => (
                              <li key={a.id} className="flex justify-between gap-3">
                                <span className="min-w-0">
                                  <span className="font-medium">{formatKobo(a.amount)}</span>
                                  <span className="text-ink-soft"> · {a.method === "cash" ? "Cash" : "Bank"} · {a.issued_by ?? "—"}</span>
                                  {a.note && <span className="block text-xs text-ink-soft">{a.note}</span>}
                                </span>
                                <span className="shrink-0 text-xs text-ink-soft">{formatDateTime(a.issued_at)}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <p className="mb-1.5 text-[11px] font-semibold tracking-wider text-ink-soft uppercase">What he handed back</p>
                          {r.hand_backs.length === 0 ? (
                            <p className="text-sm text-ink-soft">Nothing yet.</p>
                          ) : (
                            <ul className="space-y-1 text-sm">
                              {r.hand_backs.map((h) => (
                                <li key={h.id} className="flex justify-between gap-3">
                                  <span className="min-w-0">
                                    <span className="font-medium">{formatKobo(h.amount)}</span>
                                    <span className="text-ink-soft"> · {h.method === "cash" ? "Cash" : "Bank"} · taken by {h.received_by ?? "—"}</span>
                                    {h.note && <span className="block text-xs text-ink-soft">{h.note}</span>}
                                  </span>
                                  <span className="shrink-0 text-xs text-ink-soft">{formatDateTime(h.received_at)}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {collecting && (
        <CollectModal row={collecting} onClose={() => setCollecting(null)}
          onDone={() => { setCollecting(null); void qc.invalidateQueries({ queryKey: ["imprests"] }); }} />
      )}
    </>
  );
}

/** Recording what a driver handed over, which puts the money back in the drawer and on the books at that moment. */
function CollectModal({ row, onClose, onDone }: { row: Row; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [note, setNote] = useState("");

  const save = useMutation({
    mutationFn: () => api(`/trips/${row.trip_id}/imprest/collect`, {
      method: "POST",
      body: { amount: nairaToKobo(amount), method, note: note || null },
    }),
    onSuccess: onDone,
  });

  const kobo = nairaToKobo(amount);
  const tooMuch = kobo > row.balance;

  return (
    <Modal title={`Take money back from ${row.driver ?? "the driver"}`} onClose={onClose}>
      <div className="space-y-4 px-6 py-5">
        {save.error && <ErrorNote>{(save.error as Error).message}</ErrorNote>}

        <div className="rounded-xl bg-paper px-4 py-3 text-sm">
          <div className="flex justify-between text-ink-soft"><span>Given on {row.trip}</span><span className="tabular-nums">{formatKobo(row.issued)}</span></div>
          <div className="mt-1 flex justify-between text-ink-soft"><span>Spent on the road</span><span className="tabular-nums">{formatKobo(row.spent)}</span></div>
          {row.returned > 0 && <div className="mt-1 flex justify-between text-ink-soft"><span>Already handed back</span><span className="tabular-nums">{formatKobo(row.returned)}</span></div>}
          <div className="mt-1.5 flex justify-between border-t border-line pt-1.5 font-bold"><span>He is holding</span><span className="tabular-nums">{formatKobo(row.balance)}</span></div>
        </div>

        <MoneyField label="How much is he handing back?" value={amount} onChange={setAmount} autoFocus
          hint={`Leave him with the rest, or take the whole ${formatKobo(row.balance)}.`}
          error={tooMuch ? "That is more than he is holding." : undefined} />

        <SelectField label="Where is it going?" value={method} onChange={setMethod}
          options={[{ value: "cash", label: "Cash, into the drawer" }, { value: "bank", label: "Bank" }]} />

        <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Handed in at the depot" />

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={kobo <= 0 || tooMuch || save.isPending}>
            <Svg d={ICON.check} /> {save.isPending ? "Saving…" : "Take it back"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { formatKobo } from "../lib/format";
import { Button, ErrorNote, Modal } from "./ui";

type Row = {
  trip_id: number;
  trip: string;
  opened_at: string | null;
  driver: string | null;
  issued_by: string[];
  advances: number;
  last_issued_at: string | null;
  issued: number;
  spent: number;
  balance: number;
};

const day = (v: string | null) =>
  v ? new Date(v).toLocaleDateString("en-NG", { day: "numeric", month: "short" }) : "—";

/**
 * Who is holding the depot's running money.
 *
 * The figure on the card is no use on its own — the question it raises is always "out with whom?", and the next one
 * is "who gave it to them?". Both are answered here, per driver, with what they have already spent out of it, so
 * the office can chase the right person.
 */
export function ImprestOutModal({ onClose }: { onClose: () => void }) {
  const q = useQuery({
    queryKey: ["imprests", "out"],
    queryFn: () => api<{ data: Row[]; total: number }>("/imprests/out"),
  });

  const rows = q.data?.data ?? [];

  return (
    <Modal title="Imprest out with drivers" onClose={onClose}>
      <div className="px-6 py-5">
        {q.isLoading && <p className="py-8 text-center text-sm text-ink-soft">Looking up who is holding what…</p>}
        {q.error && <ErrorNote>{(q.error as Error).message}</ErrorNote>}

        {!q.isLoading && !q.error && rows.length === 0 && (
          <div className="py-8 text-center">
            <p className="font-semibold">No running money is out</p>
            <p className="mt-1 text-sm text-ink-soft">Every driver has settled up. Imprest shows here while a trip is still open.</p>
          </div>
        )}

        {rows.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-[11px] font-semibold tracking-wider text-ink-soft uppercase">
                    <th className="py-2 pr-3">Driver</th>
                    <th className="py-2 pr-3">Trip</th>
                    <th className="py-2 pr-3">Given by</th>
                    <th className="py-2 pr-3 text-right">Given</th>
                    <th className="py-2 pr-3 text-right">Spent</th>
                    <th className="py-2 text-right">Still holding</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.trip_id} className="border-b border-line/60 last:border-0">
                      <td className="py-2.5 pr-3 font-semibold">{r.driver ?? "—"}</td>
                      <td className="py-2.5 pr-3 text-ink-soft">
                        {r.trip}
                        <span className="block text-xs">Opened {day(r.opened_at)}</span>
                      </td>
                      <td className="py-2.5 pr-3 text-ink-soft">
                        {r.issued_by.length ? r.issued_by.join(", ") : "—"}
                        {r.advances > 1 && <span className="block text-xs">{r.advances} advances, last {day(r.last_issued_at)}</span>}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{formatKobo(r.issued)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-ink-soft">{formatKobo(r.spent)}</td>
                      <td className={`py-2.5 text-right font-bold tabular-nums ${r.balance < 0 ? "text-[#c23a3a]" : ""}`}>{formatKobo(r.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
              <span className="text-sm font-semibold">Out with drivers</span>
              <span className="text-lg font-bold tabular-nums">{formatKobo(q.data?.total ?? 0)}</span>
            </div>
            {rows.some((r) => r.balance < 0) && (
              <p className="mt-2 text-xs text-ink-soft">A figure in red means the driver spent more than he was given; the depot owes him the difference when the trip closes.</p>
            )}
          </>
        )}

        <div className="mt-4 flex justify-end">
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </div>
      </div>
    </Modal>
  );
}

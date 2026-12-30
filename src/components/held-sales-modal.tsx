"use client";

import { Button, ICON, Modal, Svg } from "./ui";
import { formatKobo } from "../lib/format";
import { heldFor, type Held } from "../lib/held-sales";

/**
 * The sales waiting at this till, so one can be picked up again.
 *
 * What is on screen is what tells two holds apart: who it is for, what is on it, what it comes to, how they were
 * going to pay, and how long they have been waiting. That last one matters most — a customer whose transfer went
 * through ten minutes ago should not be the one still standing there.
 */
export function HeldSalesModal<T>({
  held, busy, onClose, onResume, onDiscard,
}: {
  held: Held<T>[];
  /** Whether the till has a sale in it right now, which will be put on hold to make room. */
  busy: boolean;
  onClose: () => void;
  onResume: (id: string) => void;
  onDiscard: (id: string) => void;
}) {
  return (
    <Modal title="Sales on hold" onClose={onClose}>
      <div className="space-y-3 px-6 py-5">
        {busy && held.length > 0 && (
          <p className="rounded-xl bg-[#fff8e6] px-3 py-2 text-xs font-semibold text-amber-800">
            The sale in the till now goes on hold too, so you can come back to it.
          </p>
        )}

        {held.length === 0 ? (
          <div className="py-8 text-center">
            <p className="font-semibold">Nothing is on hold</p>
            <p className="mt-1 text-sm text-ink-soft">
              Put a sale on hold when a customer needs time — paying by transfer, or gone to fetch money — and serve the next person meanwhile.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {held.map((h) => (
              <li key={h.id} className="rounded-xl border border-line px-3 py-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{h.label}</p>
                    <p className="mt-0.5 text-xs text-ink-soft">
                      {h.items} item{h.items === 1 ? "" : "s"} · {formatKobo(h.total)}
                      {h.paying ? ` · ${h.paying}` : ""}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-soft">Held {heldFor(h.at)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button" onClick={() => onDiscard(h.id)}
                      aria-label={`Discard the sale on hold for ${h.label}`}
                      className="text-xs font-semibold text-[#c23a3a] hover:underline"
                    >Discard</button>
                    <Button onClick={() => onResume(h.id)}><Svg d={ICON.cart} /> Pick up</Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="flex justify-end pt-1">
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </div>
      </div>
    </Modal>
  );
}

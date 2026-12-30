"use client";

import { useMemo, useState } from "react";
import { Button, ICON, Modal, Svg, inputClass } from "./ui";
import { formatKobo, koboToInput, nairaToKobo } from "../lib/format";

/** One thing a discount can be given on: the whole bill, or a single product on it. */
export type DiscountTarget = { key: string; label: string; detail?: string; list: number; charged: number };

export type DiscountChoice =
  | { on: "purchase"; off: number }
  | { on: "line"; key: string; price: number };

/**
 * Giving a discount, the way a depot gives one.
 *
 * A cashier does not think in unit prices: she thinks "take five hundred naira off" or "give him five percent". So
 * that is what this asks for, and it works out the price itself. The two kinds are kept apart on purpose, because
 * they mean different things on the receipt and in the books: money off one product changes what that product cost,
 * and money off the purchase is one figure off the bill, which is how a round number is settled with a regular.
 */
export function DiscountModal({
  lines, goods, current, onClose, onApply,
}: {
  lines: DiscountTarget[];
  /** What the goods come to before anything is taken off the purchase. */
  goods: number;
  /** What is already off the purchase, so it can be changed or taken away. */
  current: number;
  onClose: () => void;
  onApply: (choice: DiscountChoice | null) => void;
}) {
  const [on, setOn] = useState<"purchase" | "line">("purchase");
  const [lineKey, setLineKey] = useState(lines[0]?.key ?? "");
  const [how, setHow] = useState<"amount" | "percent">("amount");
  const [value, setValue] = useState(current > 0 ? koboToInput(current) : "");

  const line = lines.find((l) => l.key === lineKey);
  // A discount off one product is worked out against its list price, so giving the same discount twice does not
  // keep cutting into a price that was already cut.
  const base = on === "purchase" ? goods : (line?.list ?? 0);

  const off = useMemo(() => {
    const typed = value.trim();
    if (!typed) return 0;
    if (how === "percent") {
      const pct = Math.min(100, Math.max(0, parseFloat(typed) || 0));
      return Math.round((base * pct) / 100);
    }
    return Math.min(base, nairaToKobo(typed));
  }, [value, how, base]);

  const tooMuch = off > base;
  const after = Math.max(0, base - off);
  const everything = base > 0 && off >= base;

  const apply = () => {
    if (off <= 0 || tooMuch || everything) return;
    if (on === "purchase") onApply({ on: "purchase", off });
    // A line is stored as what each one is sold for, which is what the sale is made of, so the discount is worked
    // out per unit and the panel says so.
    else if (line) onApply({ on: "line", key: line.key, price: Math.max(0, line.list - off) });
  };

  return (
    <Modal title="Give a discount" onClose={onClose}>
      <div className="space-y-5 px-6 py-5">
        <div>
          <p className="mb-2 text-xs font-semibold tracking-wide text-ink-soft uppercase">What is the discount on?</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {([["purchase", "The whole purchase", "One amount off the bill"], ["line", "One product", "Only that item's price changes"]] as const).map(([k, title, note]) => (
              <button
                key={k} type="button" onClick={() => setOn(k)} disabled={k === "line" && lines.length === 0}
                className={`rounded-xl border px-3 py-2.5 text-left transition disabled:opacity-40 ${on === k ? "border-[#f40009] bg-[#fff5f5]" : "border-line hover:border-ink-soft"}`}
              >
                <span className="block text-sm font-semibold">{title}</span>
                <span className="block text-xs text-ink-soft">{note}</span>
              </button>
            ))}
          </div>
        </div>

        {on === "line" && (
          <div>
            <label htmlFor="discount-line" className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-soft uppercase">Which product?</label>
            <select id="discount-line" value={lineKey} onChange={(e) => setLineKey(e.target.value)} className={`${inputClass} w-full`}>
              {lines.map((l) => (
                <option key={l.key} value={l.key}>{l.label}{l.detail ? ` · ${l.detail}` : ""} — {formatKobo(l.list)} each</option>
              ))}
            </select>
          </div>
        )}

        <div>
          <p className="mb-2 text-xs font-semibold tracking-wide text-ink-soft uppercase">How much?</p>
          <div className="flex items-stretch gap-2">
            <div className="flex shrink-0 overflow-hidden rounded-xl border border-line">
              {([["amount", "₦"], ["percent", "%"]] as const).map(([k, sign]) => (
                <button
                  key={k} type="button" onClick={() => { setHow(k); setValue(""); }}
                  className={`w-12 text-sm font-bold transition ${how === k ? "bg-[#f40009] text-white" : "bg-white text-ink-soft hover:bg-paper"}`}
                >{sign}</button>
              ))}
            </div>
            <input
              autoFocus inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && apply()}
              aria-label={how === "percent" ? "Percent off" : "Amount off"}
              placeholder={how === "percent" ? "5" : "500"}
              className={`${inputClass} w-full text-right text-lg font-semibold tabular-nums`}
            />
          </div>
        </div>

        {/* What it comes to, so nobody has to work it out in their head. */}
        <div className="rounded-xl bg-paper px-4 py-3 text-sm">
          <div className="flex justify-between text-ink-soft"><span>{on === "purchase" ? "Goods" : "This product, each"}</span><span className="tabular-nums">{formatKobo(base)}</span></div>
          <div className="mt-1 flex justify-between text-ink-soft"><span>Discount</span><span className="tabular-nums">−{formatKobo(off)}</span></div>
          <div className="mt-1.5 flex justify-between border-t border-line pt-1.5 font-bold"><span>{on === "purchase" ? "Customer pays" : "New price each"}</span><span className="tabular-nums">{formatKobo(after)}</span></div>
        </div>

        {everything && <p className="text-sm font-semibold text-[#c23a3a]">A discount cannot take the whole amount off. Give the goods out on a stock adjustment instead.</p>}

        <div className="flex flex-wrap items-center justify-end gap-2">
          {current > 0 && on === "purchase" && (
            <Button variant="ghost" onClick={() => { onApply(null); onClose(); }}>Take the discount off</Button>
          )}
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={apply} disabled={off <= 0 || everything}><Svg d={ICON.check} /> Apply discount</Button>
        </div>
      </div>
    </Modal>
  );
}

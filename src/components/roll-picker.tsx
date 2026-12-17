"use client";

import { ROLL_LABEL, setRoll, useRoll, type Roll } from "../lib/paper";

/**
 * Which till roll this machine prints on. Set once per counter: the choice stays on the machine, so the Jeje
 * counter can print 58mm while Loko prints 80mm without anyone changing anything at sale time.
 */
export function RollPicker({ className = "" }: { className?: string }) {
  const roll = useRoll();

  return (
    <div role="group" aria-label="Till roll width" className={`inline-flex rounded-xl border border-line bg-white p-1 text-sm print:hidden ${className}`}>
      {(["80", "58"] as Roll[]).map((k) => (
        <button key={k} type="button" aria-pressed={roll === k} onClick={() => setRoll(k)}
          title={`Print on a ${k}mm roll. Remembered on this machine.`}
          className={`rounded-lg px-3 py-1.5 ${roll === k ? "bg-ink font-semibold text-white" : "text-ink-soft hover:bg-paper"}`}>
          {ROLL_LABEL[k]}
        </button>
      ))}
    </div>
  );
}

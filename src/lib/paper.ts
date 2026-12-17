"use client";

import { useSyncExternalStore } from "react";

/**
 * Which till roll this machine prints on.
 *
 * A depot can have a different printer at each counter: Loko runs an 80mm XPrinter XP-80T, the new Jeje counter a
 * 58mm XP-58IIT. The roll belongs to the machine the printer is plugged into, not to the branch or the user, so the
 * choice is kept on the machine and every slip printed from it comes out the right width.
 *
 * Printable strips: 80mm paper prints across 72mm, 58mm paper across 48mm. Printing an 80mm layout on 58mm paper is
 * what cuts the right-hand side off the totals.
 */
export type Roll = "80" | "58";

const KEY = "depot.printer.roll";

export const ROLL_LABEL: Record<Roll, string> = { "80": "80mm roll", "58": "58mm roll" };

/** How wide the paper is, and how much of it the printer can actually put ink on. */
export const ROLL: Record<Roll, { paper: string; print: string; margin: string; font: string; small: string }> = {
  "80": { paper: "80mm", print: "72mm", margin: "4mm", font: "12px", small: "11px" },
  "58": { paper: "58mm", print: "48mm", margin: "2mm", font: "10px", small: "9px" },
};

export function getRoll(): Roll {
  if (typeof window === "undefined") return "80";
  try {
    return localStorage.getItem(KEY) === "58" ? "58" : "80";
  } catch {
    return "80";
  }
}

const listeners = new Set<() => void>();

export function setRoll(roll: Roll) {
  try {
    localStorage.setItem(KEY, roll);
  } catch {
    /* private mode: the choice lasts for this session only */
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  // Another tab on the same machine changing it counts too.
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) fn(); };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(fn); window.removeEventListener("storage", onStorage); };
}

/** The roll this machine prints on, kept in step across every slip open on screen. */
export function useRoll(): Roll {
  return useSyncExternalStore(subscribe, getRoll, () => "80");
}

/**
 * The print rules for a slip laid out as a till receipt. `cls` is the class on the slip itself.
 *
 * Everything else on the page is taken out of the layout rather than merely hidden, so a slip never drags a blank
 * sheet after it.
 */
export function rollCss(roll: Roll, cls: string): string {
  const r = ROLL[roll];

  return `@media print {
  @page { size: ${r.paper} auto; margin: 0; }
  html, body { width: ${r.paper} !important; margin: 0 !important; background: #fff !important; }
  .${cls} { width: ${r.print} !important; max-width: ${r.print} !important; margin: 0 ${r.margin} !important; padding: 2mm 0 10mm !important; font-size: ${r.font} !important; line-height: 1.25 !important; color: #000 !important; break-inside: avoid; }
  .${cls} * { color: #000 !important; border-color: #000 !important; }
  .${cls} img { filter: grayscale(1) contrast(1.6); image-rendering: crisp-edges; }
  .${cls} .text-xs, .${cls} .text-\\[11px\\] { font-size: ${r.small} !important; }
  .${cls} .whitespace-nowrap { white-space: normal !important; }
}`;
}

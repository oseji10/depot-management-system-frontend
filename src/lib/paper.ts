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
  // The same geometry twice: once for the printer, once for the off-screen copy whose height decides the page
  // length. Measuring it at any other width would give the wrong length.
  return `@media print {
  html, body { width: ${ROLL[roll].paper} !important; margin: 0 !important; background: #fff !important; }
${slipRules(roll, cls, "")}
}
.paper-measure { width: ${ROLL[roll].paper}; display: flow-root; }
${slipRules(roll, cls, ".paper-measure ")}`;
}

/** The printed shape of a till slip: how wide, how small the type, how the figures wrap. */
function slipRules(roll: Roll, cls: string, at: string): string {
  const r = ROLL[roll];

  return `  ${at}.${cls} { width: ${r.print} !important; max-width: ${r.print} !important; margin: 0 ${r.margin} !important; padding: 2mm 0 4mm !important; font-size: ${r.font} !important; line-height: 1.25 !important; color: #000 !important; break-inside: avoid; }
  ${at}.${cls} * { color: #000 !important; border-color: #000 !important; }
  ${at}.${cls} img { filter: grayscale(1) contrast(1.6); image-rendering: crisp-edges; }
  ${at}.${cls} .text-xs, ${at}.${cls} .text-\\[11px\\] { font-size: ${r.small} !important; }
  ${at}.${cls} .whitespace-nowrap { white-space: normal !important; }`;
}


/**
 * Print a slip at exactly its own length.
 *
 * `@page { size: 80mm auto }` looks right and does nothing: a page size takes one or two lengths, never `auto`, so
 * the browser throws the whole rule away and the printer falls back to its own default page — which is how a short
 * receipt came out followed by a long blank feed, and how a gate pass got torn through its signature block. Both
 * printers behave the same way because it was never the printer.
 *
 * So the length is measured here instead. The slip is copied off-screen at its printed width, its height read, and a
 * page of exactly that size is handed to the printer: ink stops where the slip stops.
 */
export function printSheet(cls: string, page: Roll | "A4", feedMm: number = FEED_MM) {
  const id = "depot-page-size";
  document.getElementById(id)?.remove();

  if (page !== "A4") {
    const mm = sheetHeightMm(cls, feedMm);
    if (mm > 0) {
      const style = document.createElement("style");
      style.id = id;
      style.textContent = `@media print { @page { size: ${ROLL[page].paper} ${mm}mm; margin: 0; } }`;
      // The end of the body, so it comes after the slip's own rules and wins.
      document.body.appendChild(style);
    }
  } else {
    const style = document.createElement("style");
    style.id = id;
    style.textContent = "@media print { @page { size: A4; margin: 14mm; } }";
    document.body.appendChild(style);
  }

  // The rule is for this slip only: left behind, it would set the page for whatever is printed next.
  const clear = () => { document.getElementById(id)?.remove(); window.removeEventListener("afterprint", clear); };
  window.addEventListener("afterprint", clear);

  window.print();
}

/**
 * Slack on the end of the page, in millimetres.
 *
 * Two things need it. A thermal printer keeps a few millimetres at the head and foot of every page for itself, and
 * that is taken out of the page we ask for rather than off the reel; and the last line has to travel past the tear
 * bar before anyone can tear the slip off. Ask for a page exactly as long as the slip and neither is paid for, so
 * the tail is pushed onto a second page: the gate pass comes out cut, with the signatures on a separate strip.
 *
 * The cutter is the binding one. On a thermal printer the blade sits above the print head — a dozen millimetres or
 * so on the machines in use — so the paper has to keep feeding after the last line is printed or the blade comes
 * down on the text itself and the slip is cut before it has finished. The page therefore ends well clear of the
 * last line, and that clearance is what feeds past the blade.
 *
 * Measured against the real sixteen-line gate pass: 8mm survives a printer that keeps 4mm of its own, 16mm survives
 * 8mm. Either would do for that, but 16mm left only 16mm of tail for a blade that needs more, which is why the
 * signatures were still being cut through. 28mm clears both with room to spare, and is the ordinary amount of blank
 * any till receipt carries at the end so there is something to tear by.
 */
const FEED_MM = 28;

/**
 * What every other slip gets. A till receipt or a fuel voucher is short and has never come out cut, so they keep
 * the small tail they have always had; only the gate pass, which is long and gets signed at the gate, pays for the
 * extra feed.
 */
export const SHORT_FEED_MM = 3;

/** How long the slip comes out, in whole millimetres, measured at its printed width. */
export function sheetHeightMm(cls: string, feedMm: number = FEED_MM): number {
  const slip = document.querySelector<HTMLElement>(`.${cls}`);
  if (!slip) return 0;

  // Measured on a copy, off to the side: the slip on screen is never disturbed and nothing flickers.
  const box = document.createElement("div");
  box.className = "paper-measure";
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:fixed;left:-10000px;top:0;";
  box.appendChild(slip.cloneNode(true));
  document.body.appendChild(box);
  // The box, not the slip inside it: a margin on the last line collapses out of the slip's own height and the
  // measurement comes up short by exactly that line. The box is a flow root, so it keeps the margin inside.
  const px = box.getBoundingClientRect().height;
  box.remove();

  return px > 0 ? Math.ceil((px * 25.4) / 96) + feedMm : 0;
}

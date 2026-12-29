"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { formatDateTime } from "../lib/format";
import { printSheet, ROLL, useRoll } from "../lib/paper";
import type { TripReport } from "../lib/types";
import { tripQty } from "../lib/units";

/**
 * How wide the gate pass is set, against the strip the roll can print.
 *
 * Measured from what the depot's printer actually does rather than from what the roll claims. Printing from the
 * very left edge has never lost anything, but the right-hand few millimetres are not there: at 72mm the tick boxes
 * were cut, at 71mm they came out whole, and header lines reaching 74mm were still losing their last letters. So
 * the pass starts at the left edge and stops well short on the right. Nothing else printed on the roll is touched,
 * and the pass can spare the width because its item names are short.
 */
const GATE_PASS_WIDTH: Record<string, string> = { "80": "66mm", "58": "42mm" };

/**
 * The tick-box column, and the line every other thing on the slip is kept inside.
 *
 * The boxes are the one part of this gate pass that has come back whole from the depot's printer every time, so
 * they are the yardstick: anything that stops where this column starts has stopped further in than a box that
 * printed, whatever the printer is really doing with the right-hand edge.
 */
const TICK_COLUMN = "7mm";
import { BusinessHeader } from "./business-header";
import { RollPicker } from "./roll-picker";
import { Button, ICON, Svg } from "./ui";

type Load = TripReport["loads"][number];
type Paper = "a4" | "receipt";

/** The newest load onto the van: the one a gate pass is printed for right after issuing stock. */
export function latestIssue(report: TripReport): Load | null {
  return report.loads.filter((l) => l.kind === "issue").reduce<Load | null>((best, l) => (!best || l.id > best.id ? l : best), null);
}

/**
 * The gate pass that goes with the driver: what was loaded onto (or came off) the van, with lines for the person who
 * released the stock, the driver, and the gate security who checks it on the way out. Prints on A4 or on an 80mm
 * receipt printer. Opens over the page; only the pass itself prints.
 */
export function DispatchNote({ report, load, onClose, justIssued = false }: { report: TripReport; load: Load; onClose: () => void; justIssued?: boolean }) {
  const [paper, setPaper] = useState<Paper>(() => {
    try { return (localStorage.getItem("depot.gatepass.paper") as Paper) || "a4"; } catch { return "a4"; }
  });
  const choose = (p: Paper) => { setPaper(p); try { localStorage.setItem("depot.gatepass.paper", p); } catch { /* private mode */ } };
  const roll = useRoll();
  const issue = load.kind === "issue";
  const rows = load.lines.map((x) => {
    const row = report.lines.find((l) => l.name === x.product);
    return { ...x, text: row ? tripQty(x.quantity, row) : x.quantity.toLocaleString("en-NG") };
  });
  const passNo = `${report.trip.number}-${load.id}`;
  const small = paper === "receipt";
  // On a roll every millimetre is paper off the reel, so a signing space is a signing space, not an A4 margin.
  const sign = (label: string) => <div><div className={`gate-pass-rule border-t border-black pt-1 ${small ? "mt-5" : ""}`}>{label}</div></div>;

  if (typeof document === "undefined") return null;

  // Hung straight off the body so that, when printing, everything else can be taken out of the page in one rule.
  return createPortal(
    <div className="gate-pass-sheet fixed inset-0 z-50 overflow-y-auto bg-black/50 p-4 print:static print:overflow-visible print:bg-transparent print:p-0">
      <style>{`@media print {
        /* Everything but the pass is taken out of the page altogether. Hiding it instead (visibility) leaves its
           height behind, and the printer puts that height on paper: the pass, then a blank sheet. */
        html, body { height: auto !important; background: #fff !important; }
        body > * { display: none !important; }
        body > .gate-pass-sheet { display: block !important; position: static !important; inset: auto !important; padding: 0 !important; background: none !important; overflow: visible !important; }
        .dispatch-note { width: ${small ? GATE_PASS_WIDTH[roll] : "100%"} !important; max-width: none !important; margin: 0 !important; padding: 0 !important; box-shadow: none !important; border: 0 !important; border-radius: 0 !important; ${small ? `font-size: ${ROLL[roll].font} !important;` : ""} }
        .dispatch-note * { color: #000 !important; border-color: #888 !important; }
        /* Nothing after the last line may spill onto a second sheet. */
        .dispatch-note, .dispatch-note > * { break-inside: auto; }
        .dispatch-note > *:last-child { margin-bottom: 0 !important; padding-bottom: 0 !important; break-after: avoid !important; page-break-after: avoid !important; }
      }
      /*
        A gate pass on a roll is set tight on purpose. The printer decides its own page length and may ignore the
        one we ask for, so the only thing that reliably keeps the signatures on the same piece of paper as the
        goods is for the pass to be short. Nothing is dropped, only the air between the lines.
      */
      .dispatch-roll { line-height: 1.2; }
      /*
        The tick box is the last thing on the line and was the first thing lost: printers keep a little of the
        right-hand edge for themselves, and whatever the quantity ran to got pushed into it. The box now has a
        column of its own that nothing can push, and sits a further 3mm inside it, so it survives a printer that
        keeps more of the edge than the roll admits to. The quantity wraps within what is left instead of running
        past the paper, and the item column gives up the width, because there is room to spare on that side.
      */
      /*
        The lines above the items — driver, van, trip, who released it — put the label on the left and the value on
        the right, and the value was the thing coming back cut off the printer.
        
        Rather than guess again at where this printer stops, the header is tied to the one thing every printout has
        kept: the tick boxes. The values now stop where the tick column starts, so they end further inside the paper
        than the boxes do. Any printer that manages to print a tick box has already printed past where these lines
        end. Letting the value shrink (min-width: 0) is what lets it wrap there instead of running on.
      */
      .dispatch-roll dl > div { align-items: flex-start !important; }
      .dispatch-roll dl dt { flex: 0 0 auto !important; max-width: 42% !important; }
      .dispatch-roll dl dd {
        flex: 1 1 auto !important;
        min-width: 0 !important;
        padding-right: ${TICK_COLUMN} !important;
        overflow-wrap: anywhere !important;
      }

      .dispatch-roll table { table-layout: fixed !important; }
      .dispatch-roll th:last-child, .dispatch-roll td:last-child { width: ${TICK_COLUMN} !important; padding-right: 3mm !important; }
      .dispatch-roll th:nth-last-child(2), .dispatch-roll td:nth-last-child(2) { width: 40% !important; padding-right: 1mm !important; overflow-wrap: break-word; }
      .dispatch-roll img { max-height: 56px !important; }
      .dispatch-roll header { padding-bottom: 4px !important; }
      .dispatch-roll header p, .dispatch-roll header div { margin-top: 0 !important; margin-bottom: 0 !important; }
      .dispatch-roll dl { margin-top: 4px !important; row-gap: 0 !important; }
      .dispatch-roll table { margin-top: 4px !important; }
      .dispatch-roll thead th { padding-top: 2px !important; padding-bottom: 2px !important; }
      .dispatch-roll tbody td { padding-top: 1px !important; padding-bottom: 1px !important; }
      .dispatch-roll .gate-pass-count { margin-top: 2px !important; }
      .dispatch-roll .gate-pass-time { margin-top: 6px !important; }
      .dispatch-roll .gate-pass-sign { margin-top: 6px !important; }
      .dispatch-roll .gate-pass-sign .gate-pass-rule { margin-top: 16px !important; }
      .dispatch-roll .gate-pass-note { margin-top: 6px !important; }
      ${small ? `.paper-measure { width: ${ROLL[roll].paper}; display: flow-root; } .paper-measure .dispatch-note { width: ${ROLL[roll].print}; max-width: none; margin: 0; padding: 0; font-size: ${ROLL[roll].font}; box-shadow: none; border: 0; }` : ""}`}</style>
      <div className={`mx-auto mb-3 flex flex-wrap items-center justify-end gap-2 print:hidden ${small ? "max-w-sm" : "max-w-2xl"}`}>
        {justIssued && <p className="mr-auto rounded-lg bg-green-50 px-3 py-1.5 text-sm font-semibold text-green-800">Stock issued. Print this for the gate.</p>}
        <div role="group" aria-label="Paper" className="inline-flex rounded-xl border border-line bg-white p-1 text-sm">
          {([["a4", "A4"], ["receipt", `Receipt ${ROLL[roll].paper}`]] as const).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={paper === k} onClick={() => choose(k)}
              className={`rounded-lg px-3 py-1.5 ${paper === k ? "bg-ink font-semibold text-white" : "text-ink-soft hover:bg-paper"}`}>{l}</button>
          ))}
        </div>
        {small && <RollPicker />}
        <Button onClick={() => printSheet("dispatch-note", small ? roll : "A4")}><Svg d={ICON.print} /> Print</Button>
        <Button variant="secondary" onClick={onClose}>{justIssued ? "Done" : "Close"}</Button>
      </div>

      <article className={`dispatch-note ${small ? "dispatch-roll" : ""} mx-auto rounded-2xl border border-line bg-white shadow-sm ${small ? "p-4 text-xs" : "max-w-2xl p-8 text-sm"}`}
        style={small ? { maxWidth: ROLL[roll].paper } : undefined}>
        <header className={small ? "border-b border-dashed border-line pb-3 text-center" : "flex items-start justify-between gap-4 border-b border-line pb-4"}>
          <div className={small ? "" : "min-w-0 flex-1 text-left [&>div]:text-left [&_img]:mx-0"}><BusinessHeader /></div>
          <div className={small ? "mt-2" : "text-right"}>
            <p className={`font-bold tracking-wide uppercase ${small ? "text-base" : "text-lg"}`}>{issue ? "Gate pass" : "Stock returned"}</p>
            {issue && <p className="text-[11px] text-ink-soft">Dispatch note · show at the gate</p>}
            <p className="font-mono text-xs">No. {passNo}</p>
            <p className="text-xs text-ink-soft">{formatDateTime(load.at)}{load.topped_up_at ? ` · topped up ${formatDateTime(load.topped_up_at)}` : ""}</p>
          </div>
        </header>

        <dl className={`mt-3 grid gap-x-6 gap-y-1 ${small ? "grid-cols-1" : "grid-cols-2"}`}>
          <div className="flex justify-between gap-2"><dt className="text-ink-soft">Driver / van salesman</dt><dd className="text-right font-semibold">{report.rep.name}</dd></div>
          {report.vehicle && <div className="flex justify-between gap-2"><dt className="text-ink-soft">Vehicle</dt><dd className="text-right font-semibold">{report.vehicle.reg_no}{report.vehicle.nickname ? ` (${report.vehicle.nickname})` : ""}</dd></div>}
          <div className="flex justify-between gap-2"><dt className="text-ink-soft">Van</dt><dd className="text-right font-semibold">{report.van.name}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-ink-soft">Trip</dt><dd className="text-right font-semibold">{report.trip.number}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-ink-soft">{issue ? "Released from" : "Received into"}</dt><dd className="text-right font-semibold">{load.warehouse ?? "–"}</dd></div>
          {load.by && <div className="flex justify-between gap-2"><dt className="text-ink-soft">Issued by</dt><dd className="text-right font-semibold">{load.by}</dd></div>}
          {report.terminal && <div className="flex justify-between gap-2"><dt className="text-ink-soft">POS terminal</dt><dd className="text-right font-semibold">{report.terminal.name}</dd></div>}
        </dl>

        <table className="mt-4 w-full border-collapse">
          <thead>
            <tr className="border-y border-line text-left text-[11px] tracking-wide text-ink-soft uppercase">
              {!small && <th className="py-2 pr-2">#</th>}<th className="py-2 pr-2">Item</th><th className="py-2 pr-2 text-right">Quantity</th><th className="py-2 text-right">✓</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-line align-top">
                {!small && <td className="py-2 pr-2 text-ink-soft">{i + 1}</td>}
                <td className="py-1.5 pr-2 font-medium">{r.product}{r.status !== "saleable" ? <span className="font-normal text-ink-soft"> ({r.status})</span> : null}</td>
                <td className="py-1.5 pr-2 text-right font-semibold tabular-nums">{r.text}</td>
                <td className="py-1.5 text-right">☐</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="gate-pass-count mt-2 text-right text-xs text-ink-soft">{rows.length} line{rows.length === 1 ? "" : "s"}</p>

        {load.note && <p className="mt-3 text-xs italic">Note: {load.note}</p>}

        {issue ? (
          <>
            <p className={`gate-pass-time mt-5 ${small ? "mt-3" : "text-xs"}`}>Time out at gate: ____________________</p>
            <div className={`gate-pass-sign mt-10 grid gap-8 text-xs ${small ? "mt-4 grid-cols-1 gap-1" : "grid-cols-3"}`}>
              {sign("Released by (store)")}
              {sign("Driver / van salesman")}
              {sign("Gate security")}
            </div>
            <p className="gate-pass-note mt-4 text-center text-[11px] text-ink-soft">Security: count the goods against this pass before letting the vehicle out.</p>
          </>
        ) : (
          <div className={`gate-pass-sign mt-12 grid gap-10 text-xs ${small ? "mt-4 grid-cols-1 gap-1" : "grid-cols-2"}`}>
            {sign("Received by (name, signature)")}
            {sign("Returned by driver (name, signature)")}
          </div>
        )}
      </article>
    </div>,
    document.body,
  );
}

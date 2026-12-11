import type { Pack, ProductUnit } from "./types";

// "2 Crates", and "2 FULL CRATES" when the name was typed in capitals (never "FULL CRATEs").
const plural = (n: number, name: string) => (Math.abs(n) === 1 || /s$/i.test(name) ? name : `${name}${name === name.toUpperCase() && /[A-Z]/.test(name) ? "S" : "s"}`);

/**
 * A name for the hidden counting unit (pieces). Stock is kept in pieces behind the scenes, but nobody using the
 * system ever sees the word: quantities are written in the variations a product is sold in, or as a plain number.
 */
export function isPieceName(name: string | null | undefined): boolean {
  return !name || /^(pcs?|pcss|pces?|pieces?|pc\.?|units?|each|ea|items?|singles?)$/i.test(name.trim());
}
/** A unit's name for showing on screen: empty for pieces. */
export const unitLabel = (name: string | null | undefined) => (isPieceName(name) ? "" : (name ?? "").trim());
/** "3 Full crates" for a variation, a plain "3" for pieces. */
export const countIn = (n: number, name: string | null | undefined) => {
  const label = unitLabel(name);
  return `${n.toLocaleString("en-NG")}${label ? ` ${plural(n, label)}` : ""}`;
};

/**
 * 63 bottles in a 12-pack crate reads as "5 Crates + 3 Bottles"; 480 pieces in a Big of 24 reads as "20 Bigs".
 * Pieces are never named: anything smaller than every variation is written as part of the smallest one, and a
 * product with no variations shows a plain number.
 */
export function formatQty(qty: number, baseUnit: string | null, pack?: Pack | null, all?: Pack[] | null): string {
  const base = isPieceName(baseUnit) ? null : baseUnit;
  const packs = (all && all.length > 0 ? all : pack ? [pack] : []).filter((p) => p.factor > 1);
  const sign = qty < 0 ? "-" : "";
  let left = Math.abs(qty);

  // A Regular product counted in packs behind the scenes: a plain number of the product, no names.
  const nameless = packs.length > 0 && packs.every((p) => !p.name);
  if (nameless) {
    const per = Math.max(...packs.map((p) => p.factor));
    const n = Math.round((left / per) * 100) / 100;
    return `${sign}${n.toLocaleString("en-NG")}`;
  }

  if (packs.length === 0) return `${sign}${left.toLocaleString("en-NG")}${base ? ` ${plural(left, base)}` : ""}`;

  // Biggest first: 2 Crates + 1 Half crate + 3 Bottles.
  const sorted = [...packs].sort((a, b) => b.factor - a.factor);
  const parts: string[] = [];
  sorted.forEach((p, i) => {
    let n = Math.trunc(left / p.factor);
    // What is left over is smaller than every variation: with no named single item, put it on the smallest one.
    if (i === sorted.length - 1 && !base && left % p.factor !== 0) n = Math.round((left / p.factor) * 100) / 100;
    if (n > 0) { parts.push(`${n.toLocaleString("en-NG")} ${plural(n, p.name)}`); left -= Math.min(left, Math.round(n * p.factor)); }
  });
  if (base && left > 0) parts.push(`${left.toLocaleString("en-NG")} ${plural(left, base)}`);
  if (parts.length === 0) return `0 ${plural(0, sorted[0].name)}`;
  return `${sign}${parts.join(" + ")}`;
}

/** A trip line's quantity in the ways the product is sold: "3 Larges + 1 Small", never pieces. */
export function tripQty(qty: number, l: { base_unit: string | null; pack: Pack | null; packs?: Pack[] }): string {
  return formatQty(qty, l.base_unit, l.pack, l.packs && l.packs.length ? l.packs : null);
}

export function largestPack(units: ProductUnit[] | undefined): Pack | null {
  const packs = (units ?? []).filter((u) => u.is_active && !u.is_base && !u.is_group && u.unit);
  if (!packs.length) return null;
  const biggest = packs.reduce((a, b) => (b.factor > a.factor ? b : a));
  return { name: biggest.unit!.name, factor: biggest.factor };
}

export const STATUS_LABEL: Record<string, string> = { saleable: "Saleable", damaged: "Damaged", expired: "Expired" };

export const MOVEMENT_LABEL: Record<string, string> = {
  opening: "Opening balance",
  adjustment: "Adjustment",
  reclassify: "Reclassified",
  transfer_out: "Transfer out",
  transfer_in: "Transfer in",
  count_variance: "Count variance",
  receipt: "Goods received",
  receipt_reversal: "Receipt reversed",
  sale: "Sold",
  sale_return: "Customer return",
  sale_void: "Sale voided",
  trip_issue: "Issued to a van",
  trip_return: "Returned from a van",
  trip_unload: "Taken off a van (loaded by mistake)",
  trip_damaged: "Damaged on a van",
  trip_shortage: "Short on a van",
  stock_in: "Stock in",
  stock_out: "Stock out",
};

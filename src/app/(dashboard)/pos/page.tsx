"use client";

import { countIn, formatQty, unitLabel } from "../../../lib/units";
import { useInView } from "../../../hooks/in-view";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { focusIfDesktop } from "../../../lib/focus";
import { WarehouseGate } from "../../../components/warehouse-gate";
import { FieldPos } from "../../../components/field-pos";
import { CustomerPicker } from "../../../components/customer-picker";
import { MixBuilder, type MixPick } from "../../../components/mix-builder";
import { Button, ErrorNote, FilterSelect, ICON, Modal, Svg, filterClass, inputClass } from "../../../components/ui";
import { DiscountModal, type DiscountChoice } from "../../../components/discount-modal";
import { HeldSalesModal } from "../../../components/held-sales-modal";
import { useHeldSales, MAX_HELD } from "../../../lib/held-sales";
import { useSession } from "../../../hooks/session";
import { ApiError, api } from "../../../lib/api";
import { formatDateTime, formatKobo, koboToInput, nairaToKobo } from "../../../lib/format";
import { CHANNEL_LABEL, METHOD_PAY_LABEL } from "../../../lib/status";
import { TerminalSelect, terminalOf } from "../../../components/terminal-select";
import { TransferTarget, transferPayload, transferReady, type TransferValue } from "../../../components/transfer-target";
import { ReceiptShareButton } from "../../../components/receipt-share-button";
import { usePayTo } from "../../../hooks/pay-to";
import { EmptiesPanel } from "../../../components/empties-panel";
import { emptiesPayload, emptiesPlan } from "../../../lib/empties";
import { ProductThumb } from "../../../components/product-image";
import { printInPlace } from "../../../lib/print-frame";
import type { Customer, MyVan, Paginated, PosCatalogue, PosProduct, PosUnit, Sale, Warehouse, MixLayoutChoice } from "../../../lib/types";
import { draftOwner, useDraft } from "../../../lib/draft";

/**
 * What is left of a product here, after what is already in the sale, in the ways it is sold ("12 full packs + 1 half
 * pack"), never in pieces. A product sold one way shows a plain number. Null for bundles (their stock is their parts').
 */
function leftText(p: PosProduct, left: number): string | null {
  if (p.is_bundle) return null;
  const ways = p.units.filter((u) => !u.is_group);
  if (ways.length === 0) return null;
  if (ways.length === 1) {
    const n = Math.floor(left / Math.max(1, ways[0].factor));
    return n.toLocaleString("en-NG");
  }
  const single = ways.find((u) => u.factor === 1);
  return formatQty(left, single ? single.name : null, null, ways.filter((u) => u.factor > 1).map((u) => ({ name: u.name, factor: u.factor }))).toLowerCase();
}

type CartLine = { key: string; product: PosProduct; unit: PosUnit; qty: number; price: number; mix?: { layoutId: number; group: string; label: string } };
type Method = keyof typeof METHOD_PAY_LABEL;
type PayRow = { id: number; method: Method; amount: string | null; terminal?: number; transfer?: TransferValue }; // null = "whatever is still owed"

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);


export default function PosPage() {
  const s = useSession();
  // Van Salesmen use the offline-first till; it is a different screen with the same look.
  if (s.van) return <FieldPos />;
  return <CounterPos />;
}

function CounterPos() {
  const s = useSession();
  const payTo = usePayTo();
  const queryClient = useQueryClient();
  const searchRef = useRef<HTMLInputElement>(null);
  const clientRef = useRef(uid());

  const [warehouseId, setWarehouseId] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState(false); // closed the chooser without picking; the till stays empty until they do
  const [chosen, setChosen] = useState(false); // the person has said where they sell from, this visit
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState(0);
  // Products as cards (with pictures) or as a compact list (many more on screen). Remembered on this computer.
  const [view, setView] = useState<"grid" | "list">("grid");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after the page loads (the saved choice is not known while pre-rendering)
  useEffect(() => { try { if (localStorage.getItem("pos-view") === "list") setView("list"); } catch { /* private mode */ } }, []);
  const pickView = (v: "grid" | "list") => { setView(v); try { localStorage.setItem("pos-view", v); } catch { /* private mode */ } };
  const [cart, setCart] = useState<CartLine[]>([]);
  const cartInView = useInView("cart");
  const [mixing, setMixing] = useState(false);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [channel, setChannel] = useState<keyof typeof CHANNEL_LABEL>("counter");
  const [rows, setRows] = useState<PayRow[]>([]);
  const [credit, setCredit] = useState(false); // the unpaid rest goes on the customer's account
  const [returned, setReturned] = useState<Record<number, number>>({});
  const [discounting, setDiscounting] = useState(false);
  const [holdList, setHoldList] = useState(false);
  // Kobo off the whole purchase, kept apart from any price changed on a single product.
  const [offPurchase, setOffPurchase] = useState(0);
  const [done, setDone] = useState<{ sale: Sale; change: number } | null>(null);
  const [printing, setPrinting] = useState(false);
  // Print the receipt over this tab (no new tab): the receipt loads in a hidden frame and opens the print dialog here.
  const printReceipt = (id: number) => {
    setPrinting(true);
    printInPlace(`/sales/receipt/?id=${id}`, () => setTimeout(() => setPrinting(false), 1500));
    setTimeout(() => setPrinting(false), 8000);
  };
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  // Van Salesmen sell from their own van only; everyone else picks a warehouse.
  const warehouses = useQuery({ queryKey: ["pos", "warehouses"], enabled: !s.van, queryFn: () => api<Paginated<Warehouse>>("/warehouses?per_page=100") });
  const myVan = useQuery({ queryKey: ["field", "me"], enabled: !!s.van, queryFn: () => api<MyVan>("/field/me"), refetchInterval: 30_000 });
  const noLoad = !!s.van && !myVan.isLoading && !myVan.data?.report;

  const activeWarehouses = warehouses.data?.data.filter((w) => w.is_active) ?? [];
  let saved: number | null = null;
  try { saved = Number(localStorage.getItem("pos.warehouse")) || null; } catch { /* private mode */ }
  const preferred = activeWarehouses.find((w) => w.id === saved)?.id ?? null;

  const choose = (id: number) => {
    setWarehouseId(id);
    setChosen(true);
    try { localStorage.setItem("pos.warehouse", String(id)); } catch { /* ignore */ }
  };

  useEffect(() => {
    if (s.van) { if (warehouseId !== s.van.id) setWarehouseId(s.van.id); return; }
    // Only one place to sell from: nothing to ask.
    if (!chosen && warehouses.data && activeWarehouses.length === 1) choose(activeWarehouses[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warehouses.data, chosen, s.van]);

  const catalogue = useQuery({
    queryKey: ["pos", warehouseId], enabled: !!warehouseId,
    queryFn: () => api<PosCatalogue>(`/pos/catalogue?warehouse_id=${warehouseId}`),
  });

  const canDiscount = s.can("sales.discount");

  // The sale in progress is kept as a draft for this person and till, so leaving the page loses nothing. When it comes
  // back, each line is matched to today's catalogue (today's price, unless a lower price had been agreed).
  type DraftLine = { product_id: number; unit: number; qty: number; price: number; mix?: CartLine["mix"] };
  type PosDraft = { cart: DraftLine[]; customer: Customer | null; channel: keyof typeof CHANNEL_LABEL; returned: Record<number, number>; off?: number };
  const draftValue = useMemo<PosDraft>(() => ({
    cart: cart.map((l) => ({ product_id: l.product.id, unit: l.unit.product_unit_id, qty: l.qty, price: l.price, ...(l.mix ? { mix: l.mix } : {}) })),
    customer, channel, returned, off: offPurchase,
  }), [cart, customer, channel, returned, offPurchase]);
  // Matching saved lines back to today's catalogue: a draft coming back and a sale picked up off hold both need it.
  const linesFrom = useCallback((saved: DraftLine[]): CartLine[] => {
    const products = catalogue.data?.products ?? [];
    const lines: CartLine[] = [];
    for (const x of saved) {
      const product = products.find((p) => p.id === x.product_id);
      const unit = product?.units.find((u) => u.product_unit_id === x.unit);
      if (product && unit) lines.push({ key: uid(), product, unit, qty: x.qty, price: x.price < unit.price ? x.price : unit.price, ...(x.mix ? { mix: x.mix } : {}) });
    }
    return lines;
  }, [catalogue.data]);

  const tillKey = warehouseId && catalogue.data && !s.van ? `pos.${draftOwner(s)}.${warehouseId}` : null;
  const draft = useDraft<PosDraft>(tillKey, draftValue, {
    isEmpty: (d) => d.cart.length === 0 && !d.customer,
    restore: (d) => {
      const lines = linesFrom(d.cart);
      if (!lines.length && !d.customer) return false;
      setCart(lines); setCustomer(d.customer); setChannel(d.channel ?? "counter"); setReturned(d.returned ?? {}); setOffPurchase(d.off ?? 0);
    },
  });

  // A sale put aside keeps everything the draft keeps, and the payment already being entered as well: a customer is
  // usually put on hold precisely because of how he is paying, so losing that would be losing the reason.
  type HeldValue = PosDraft & { rows: PayRow[]; credit: boolean };
  const heldSales = useHeldSales<HeldValue>(tillKey);

  // ---- derived money ----
  const terminals = catalogue.data?.terminals ?? [];
  const accounts = catalogue.data?.transfer_accounts ?? [];
  const goods = cart.reduce((n, l) => n + l.price * l.qty, 0);
  const mode = customer?.empties_mode ?? "deposit";
  const plan = useMemo(() => emptiesPlan(cart, catalogue.data?.containers ?? [], mode, returned), [cart, catalogue.data, mode, returned]);
  // A discount off the purchase can never be worth more than the goods on the bill, however the cart changes after
  // it was given: take two crates back off a sale discounted by its full value and the rest would be free.
  const off = Math.min(offPurchase, Math.max(0, goods - 1));
  const total = goods - off + plan.deposit; // what the customer owes: goods, less any discount, plus container deposit
  const listTotal = cart.reduce((n, l) => n + l.unit.price * l.qty, 0) + plan.deposit;
  const resolved = useMemo(() => {
    const fixed = rows.reduce((n, r) => n + (r.amount === null ? 0 : nairaToKobo(r.amount)), 0);
    return rows.map((r) => ({ ...r, kobo: r.amount === null ? Math.max(total - fixed, 0) : nairaToKobo(r.amount) }));
  }, [rows, total]);
  const paid = resolved.reduce((n, r) => n + r.kobo, 0);
  const remaining = Math.max(total - paid, 0);
  const change = Math.max(paid - total, 0);
  const cashRow = resolved.filter((r) => r.method === "cash" && r.kobo >= change).sort((a, b) => b.kobo - a.kobo)[0];

  // ---- stock check across lines of the same product ----
  const need = new Map<number, number>();
  // A Group line sells from the products inside the group, not from this product's own stock: it has its own count.
  cart.forEach((l) => { if (!l.unit.is_group) need.set(l.product.id, (need.get(l.product.id) ?? 0) + l.qty * l.unit.factor); });
  const groupsInCart = (productId: number) => cart.filter((l) => l.product.id === productId && l.unit.is_group).reduce((n, l) => n + l.qty, 0);
  const short = (l: CartLine) => (l.unit.is_group ? groupsInCart(l.product.id) > (l.unit.stock ?? 0) : (need.get(l.product.id) ?? 0) > l.product.stock);
  const anyShort = cart.some(short);

  const blocker =
    !cart.length ? "Add products to start a sale"
    : anyShort ? "Some items are more than what is in stock"
    : remaining > 0 && !credit ? (rows.length ? `${formatKobo(remaining)} still to allocate: add another payment or put it on credit` : "Choose how the customer is paying")
    : remaining > 0 && !customer ? "Choose a customer to sell on credit"
    : change > 0 && !cashRow ? "Only cash can be given back as change"
    : terminals.length > 0 && resolved.some((r) => r.method === "pos" && r.kobo > 0 && !terminalOf(r.terminal, terminals)) ? "Choose the card terminal"
    : resolved.some((r) => r.method === "transfer" && r.kobo > 0 && !transferReady({ ...r.transfer, to: r.transfer?.to ?? (terminals.length ? undefined : "account") }, terminals, r.terminal)) ? "Choose where the bank transfer was paid"
    : null;

  function add(p: PosProduct, u: PosUnit) {
    setCart((c) => {
      const i = c.findIndex((l) => l.product.id === p.id && l.unit.product_unit_id === u.product_unit_id);
      if (i >= 0) return c.map((l, j) => (j === i ? { ...l, qty: l.qty + 1 } : l));
      return [...c, { key: uid(), product: p, unit: u, qty: 1, price: u.price }];
    });
    setSearch("");
    focusIfDesktop(searchRef.current);
  }

  const setQty = (key: string, qty: number) => setCart((c) => c.map((l) => (l.key === key && !l.mix ? { ...l, qty: Math.max(1, Math.min(100000, qty || 1)) } : l)));
  const remove = (key: string) => setCart((c) => c.filter((l) => l.key !== key));
  function addMix(layout: MixLayoutChoice, picks: MixPick[]) {
    const group = `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    setCart((c) => [...c, ...picks.map((k) => ({ key: uid(), product: k.product, unit: k.unit, qty: k.qty, price: k.unit.price, mix: { layoutId: layout.id, group, label: layout.name } }))]);
    setMixing(false);
  }
  const removeLine = (l: CartLine) => setCart((c) => c.filter((x) => (l.mix ? x.mix?.group !== l.mix.group : x.key !== l.key)));


  /** Paying part now and the rest another way: empty the first amount so the person can type the part, and the other buttons appear. */
  function startSplit() {
    setRows((r) => r.map((x, i) => (i === 0 ? { ...x, amount: "" } : x)));
    setTimeout(() => document.getElementById("pay-first")?.focus(), 50);
  }

  function addPayment(method: Method) {
    if (remaining === 0 && rows.length) return;
    if (!rows.length) setCredit(false);
    // lock the amount of an auto row so the new row can take what is left
    setRows((r) => [...r.map((x) => (x.amount === null ? { ...x, amount: koboToInput(resolved.find((q) => q.id === x.id)?.kobo ?? 0) } : x)), { id: Date.now(), method, amount: null }]);
  }

  /** Put the sale in the till aside, with everything on it, and leave the till clear for the next customer. */
  function holdSale(): boolean {
    if (!cart.length) return false;
    const paying = rows.length ? [...new Set(rows.map((r) => METHOD_PAY_LABEL[r.method]))].join(" and ") : credit ? "On credit" : undefined;
    const kept = heldSales.hold({
      label: customer?.name ?? "Walk-in customer",
      items, total, paying,
      value: { ...draftValue, rows, credit },
    });
    if (kept) reset();
    return kept;
  }

  /** Bring one back to the till. Whatever is in the till now goes on hold in its place, so nothing is lost. */
  function pickUp(id: string) {
    const taken = heldSales.take(id);
    if (!taken) return;
    if (cart.length) holdSale();
    else reset();

    const d = taken.value;
    setCart(linesFrom(d.cart));
    setCustomer(d.customer);
    setChannel(d.channel ?? "counter");
    setReturned(d.returned ?? {});
    setOffPurchase(d.off ?? 0);
    setRows(d.rows ?? []);
    setCredit(!!d.credit);
    setHoldList(false);
  }

  function reset() {
    draft.clear();
    setCart([]); setRows([]); setCredit(false); setReturned({}); setCustomer(null); setChannel("counter"); setErrors({}); setOffPurchase(0);
    clientRef.current = uid();
    focusIfDesktop(searchRef.current);
  }

  const sell = useMutation({
    mutationFn: () => {
      let giveBack = change;
      const payments = resolved.filter((r) => r.kobo > 0).map((r) => {
        const cut = giveBack > 0 && r.id === cashRow?.id ? giveBack : 0;
        giveBack -= cut;
        return {
          method: r.method, amount: r.kobo - cut,
          ...(r.method === "pos" && terminalOf(r.terminal, terminals) ? { pos_terminal_id: terminalOf(r.terminal, terminals) } : {}),
          ...(r.method === "transfer" ? transferPayload({ ...r.transfer, to: r.transfer?.to ?? (terminals.length ? undefined : "account") }, terminals, r.terminal) : {}),
        };
      }).filter((p) => p.amount > 0);

      return api<Sale>("/sales", {
        method: "POST",
        body: {
          warehouse_id: warehouseId, customer_id: customer?.id ?? null, channel, client_ref: clientRef.current,
          lines: cart.map((l) => ({ product_id: l.product.id, unit_id: l.unit.unit_id, quantity: l.qty, ...(l.price !== l.unit.price ? { unit_price: l.price } : {}), ...(l.mix ? { mix_layout_id: l.mix.layoutId, mix_group: l.mix.group } : {}) })),
          ...(off > 0 ? { discount: off } : {}),
          payments, empties_returned: emptiesPayload(plan.rows),
        },
      });
    },
    onSuccess: (sale) => {
      setDone({ sale, change });
      reset();
      queryClient.invalidateQueries({ queryKey: ["pos"] });
      queryClient.invalidateQueries({ queryKey: ["field"] });
      queryClient.invalidateQueries({ queryKey: ["list", "/sales"] });
      queryClient.invalidateQueries({ queryKey: ["sales-summary"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (e: Error) => {
      setErrors(e instanceof ApiError ? (e.errors ?? {}) : {});
      queryClient.invalidateQueries({ queryKey: ["pos"] }); // stock may have changed under us
    },
  });

  // ---- product grid ----
  const products = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (catalogue.data?.products ?? []).filter(
      (p) => (!category || p.category_id === category) && (!term || `${p.name} ${p.sku} ${p.size_label ?? ""} ${p.brand ?? ""}`.toLowerCase().includes(term)),
    );
  }, [catalogue.data, search, category]);
  // In stock but with no selling price: shown (greyed out) so the cashier can find them and knows why they can't be sold.
  const unpriced = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (catalogue.data?.unpriced ?? []).filter(
      (p) => (!category || p.category_id === category) && (!term || `${p.name} ${p.sku ?? ""} ${p.size_label ?? ""}`.toLowerCase().includes(term)),
    );
  }, [catalogue.data, search, category]);

  const categories = useMemo(() => {
    const used = new Set([...(catalogue.data?.products ?? []), ...(catalogue.data?.unpriced ?? [])].map((p) => p.category_id));
    return (catalogue.data?.categories ?? []).filter((c) => used.has(c.id));
  }, [catalogue.data]);

  /** A scanner types the barcode then presses Enter. */
  function onSearchKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter" || !search.trim()) return;
    for (const p of catalogue.data?.products ?? []) {
      const u = p.units.find((x) => x.barcode && x.barcode === search.trim());
      if (u) return add(p, u);
    }
    if (products.length === 1 && products[0].units.length === 1) add(products[0], products[0].units[0]);
  }

  const warehouseList: Warehouse[] = s.van
    ? [{ id: s.van.id, name: s.van.name, code: "VAN", is_default: true, is_active: true, branch_id: s.branch?.id ?? 0 }]
    : (warehouses.data?.data.filter((w) => w.is_active) ?? []);
  const errorText = Object.values(errors).flat()[0] ?? (sell.error && !Object.keys(errors).length ? (sell.error as Error).message : null);
  const items = cart.reduce((n, l) => n + l.qty, 0);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_25rem] 2xl:grid-cols-[minmax(0,1fr)_28rem]">
      {holdList && (
        <HeldSalesModal
          held={heldSales.held}
          busy={cart.length > 0}
          onClose={() => setHoldList(false)}
          onResume={pickUp}
          onDiscard={heldSales.discard}
        />
      )}

      {discounting && (
        <DiscountModal
          goods={goods}
          current={off}
          lines={cart.filter((l) => !l.mix).map((l) => ({
            key: l.key,
            label: l.product.name,
            detail: l.product.units.length > 1 ? l.unit.name : undefined,
            list: l.unit.price,
            charged: l.price,
          }))}
          onClose={() => setDiscounting(false)}
          onApply={(choice: DiscountChoice | null) => {
            if (choice === null) setOffPurchase(0);
            else if (choice.on === "purchase") setOffPurchase(choice.off);
            else setCart((c) => c.map((x) => (x.key === choice.key ? { ...x, price: Math.min(choice.price, x.unit.price) } : x)));
            setDiscounting(false);
          }}
        />
      )}

      {!s.van && !chosen && !dismissed && activeWarehouses.length !== 1 && <WarehouseGate warehouses={activeWarehouses} preferred={preferred} loading={warehouses.isLoading} onChoose={choose} onClose={() => setDismissed(true)} canAddWarehouse={s.can("warehouses.create")} canAddBranch={s.can("branches.create")} />}
      {mixing && <MixBuilder layouts={catalogue.data?.mix_layouts ?? []} products={catalogue.data?.products ?? []} used={need} onAdd={addMix} onClose={() => setMixing(false)} />}
      {/* ---------- Products ---------- */}
      {/* On wide screens the till fills the screen: the products scroll on their own, so the sale never scrolls away. */}
      <section aria-label="Products" className="min-w-0 pb-24 lg:sticky lg:top-[4.5rem] lg:h-[calc(100dvh-5.25rem)] lg:overflow-y-auto lg:overscroll-contain lg:pb-4 lg:[scrollbar-width:thin]">
        <div className="sticky top-[3.25rem] z-20 -mx-4 mb-3 space-y-2.5 bg-paper/90 px-4 pt-1 pb-2.5 backdrop-blur sm:-mx-8 sm:px-8 lg:top-0 lg:mx-0 lg:px-0">
          {!s.van && !warehouseId && (
            <button type="button" onClick={() => setDismissed(false)} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-[#f40009]/30 bg-[#fff5f5] px-4 text-left text-sm font-semibold text-[#c40008]">
              <span>Choose where you are selling from to start</span><span>Choose →</span>
            </button>
          )}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-60 flex-1">
              <Svg d={ICON.search} className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-ink-soft" />
              <input
                ref={searchRef} enterKeyHint="search" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={onSearchKey}
                placeholder="Search products or scan a barcode" aria-label="Search products or scan a barcode"
                className={`${filterClass} min-h-12 w-full pr-10 pl-10 text-[15px]`}
              />
              <Svg d={ICON.barcode} className="pointer-events-none absolute top-1/2 right-3.5 size-[18px] -translate-y-1/2 text-ink-soft/60" />
            </div>
            <div className="flex rounded-xl border border-line bg-white p-0.5" role="group" aria-label="Show products as">
              {(["grid", "list"] as const).map((v) => (
                <button key={v} type="button" aria-pressed={view === v} onClick={() => pickView(v)} title={v === "grid" ? "Cards" : "Compact list"}
                  className={`min-h-10 rounded-lg px-3 text-sm font-semibold transition ${view === v ? "bg-[#f40009] text-white" : "text-ink-soft hover:text-ink"}`}>
                  {v === "grid" ? "Cards" : "List"}
                </button>
              ))}
            </div>
            {warehouseList.length > 1 && (
              <select
                aria-label="Selling from" value={warehouseId ?? ""} className={`${filterClass} min-h-12`}
                onChange={(e) => { choose(Number(e.target.value)); setCart([]); }}
              >
                {!warehouseId && <option value="" disabled>Choose…</option>}
                {warehouseList.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            )}
            {warehouseList.length === 1 && <span className="inline-flex items-center rounded-full border border-line bg-white px-3 py-1 text-[13px] font-medium whitespace-nowrap text-ink-soft">{warehouseList[0].name}</span>}
          </div>

          <div className="-mx-1 flex gap-2 relative overflow-x-auto px-1 pb-1 [scrollbar-width:none]" role="group" aria-label="Categories">
            {(catalogue.data?.mix_layouts ?? []).length > 0 && (
              <button type="button" onClick={() => setMixing(true)} className="min-h-9 shrink-0 rounded-full border border-[#f40009]/40 bg-[#fff5f5] px-4 text-sm font-semibold text-[#c40008] transition hover:bg-[#ffe9ea]">+ Mixed crate</button>
            )}
            {[{ id: 0, name: "All" }, ...categories].map((c) => (
              <button
                key={c.id} type="button" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}
                className={`min-h-9 shrink-0 rounded-full border px-4 text-sm font-medium transition ${
                  category === c.id ? "border-[#f40009] bg-[#f40009] text-white shadow-sm" : "border-line bg-white text-ink-soft hover:border-[#ff3b3f]/40 hover:text-ink"
                }`}
              >{c.name}</button>
            ))}
          </div>
        </div>

        {!!catalogue.data?.unpriced?.length && (
          <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {catalogue.data.unpriced.length} product{catalogue.data.unpriced.length > 1 ? "s" : ""} in stock cannot be sold yet because {catalogue.data.unpriced.length > 1 ? "they have" : "it has"} no price: {catalogue.data.unpriced.slice(0, 4).map((u) => u.name).join(", ")}{catalogue.data.unpriced.length > 4 ? "…" : ""}.{" "}
            {catalogue.data.unpriced.slice(0, 3).map((u) => u.why && <span key={u.id} className="block">{u.name}: {u.why}</span>)}
            <Link href="/price-lists" className="font-semibold underline">Set prices</Link>
          </p>
        )}
        {catalogue.isLoading || warehouses.isLoading ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] gap-2.5">
            {Array.from({ length: 12 }, (_, i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-line" />)}
          </div>
        ) : catalogue.error ? (
          <ErrorNote>{(catalogue.error as Error).message}</ErrorNote>
        ) : noLoad ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface py-16 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#ffe9ea] text-[#f40009]"><Svg d={ICON.box} className="size-7" /></span>
            <p className="mt-4 font-semibold">No stock has been issued to you</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-ink-soft">Ask the warehouse to load your van. Once they do, your products appear here.</p>
          </div>
        ) : !warehouseList.length ? (
          <ErrorNote>No warehouse is available to sell from. Ask an administrator to set one up.</ErrorNote>
        ) : products.length === 0 && unpriced.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface py-16 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#ffe9ea] text-[#f40009]"><Svg d={ICON.search} className="size-7" /></span>
            <p className="mt-4 font-semibold">{catalogue.data?.products.length ? "Nothing matches your search" : "No products have a price yet"}</p>
            {!catalogue.data?.products.length && <p className="mt-1 text-sm text-ink-soft">Set prices in <Link href="/price-lists" className="font-semibold text-[#f40009] hover:underline">Price lists</Link> so products can be sold.</p>}
          </div>
        ) : (
          <div className={view === "list" ? "overflow-hidden rounded-2xl border border-line bg-surface shadow-sm" : "grid grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] gap-2.5"}>
            {products.map((p) => {
              const inCart = cart.filter((l) => l.product.id === p.id && !l.unit.is_group).reduce((n, l) => n + l.qty * l.unit.factor, 0);
              const left = p.stock - inCart;
              const low = left <= 0;
              const remaining = low ? null : leftText(p, left);
              const count = cart.filter((l) => l.product.id === p.id).reduce((n, l) => n + l.qty, 0);
              // Cards: one row per way it is sold (name left, price right), so 3 or more variations never squeeze.
              // List: compact chips side by side.
              const prices = p.units.map((u) => {
                const label = p.units.length > 1 ? unitLabel(u.name) || "Price" : "Price";
                return (
                  <button
                    key={u.product_unit_id} type="button" onClick={() => add(p, u)} disabled={u.is_group ? (u.stock ?? 0) - groupsInCart(p.id) < 1 : left < u.factor}
                    title={`Add ${p.units.length > 1 && unitLabel(u.name) ? `one ${u.name}` : "one"} of ${p.name}`}
                    className={`rounded-lg border border-line bg-[#fff5f5] text-left transition hover:border-[#ff3b3f] hover:bg-[#ffe9ea] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:bg-[#fff5f5] ${
                      view === "list" ? "flex min-h-10 min-w-[6rem] flex-col items-start px-2 py-1" : "flex min-h-9 w-full items-center justify-between gap-2 px-2.5"}`}
                  >
                    <span className={`truncate font-medium text-ink-soft capitalize ${view === "list" ? "text-[10.5px] leading-tight" : "text-xs"}`}>{label.toLowerCase()}</span>
                    <span className="flex shrink-0 items-baseline gap-1.5">
                      {u.is_promo && u.original_price && <span className="text-[10px] leading-tight text-ink-soft line-through">{formatKobo(u.original_price)}</span>}
                      <span className="text-[13px] leading-tight font-bold whitespace-nowrap text-[#a50006] tabular-nums">{formatKobo(u.price)}</span>
                    </span>
                  </button>
                );
              });
              const badge = count > 0 && <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#f40009] text-xs font-bold text-white" title="In this sale">{count}</span>;
              return view === "list" ? (
                <div key={p.id} className={`flex items-center gap-3 border-b border-line px-3 py-2 last:border-b-0 ${low ? "opacity-60" : "hover:bg-[#fff8f8]"}`}>
                  <ProductThumb url={p.image_url} name={p.name} fit="contain" className="size-14 shrink-0 rounded-lg" fallbackClass="bg-[#ffe9ea] text-[#f40009] ring-[#ff3b3f]/20" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{p.name}</p>
                    <p className="truncate text-xs text-ink-soft">{[p.size_label, p.sku].filter(Boolean).join(" · ")}{low && <span className="ml-1 font-medium text-[#c23a3a]">· Out of stock</span>}</p>
                    {remaining && <p className="truncate text-xs font-medium text-emerald-700" title={`${remaining} left`}>{remaining} left</p>}
                  </div>
                  {badge}
                  <div className="flex shrink-0 flex-wrap justify-end gap-1.5">{prices}</div>
                </div>
              ) : (
                <div key={p.id} className={`flex flex-col rounded-2xl border bg-surface p-3 shadow-sm transition ${low ? "border-line opacity-70" : "border-line hover:border-[#ff3b3f]/40 hover:shadow-md"}`}>
                  {/* A large picture across the top of the card, so products are easy to tell apart at a glance. */}
                  <div className="relative">
                    <ProductThumb url={p.image_url} name={p.name} fit="contain" className="h-32 w-full rounded-xl text-4xl" fallbackClass="bg-[#fff1f1] text-[#f40009]/70 ring-[#ff3b3f]/15" />
                    {badge && <span className="absolute top-1.5 right-1.5">{badge}</span>}
                  </div>
                  <div className="mt-2 min-w-0">
                    <p className="line-clamp-2 text-[13.5px] leading-snug font-semibold">{p.name}</p>
                    <p className="truncate text-[11px] text-ink-soft">{[p.size_label, p.sku].filter(Boolean).join(" · ")}</p>
                  </div>
                  {low ? <p className="mt-1 text-[11px] font-medium text-[#c23a3a]">Out of stock</p>
                    : remaining && <p className="mt-1 truncate text-[11px] font-medium text-emerald-700" title={`${remaining} left`}>{remaining} left</p>}
                  <div className="mt-auto flex flex-col gap-1 pt-2">{prices}</div>
                </div>
              );
            })}
            {unpriced.map((p) => view === "list" ? (
              <div key={`np-${p.id}`} className="flex items-center gap-3 border-b border-line bg-paper/60 px-3 py-2 last:border-b-0" title={p.why}>
                <ProductThumb url={p.image_url} name={p.name} fit="contain" className="size-14 shrink-0 rounded-lg opacity-60" fallbackClass="bg-paper text-ink-soft ring-line" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink-soft">{p.name}</p>
                  <p className="truncate text-xs text-amber-800">No selling price yet{p.why ? ` · ${p.why}` : ""}</p>
                </div>
                {s.can("products.manage") && <Link href="/products" className="shrink-0 text-xs font-semibold text-[#f40009] hover:underline">Set price</Link>}
              </div>
            ) : (
              <div key={`np-${p.id}`} className="flex flex-col rounded-2xl border border-dashed border-amber-300 bg-paper/60 p-3" title={p.why}>
                <ProductThumb url={p.image_url} name={p.name} fit="contain" className="h-32 w-full rounded-xl text-4xl opacity-60" fallbackClass="bg-paper text-ink-soft ring-line" />
                <p className="mt-2 line-clamp-2 text-[13.5px] leading-snug font-semibold text-ink-soft">{p.name}</p>
                <p className="truncate text-[11px] text-ink-soft">{[p.size_label, p.sku].filter(Boolean).join(" · ")}</p>
                <p className="mt-auto pt-2 text-xs font-semibold text-amber-800">No selling price yet, so it can&apos;t be sold.</p>
                {s.can("products.manage") && <Link href="/products" className="mt-1 text-xs font-semibold text-[#f40009] hover:underline">Set its price on the Products page →</Link>}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ---------- Cart ---------- */}
      <aside id="cart" aria-label="Current sale" className="mb-20 flex flex-col rounded-3xl border border-line bg-surface shadow-lg shadow-black/5 lg:sticky lg:top-[4.5rem] lg:mb-0 lg:h-[calc(100dvh-5.25rem)] lg:overflow-hidden">
        {/* On a computer the whole sale scrolls as one column (customer, items, payment), with the total and Charge always in view below. */}
        <div className="min-h-0 flex-1 lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-width:thin]">
        <div className="space-y-2.5 border-b border-line p-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold tracking-tight whitespace-nowrap">Current sale {items > 0 && <span className="ml-1 text-sm font-medium text-ink-soft">· {items}</span>}</h2>
            <div className="flex items-center gap-2">
              <FilterSelect id="channel" label="Order type" value={channel} onChange={(v) => setChannel(v as keyof typeof CHANNEL_LABEL)}>
                {Object.entries(CHANNEL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </FilterSelect>
              {cart.length > 0 && <button type="button" onClick={reset} className="text-sm font-semibold text-[#c23a3a] hover:underline">Clear</button>}
            </div>
          </div>
          {(cart.length > 0 || heldSales.held.length > 0) && (
            <div className="flex items-center gap-2">
              {cart.length > 0 && (
                <button
                  type="button" onClick={() => { if (!holdSale()) setHoldList(true); }} disabled={heldSales.full}
                  title={heldSales.full ? `Only ${MAX_HELD} sales can be on hold at once. Finish or discard one first.` : "Put this sale aside and serve the next customer"}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-line py-1.5 text-xs font-semibold text-ink-soft transition hover:border-ink-soft hover:text-ink disabled:opacity-40"
                >
                  <Svg d={ICON.box} className="size-3.5" /> Hold this sale
                </button>
              )}
              {heldSales.held.length > 0 && (
                <button
                  type="button" onClick={() => setHoldList(true)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#f40009]/30 bg-[#fff5f5] py-1.5 text-xs font-semibold text-[#a50006] transition hover:border-[#f40009]"
                >
                  On hold · {heldSales.held.length}
                </button>
              )}
            </div>
          )}
          <CustomerPicker value={customer} onChange={(c) => { setCustomer(c); setErrors({}); }} />
          {draft.restoredAt && cart.length > 0 && (
            <p role="status" className="flex items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <span>Continued from your draft of {formatDateTime(new Date(draft.restoredAt).toISOString())}.</span>
              <button type="button" onClick={reset} className="shrink-0 font-semibold text-[#c23a3a] hover:underline">Start afresh</button>
            </p>
          )}
        </div>

        <div className="min-h-32 p-1.5">
          {cart.length === 0 ? (
            <div className="grid h-full place-items-center px-6 py-10 text-center">
              <div>
                <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#ffe9ea] text-[#f40009]"><Svg d={ICON.cart} className="size-7" /></span>
                <p className="mt-4 font-semibold">The cart is empty</p>
                <p className="mt-1 text-sm text-ink-soft">Click a price on any product to add it.</p>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-line/70">
              {cart.map((l) => l.mix ? (
                <li key={l.key} className="rounded-xl px-2 py-2 hover:bg-[#fff5f5]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{l.product.name}</p>
                      <p className="text-xs font-semibold text-[#f40009]">Mixed crate · {l.mix.label}</p>
                      <p className="text-xs text-ink-soft">{countIn(l.qty, l.unit.name).toLowerCase()} × {formatKobo(l.price)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold">{formatKobo(l.price * l.qty)}</p>
                      <button type="button" onClick={() => removeLine(l)} aria-label={`Remove mixed crate with ${l.product.name}`} className="mt-1 text-xs font-semibold text-[#c23a3a] hover:underline">Remove crate</button>
                    </div>
                  </div>
                </li>
              ) : (
                <li key={l.key} className={`rounded-xl px-2 py-2 ${short(l) ? "bg-red-50" : "hover:bg-[#fff5f5]"}`}>
                  {/* Name on its own line (never cut short), then price each, quantity and line total underneath. */}
                  <div className="flex items-start gap-2">
                    <p className="min-w-0 flex-1 text-[13px] leading-snug font-semibold" title={l.product.name}>
                      {l.product.name}
                      {l.product.units.length > 1 && unitLabel(l.unit.name) ? <span className="font-medium text-ink-soft capitalize"> · {l.unit.name.toLowerCase()}</span> : ""}
                    </p>
                    <button type="button" onClick={() => remove(l.key)} aria-label={`Remove ${l.product.name}`} className="-mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg text-ink-soft transition hover:bg-red-50 hover:text-[#c23a3a]"><Svg d={ICON.x} className="size-3.5" /></button>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <p className="min-w-0 flex-1 truncate text-[11.5px] text-ink-soft tabular-nums">
                      {l.price < l.unit.price && <span className="mr-1 line-through">{formatKobo(l.unit.price)}</span>}{formatKobo(l.price)} each
                    </p>
                    <div className="flex shrink-0 items-center rounded-lg border border-line bg-white">
                      <button type="button" aria-label="One less" onClick={() => (l.qty > 1 ? setQty(l.key, l.qty - 1) : remove(l.key))} className="grid size-7 place-items-center text-ink-soft hover:text-ink"><Svg d={ICON.minus} className="size-3.5" /></button>
                      <input aria-label={`Quantity of ${l.product.name}`} inputMode="numeric" value={l.qty} onChange={(e) => setQty(l.key, parseInt(e.target.value.replace(/\D/g, ""), 10))} className="h-7 w-10 border-x border-line bg-transparent text-center text-[13px] font-semibold focus:outline-none" />
                      <button type="button" aria-label="One more" onClick={() => setQty(l.key, l.qty + 1)} className="grid size-7 place-items-center text-ink-soft hover:text-ink"><Svg d={ICON.plus} className="size-3.5" /></button>
                    </div>
                    <p className="w-[6.25rem] shrink-0 text-right text-[13.5px] font-bold tabular-nums">{formatKobo(l.price * l.qty)}</p>
                  </div>
                  {short(l) && <p className="mt-1 text-xs font-semibold text-[#c23a3a]">Not enough in stock</p>}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Totals and payment */}
        <div className="space-y-2.5 border-t border-line bg-[#fbfdfc] px-3 py-2.5">
          <EmptiesPanel rows={plan.rows} mode={mode} onChange={(id, q) => setReturned((r) => ({ ...r, [id]: Math.max(0, q) }))} />
          {/* Giving a discount is its own step, so what was given is on the bill in plain sight and can be changed
              or taken off again without pulling the sale apart. */}
          {canDiscount && cart.length > 0 && (
            listTotal > total ? (
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="text-ink-soft">Discount{off > 0 && listTotal - total > off ? " (product and purchase)" : off > 0 ? " off the purchase" : " off a product"}</span>
                <span className="flex items-center gap-2">
                  <span className="font-semibold tabular-nums text-[#a50006]">−{formatKobo(listTotal - total)}</span>
                  <button type="button" onClick={() => setDiscounting(true)} className="text-xs font-semibold text-[#f40009] hover:underline">Change</button>
                </span>
              </div>
            ) : (
              <button type="button" onClick={() => setDiscounting(true)} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line py-2 text-xs font-semibold text-ink-soft transition hover:border-[#f40009] hover:bg-[#fff5f5] hover:text-[#f40009]">
                <Svg d={ICON.edit} className="size-3.5" /> Give a discount
              </button>
            )
          )}
          {!canDiscount && listTotal > total && <div className="flex justify-between text-sm text-ink-soft"><span>Discount</span><span>−{formatKobo(listTotal - total)}</span></div>}
          {plan.deposit > 0 && <div className="flex justify-between text-sm text-ink-soft"><span>Goods</span><span>{formatKobo(goods)}</span></div>}
          {plan.deposit > 0 && <div className="flex justify-between text-sm text-ink-soft"><span>Container deposit</span><span>{formatKobo(plan.deposit)}</span></div>}

          {cart.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">How is the customer paying?</p>
                {rows.length === 1 && remaining === 0 && change === 0 && (
                  <button type="button" onClick={startSplit} className="text-xs font-semibold text-[#f40009] hover:underline">Split payment</button>
                )}
              </div>

              {resolved.map((r, i) => (
                <div key={r.id} className="rounded-xl border border-line bg-white p-3 shadow-sm">
                  <div className="flex items-center gap-2">
                    <span className="w-24 shrink-0 text-sm font-semibold">{METHOD_PAY_LABEL[r.method]}</span>
                    <div className="relative flex-1">
                      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-ink-soft" aria-hidden="true">₦</span>
                      <input
                        id={i === 0 ? "pay-first" : undefined} placeholder="0"
                        aria-label={`${METHOD_PAY_LABEL[r.method]} amount`} inputMode="decimal" value={rows.find((x) => x.id === r.id)?.amount ?? koboToInput(r.kobo)}
                        onChange={(e) => setRows((all) => all.map((x) => (x.id === r.id ? { ...x, amount: e.target.value.replace(/[^0-9.,]/g, "") } : x)))}
                        className={`${inputClass} min-h-10 pl-7 text-right font-semibold`}
                      />
                    </div>
                    <button type="button" aria-label={`Remove ${METHOD_PAY_LABEL[r.method]} payment`} onClick={() => setRows((all) => all.filter((x) => x.id !== r.id))} className="grid size-9 place-items-center rounded-lg text-ink-soft hover:bg-red-50 hover:text-[#c23a3a]"><Svg d={ICON.x} /></button>
                  </div>
                  {r.method === "transfer" && (
                    <TransferTarget accounts={accounts} terminals={terminals} value={rows.find((x) => x.id === r.id)?.transfer ?? {}} terminal={rows.find((x) => x.id === r.id)?.terminal}
                      onChange={(v) => setRows((all) => all.map((x) => (x.id === r.id ? { ...x, transfer: v } : x)))}
                      onTerminal={(id) => setRows((all) => all.map((x) => (x.id === r.id ? { ...x, terminal: id } : x)))} />
                  )}
                  {r.method === "pos" && <TerminalSelect terminals={terminals} value={terminalOf(rows.find((x) => x.id === r.id)?.terminal, terminals)} onChange={(id) => setRows((all) => all.map((x) => (x.id === r.id ? { ...x, terminal: id } : x)))} />}
                </div>
              ))}

              {credit && remaining > 0 && (
                <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm font-semibold text-amber-800">
                  <span>On credit{customer ? ` · ${customer.name}` : ""}</span>
                  <span className="flex items-center gap-2">{formatKobo(remaining)}
                    <button type="button" aria-label="Remove credit" onClick={() => setCredit(false)} className="grid size-7 place-items-center rounded-lg hover:bg-amber-100"><Svg d={ICON.x} /></button>
                  </span>
                </div>
              )}

              {remaining > 0 && !credit && rows.length > 0 && (
                <p className="flex justify-between rounded-xl bg-[#ffe9ea] px-3 py-2.5 text-sm font-bold text-[#a50006]"><span>Still to allocate</span><span>{formatKobo(remaining)}</span></p>
              )}

              {remaining > 0 && !credit && (
                <div>
                  {rows.length > 0 && <p className="mb-1.5 text-xs text-ink-soft">Pay the rest with:</p>}
                  <div className="grid grid-cols-4 gap-1.5">
                    {(Object.keys(METHOD_PAY_LABEL) as Method[]).map((m) => (
                      <button key={m} type="button" onClick={() => addPayment(m)} className="min-h-10 rounded-xl border border-line bg-white px-1 text-[12.5px] leading-tight font-semibold shadow-sm transition hover:border-[#ff3b3f] hover:bg-[#ffe9ea] active:scale-[0.97]">
                        {rows.length ? "+ " : ""}{METHOD_PAY_LABEL[m]}
                      </button>
                    ))}
                    <button type="button" onClick={() => setCredit(true)} className="min-h-10 rounded-xl border border-amber-200 bg-amber-50 px-1 text-[12.5px] leading-tight font-semibold text-amber-800 shadow-sm transition hover:bg-amber-100 active:scale-[0.97]">
                      {rows.length ? "+ " : ""}{rows.length ? "Rest on credit" : "On credit"}
                    </button>
                  </div>
                  {rows.length === 0 && <p className="mt-1.5 text-[11px] text-ink-soft">Paying two ways? Pick one, then Split payment.</p>}
                </div>
              )}

              {change > 0 && <p className="flex justify-between rounded-xl bg-[#ffe9ea] px-3 py-2.5 text-sm font-bold text-[#a50006]"><span>Change to give</span><span>{formatKobo(change)}</span></p>}
              {rows.length > 0 && remaining === 0 && change === 0 && <p className="flex justify-between rounded-xl bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-800"><span>Fully paid</span><span>{formatKobo(total)}</span></p>}
            </div>
          )}

          {errorText && <ErrorNote>{errorText}</ErrorNote>}
          {blocker && cart.length > 0 && <p className="text-xs font-medium text-amber-700">{blocker}</p>}

        </div>
        </div>

        {/* The charge bar never scrolls away: it sticks to the bottom of the screen on phones and tablets, and to the bottom of the panel on wide screens. */}
        <div className="sticky bottom-0 z-10 shrink-0 space-y-2 rounded-b-3xl border-t border-line bg-[#fbfdfc] px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-[0_-6px_16px_-12px_rgba(0,0,0,0.25)] lg:static">
          <div className="flex items-baseline justify-between"><span className="text-sm font-medium text-ink-soft">Total{items > 0 ? ` · ${items} item${items === 1 ? "" : "s"}` : ""}</span><span className="text-2xl font-bold tracking-tight tabular-nums">{formatKobo(total)}</span></div>
          <Button className="w-full text-base" disabled={!!blocker} busy={sell.isPending} onClick={() => { setErrors({}); sell.mutate(); }}>
            {paid === 0 && cart.length ? `Sell on credit · ${formatKobo(total)}` : `Charge ${formatKobo(total)}`}
          </Button>
        </div>
      </aside>

      {/* Mobile bar */}
      {cart.length > 0 && !cartInView && (
        <a href="#cart" className="fixed inset-x-4 bottom-4 z-30 flex items-center justify-between rounded-2xl bg-[#f40009] px-5 py-4 font-semibold text-white shadow-2xl shadow-black/30 lg:hidden">
          <span className="flex items-center gap-2"><Svg d={ICON.cart} className="size-5" /> {items} item{items === 1 ? "" : "s"}</span>
          <span>{formatKobo(total)} · Review</span>
        </a>
      )}

      {done && (
        <Modal title="Sale complete" onClose={() => setDone(null)}>
          <div className="text-center">
            <span className="mx-auto grid size-16 place-items-center rounded-full bg-[#ffe9ea] text-[#f40009] ring-8 ring-[#ffe9ea]/50"><Svg d={ICON.check} className="size-8" /></span>
            <p className="mt-4 text-3xl font-bold tracking-tight">{formatKobo(done.sale.total + (done.sale.deposit_total ?? 0))}</p>
            {(done.sale.deposit_total ?? 0) > 0 && <p className="mt-1 text-xs text-ink-soft">includes {formatKobo(done.sale.deposit_total ?? 0)} container deposit</p>}
            <p className="mt-1 text-sm text-ink-soft">{done.sale.number} · {done.sale.customer?.name ?? "Walk-in customer"}</p>
            {done.change > 0 && <p className="mx-auto mt-4 max-w-xs rounded-xl bg-[#ffe9ea] px-4 py-3 text-lg font-bold text-[#a50006]">Give change: {formatKobo(done.change)}</p>}
            {done.sale.balance_due > 0 && <p className="mx-auto mt-4 max-w-xs rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">{formatKobo(done.sale.balance_due)} put on {done.sale.customer?.name}&apos;s account</p>}
          </div>
          <div className="mt-6 grid gap-2 sm:grid-cols-2">
            <button type="button" onClick={() => printReceipt(done.sale.id)} disabled={printing} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-semibold shadow-sm transition hover:border-[#ff3b3f]/40 hover:bg-[#fff5f5] disabled:opacity-60"><Svg d={ICON.print} /> {printing ? "Preparing…" : "Print receipt"}</button>
            <Button onClick={() => { setDone(null); focusIfDesktop(searchRef.current); }}>New sale</Button>
          </div>
          <ReceiptShareButton className="mt-2 w-full" sale={done.sale} store={s.store} payTo={payTo} />
          <p className="mt-3 text-center text-sm"><Link href={`/sales/view?id=${done.sale.id}`} className="font-semibold text-[#f40009] hover:underline">View sale details</Link></p>
        </Modal>
      )}
    </div>
  );
}

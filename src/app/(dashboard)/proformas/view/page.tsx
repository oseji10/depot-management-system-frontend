"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const noSubscribe = () => () => {};
import { DeleteButton } from "../../../../components/delete-button";
import { ProformaDocument } from "../../../../components/proforma-document";
import { ProformaSlip } from "../../../../components/proforma-slip";
import { RollPicker } from "../../../../components/roll-picker";
import { withSuspense } from "../../../../components/suspense-page";
import { Badge, Button, ICON, Modal, SelectField, Svg } from "../../../../components/ui";
import { WhatsAppPdfButton } from "../../../../components/whatsapp-pdf-button";
import { useIdParam } from "../../../../hooks/id-param";
import { useSession } from "../../../../hooks/session";
import { captureA4 } from "../../../../lib/a4-capture";
import { api } from "../../../../lib/api";
import { ROLL, useRoll } from "../../../../lib/paper";
import { formatDate, formatKobo } from "../../../../lib/format";
import { PROFORMA_LABEL, PROFORMA_TONE } from "../../../../lib/status";
import type { Paginated, Proforma, ProformaStatus, Warehouse } from "../../../../lib/types";
import { isIosHomeScreenApp, proformaFile } from "../../../../lib/proforma-pdf";

function message(p: Proforma, storeName: string) {
  const out = [`*${storeName}*`, `PROFORMA INVOICE ${p.number}`];
  if (p.valid_until) out.push(`Valid until: ${formatDate(p.valid_until)}`);
  out.push(`For: ${p.customer_name}`, "");
  for (const l of p.lines ?? []) out.push(`${l.quantity} x ${l.description.replace(/ · (pcs?|pc\.?|pieces?)$/i, "")} @ ${formatKobo(l.unit_price)} = ${formatKobo(l.line_total)}`);
  if (p.discount > 0) out.push(`Discount: -${formatKobo(p.discount)}`);
  if (p.delivery_fee > 0) out.push(`Delivery: ${formatKobo(p.delivery_fee)}`);
  out.push("", `*Total: ${formatKobo(p.total)}*`);
  if (p.terms) out.push("", p.terms);
  return out.join("\n");
}

function ProformaPage() {
  const id = useIdParam();
  const s = useSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [converting, setConverting] = useState(false);
  // Printing on the till roll: the slip replaces the A4 page for that one print, once its logo has loaded.
  const [slip, setSlip] = useState(false);
  const printed = useRef(false);
  const printSlip = () => { printed.current = false; setSlip(true); };
  const slipReady = () => {
    if (printed.current) return;
    printed.current = true;
    requestAnimationFrame(() => window.print());
  };
  useEffect(() => {
    if (!slip) return;
    const done = () => setSlip(false);
    window.addEventListener("afterprint", done);
    const fallback = window.setTimeout(slipReady, 2500); // print anyway if the logo never settles
    return () => { window.removeEventListener("afterprint", done); window.clearTimeout(fallback); };
  }, [slip]);

  const doc = useQuery({ queryKey: ["proforma", id], enabled: !!id, queryFn: () => api<Proforma>(`/proformas/${id}`) });
  const p = doc.data;

  // An iPad (or iPhone) using the app from its Home Screen cannot print the page: there both print buttons open the
  // share sheet with the proforma as a PDF instead (Print, Save to Files, WhatsApp…). The PDF is made ahead, because the
  // share sheet only opens straight from the tap.
  const iosApp = useSyncExternalStore(noSubscribe, isIosHomeScreenApp, () => false);

  // The A4 PDF is a picture of the printed A4 page itself, so it matches desktop.
  const sheet = useRef<HTMLDivElement>(null);
  const a4 = useRef<File | null>(null);
  const [a4Busy, setA4Busy] = useState(false);
  const [a4Error, setA4Error] = useState<string | null>(null);

  const makeA4 = () => captureA4(sheet.current!.querySelector<HTMLElement>("article.proforma")!, `${p!.number}-A4.pdf`);

  // On the iPad, prepare the PDF early, and again when the logo or bank details arrive.
  useEffect(() => {
    a4.current = null;
    const node = sheet.current;
    if (!p || !iosApp || !node) return;
    let run = 0;
    let timer = 0;
    const build = () => {
      const mine = ++run;
      a4.current = null;
      setA4Busy(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        try {
          const f = await captureA4(node.querySelector<HTMLElement>("article.proforma")!, `${p.number}-A4.pdf`);
          if (mine === run) a4.current = f;
        } catch (e) {
          if (mine === run) setA4Error((e as Error).message);
        }
        if (mine === run) setA4Busy(false);
      }, 800);
    };
    const watch = new MutationObserver(build);
    watch.observe(node, { subtree: true, childList: true, attributes: true, characterData: true });
    build();
    return () => { run++; window.clearTimeout(timer); watch.disconnect(); };
  }, [p, iosApp]);

  /** The A4 copy as a PDF, downloaded or shared. */
  const a4Pdf = async () => {
    setA4Error(null);
    try {
      const f = a4.current ?? (a4.current = await makeA4());
      if (typeof navigator.share === "function" && navigator.canShare?.({ files: [f] })) {
        await navigator.share({ files: [f] });
        return;
      }
      const url = URL.createObjectURL(f);
      const a = document.createElement("a");
      a.href = url; a.download = f.name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setA4Error(`${(e as Error).message || "The A4 PDF could not be made."} Tap again.`);
    }
  };

  const roll = useRoll();
  const pdf = useRef<File | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  useEffect(() => {
    pdf.current = null;
    if (!p || !iosApp) return;
    let live = true;
    proformaFile(p, s.store).then((f) => { if (live) pdf.current = f; }).catch(() => undefined);
    return () => { live = false; };
  }, [p, iosApp, s.store]);
  const sharePdf = async () => {
    setPdfError(null);
    try {
      const f = pdf.current ?? await proformaFile(p!, s.store);
      if (typeof navigator.share === "function" && navigator.canShare?.({ files: [f] })) {
        // The PDF alone. Sent with a title or text as well, iOS treats the words as a second item and saving
        // puts a .txt next to the PDF.
        await navigator.share({ files: [f] });
        return;
      }
      // No share sheet: open the PDF itself (its page has Share → Print).
      const url = URL.createObjectURL(f);
      if (!window.open(url, "_blank")) window.location.href = url;
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // they closed the share sheet
      setPdfError(`${(e as Error).message || "The PDF could not be made."} Tap again.`);
    }
  };

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["proforma", id] });
    queryClient.invalidateQueries({ queryKey: ["list", "/proformas"] });
  };

  const setStatus = useMutation({
    mutationFn: (status: ProformaStatus) => api(`/proformas/${id}/status`, { method: "POST", body: { status } }),
    onSuccess: refresh,
  });

  if (!p) return <p className="text-sm text-ink-soft">{doc.error ? (doc.error as Error).message : "Loading…"}</p>;

  const manage = s.can("proformas.manage");
  const open = ["draft", "sent", "accepted"].includes(p.status);

  const actions = (
    <>
      <WhatsAppPdfButton label="WhatsApp (PDF)" phone={p.customer_phone} who={p.customer_name}
        text={message(p, s.store?.name ?? "")} cacheKey={`proforma:${p.id}:${p.total}:${p.lines?.length ?? 0}`}
        make={() => proformaFile(p, s.store)}
        link={{ kind: "proforma", refId: p.id, caption: "Proforma invoice" }} />
      {manage && open && <Link href={`/proformas/edit?id=${p.id}`}><Button variant="secondary">Edit</Button></Link>}
    </>
  );

  return (
    <>
      <div className="mx-auto mb-5 flex max-w-4xl flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href="/proformas" className="text-sm font-semibold text-[#f40009] hover:underline">← Proforma invoices</Link>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={PROFORMA_TONE[p.status]}>{PROFORMA_LABEL[p.status]}</Badge>
          {p.is_expired && <Badge tone="warn">Expired</Badge>}
          {p.converted_sale_id && <Link href={`/sales/view?id=${p.converted_sale_id}`} className="text-sm font-semibold text-[#f40009] hover:underline">Open the sale →</Link>}
          {actions}
          {iosApp ? (
            <>
              {/* The A4 copy leads on the tablet; the receipt copy is the short one. */}
              <Button busy={a4Busy} disabled={a4Busy} onClick={() => void a4Pdf()} title="The full A4 invoice, with bank details: Print, Save to Files or send it"><Svg d={ICON.print} /> A4 invoice PDF</Button>
              <Button variant="secondary" onClick={() => void sharePdf()} title="The short till-receipt copy, without bank details"><Svg d={ICON.print} /> Receipt PDF</Button>
            </>
          ) : (
            <>
              <RollPicker />
              <Button variant="secondary" onClick={printSlip} title={`A short receipt-style copy for the ${ROLL[roll].paper} till printer, without bank details`}><Svg d={ICON.print} /> Print {ROLL[roll].paper}</Button>
              <Button onClick={() => window.print()}><Svg d={ICON.print} /> Print A4</Button>
              <Button variant="secondary" onClick={() => void a4Pdf()} title="The A4 copy, with bank details, as a PDF">Download A4 PDF</Button>
            </>
          )}
        </div>
      </div>
      {pdfError && <p role="alert" className="mx-auto mb-3 max-w-4xl rounded-xl bg-red-50 px-3 py-2 text-sm text-[#c23a3a] print:hidden">{pdfError}</p>}
      {a4Error && <p role="alert" className="mx-auto mb-3 max-w-4xl rounded-xl bg-red-50 px-3 py-2 text-sm text-[#c23a3a] print:hidden">{a4Error}</p>}
      <div ref={sheet} className={slip ? "print:hidden" : ""}><ProformaDocument p={p} /></div>
      {slip && <div className="hidden print:block"><ProformaSlip p={p} onLogoSettled={slipReady} /></div>}

      {manage && (
        <div className="mx-auto mt-5 flex max-w-4xl flex-wrap items-center gap-2 print:hidden">
          {p.status === "draft" && <Button variant="secondary" busy={setStatus.isPending} onClick={() => setStatus.mutate("sent")}>Mark as sent</Button>}
          {p.status === "sent" && <Button variant="secondary" busy={setStatus.isPending} onClick={() => setStatus.mutate("accepted")}>Customer accepted</Button>}
          {open && s.can("sales.create") && <Button onClick={() => setConverting(true)}>Convert to sale</Button>}
          {open && <Button variant="ghost" busy={setStatus.isPending} onClick={() => setStatus.mutate("cancelled")}>Cancel proforma</Button>}
          {p.status === "cancelled" && <Button variant="secondary" busy={setStatus.isPending} onClick={() => setStatus.mutate("draft")}>Reopen as draft</Button>}
          {p.status !== "converted" && <DeleteButton path={`/proformas/${p.id}`} noun="proforma" message="It is deleted for good, with its lines. Only a proforma that became a sale is kept (cancel that one instead)." onDone={() => router.push("/proformas")} />}
          {setStatus.error && <p role="alert" className="w-full text-sm text-[#c23a3a]">{(setStatus.error as Error).message}</p>}
        </div>
      )}

      {converting && <ConvertModal proforma={p} onClose={() => setConverting(false)} onDone={(saleId) => { refresh(); router.push(`/sales/view?id=${saleId}`); }} />}
    </>
  );
}

function ConvertModal({ proforma, onClose, onDone }: { proforma: Proforma; onClose: () => void; onDone: (saleId: number) => void }) {
  const warehouses = useQuery({ queryKey: ["pos", "warehouses"], queryFn: () => api<Paginated<Warehouse>>("/warehouses?per_page=100") });
  const list = warehouses.data?.data.filter((w) => w.is_active) ?? [];
  const [warehouseId, setWarehouseId] = useState("");
  const chosen = warehouseId || String(list.find((w) => w.is_default)?.id ?? list[0]?.id ?? "");

  const go = useMutation({
    mutationFn: () => api<{ sale_id: number }>(`/proformas/${proforma.id}/convert`, { method: "POST", body: { warehouse_id: Number(chosen) } }),
    onSuccess: (r) => onDone(r.sale_id),
  });

  return (
    <Modal title={`Convert ${proforma.number} to a sale`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-ink-soft">
          This takes the stock out of the warehouse you choose and records a sale of {formatKobo(proforma.total - proforma.delivery_fee + proforma.discount)} in goods, at the quoted prices.
          {proforma.customer_id ? " Nothing is marked as paid, so it stays on the customer's account until you record payment on the sale." : " This quote has no customer on file. Edit it and pick one first, since a sale with nothing paid must be on credit."}
        </p>
        <SelectField label="Take stock from" value={chosen} onChange={setWarehouseId} options={list.map((w) => ({ value: w.id, label: w.name }))} />
        {go.error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-[#c23a3a]">{(go.error as Error).message}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button busy={go.isPending} disabled={!chosen} onClick={() => go.mutate()}>Convert</Button>
        </div>
      </div>
    </Modal>
  );
}

export default withSuspense(ProformaPage);
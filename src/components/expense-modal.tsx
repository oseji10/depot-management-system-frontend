"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useOptions } from "../hooks/options";
import { useSession } from "../hooks/session";
import { ApiError, api } from "../lib/api";
import { formatKobo, nairaToKobo } from "../lib/format";
import { useOffline } from "./offline-provider";
import { Button, ErrorNote, Field, Modal, MoneyField, SelectField } from "./ui";

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * Log money spent. A van salesman's expense is saved on the phone first (it works with no signal) and comes off the cash
 * they hand in; everyone else records it straight to the books.
 */
/**
 * `trip` records the spending against that trip's imprest, with no "Paid from" to choose. It is how a van salesman
 * enters what he spent out of the running money he was given, and how the office enters it for him.
 */
export function ExpenseModal({ onClose, onSaved, trip }: { onClose: () => void; onSaved?: (note: string) => void; trip?: { id: number; label?: string } }) {
  const s = useSession();
  const offline = useOffline();
  const queryClient = useQueryClient();
  const clientRef = useRef(uid());

  const apiCategories = useOptions("/expense-categories");
  const branches = useOptions("/branches");
  const categories = offline ? (offline.snapshot?.expense_categories ?? []).map((c) => ({ value: c.id, label: c.name })) : apiCategories;

  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "bank" | "imprest">(trip ? "imprest" : "cash");
  const [tripId, setTripId] = useState(trip ? String(trip.id) : "");
  const [paidTo, setPaidTo] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(new Date().toLocaleDateString("en-CA"));
  const [branch, setBranch] = useState("");
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [problem, setProblem] = useState<string | null>(null);

  // Trips a driver is still out on with imprest unspent: what the office charges a driver's spending to.
  const openTrips = useQuery({
    queryKey: ["imprests", "open-trips"],
    queryFn: () => api<{ data: { id: number; number: string; driver: string | null; balance: number }[] }>("/imprests/open-trips"),
    enabled: !offline && method === "imprest" && !trip,
  });
  const chosenTrip = openTrips.data?.data.find((t) => String(t.id) === tripId);

  const needsBranch = !offline && s.level === "store";
  const kobo = nairaToKobo(amount);
  const categoryName = categories.find((c) => String(c.value) === category)?.label ?? "Expense";

  const save = useMutation({
    mutationFn: async () => {
      const common = { category_id: Number(category), amount: kobo, paid_to: paidTo || null, description: description || null };

      if (offline) {
        // On the phone it always goes down as the driver's own spending; the depot books it against their imprest.
        await offline.enqueueExpense({ ...common, method: "cash" as const, category: categoryName, paid_to: paidTo, description });
        return offline.online ? "Saved and being sent to the depot." : "Saved on this phone. It will be sent when you have a signal.";
      }

      await api("/expenses", { method: "POST", body: { ...common, method, expense_date: date, client_ref: clientRef.current,
        ...(method === "imprest" ? { trip_id: Number(tripId) } : {}), ...(needsBranch ? { branch_id: Number(branch) } : {}) } });
      return "Expense recorded.";
    },
    onSuccess: (note) => {
      for (const key of ["expenses", "trip", "field", "dashboard", "reports"]) queryClient.invalidateQueries({ queryKey: [key] });
      onSaved?.(note);
      onClose();
    },
    onError: (e: Error) => {
      if (e instanceof ApiError) setErrors(e.errors ?? {});
      setProblem(e instanceof ApiError && e.errors ? null : e.message);
    },
  });

  return (
    <Modal title="Log an expense" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); setErrors({}); setProblem(null); save.mutate(); }} className="space-y-4">
        {offline && !offline.snapshot && <ErrorNote>Connect once to download the expense categories, then you can log expenses with no signal.</ErrorNote>}
        <SelectField label="What was it for?" value={category} onChange={setCategory} error={errors.category_id?.[0]} required options={[{ value: "", label: "Choose…" }, ...categories]} />
        <MoneyField label="Amount" value={amount} onChange={setAmount} error={errors.amount?.[0]} required autoFocus />
        {!offline && !trip && (
          <SelectField label="Paid from" value={method} onChange={(v) => setMethod(v as "cash" | "bank" | "imprest")} options={[{ value: "cash", label: "Cash on hand" }, { value: "bank", label: "Bank" }, { value: "imprest", label: "A driver's imprest" }]} error={errors.method?.[0]} />
        )}
        {!offline && method === "imprest" && !trip && (
          <>
            <SelectField label="Whose imprest?" value={tripId} onChange={setTripId} required error={errors.trip_id?.[0]}
              options={[{ value: "", label: openTrips.isLoading ? "Loading…" : "Choose a driver…" },
                ...(openTrips.data?.data ?? []).map((t) => ({ value: String(t.id), label: `${t.driver ?? "Driver"} · ${t.number} · ${formatKobo(t.balance)} left` }))]} />
            {openTrips.data && openTrips.data.data.length === 0 && <ErrorNote>No driver is out with imprest at the moment. Give a driver imprest on their trip first.</ErrorNote>}
            {chosenTrip && kobo > chosenTrip.balance && (
              <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                This is more than the {formatKobo(chosenTrip.balance)} left on that imprest. It will be recorded, and the driver is owed the difference when the trip is closed.
              </p>
            )}
          </>
        )}
        <Field label="Paid to (optional)" value={paidTo} onChange={(e) => setPaidTo(e.target.value)} placeholder={offline ? "Filling station, park attendant…" : "Who received the money"} error={errors.paid_to?.[0]} maxLength={120} />
        <Field label="Note (optional)" value={description} onChange={(e) => setDescription(e.target.value)} error={errors.description?.[0]} maxLength={255} />
        {!offline && <Field label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} error={errors.expense_date?.[0]} max={new Date().toLocaleDateString("en-CA")} />}
        {needsBranch && <SelectField label="Branch" value={branch} onChange={setBranch} required error={errors.branch_id?.[0]} options={[{ value: "", label: "Choose…" }, ...branches]} />}
        {offline && <p className="rounded-xl bg-paper px-3.5 py-2.5 text-xs text-ink-soft">Paid from your imprest (the running money you were given for this trip). It does not come off the sales cash you hand in.</p>}
        {(problem || errors.trip) && <ErrorNote>{problem ?? errors.trip[0]}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" busy={save.isPending} disabled={!category || kobo <= 0 || (needsBranch && !branch) || (!offline && method === "imprest" && !tripId) || (!!offline && !offline.snapshot)}>Save expense</Button>
        </div>
      </form>
    </Modal>
  );
}

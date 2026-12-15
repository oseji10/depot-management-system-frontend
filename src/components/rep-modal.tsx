"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useOptions } from "../hooks/options";
import { useSession } from "../hooks/session";
import { ApiError, api } from "../lib/api";
import type { Rep } from "../lib/types";
import { askConfirm } from "./confirm";
import { RoutePicker } from "./route-picker";
import { Button, ErrorNote, Field, Modal, SelectField } from "./ui";

type Machine = { id: number; name: string; provider: string | null; branch_id: number | null; with_rep: boolean };

/** Creates a van salesman (a login and a van of their own), or edits one: details, branch, routes and card terminal. */
export function RepModal({ rep, onClose }: { rep?: Rep; onClose: () => void }) {
  const s = useSession();
  const queryClient = useQueryClient();
  // Every branch this person may put a van salesman in, whatever branch is picked at the top (moving one is allowed).
  const branches = useOptions("/branches-choices");
  const [form, setForm] = useState({
    name: rep?.name ?? "", email: rep?.email ?? "", phone: rep?.phone ?? "", password: "",
    branch_id: rep?.branch_id ? String(rep.branch_id) : s.branch ? String(s.branch.id) : "",
    terminal: rep?.terminal ? String(rep.terminal.id) : "",
  });
  const [routeIds, setRouteIds] = useState<number[]>(rep?.routes?.map((r) => r.id) ?? []);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const branchId = form.branch_id || (branches.length === 1 ? String(branches[0].value) : "");

  // Machines nobody else carries, plus this van salesman's own, for their branch.
  const machines = useQuery({ queryKey: ["trip-terminals", rep?.id ?? 0], queryFn: () => api<{ data: Machine[] }>(`/trips/terminals${rep ? `?rep_id=${rep.id}` : ""}`) });
  const machineList = (machines.data?.data ?? []).filter((m) => !m.branch_id || !branchId || String(m.branch_id) === branchId);

  const save = useMutation({
    mutationFn: () => {
      const common = { name: form.name, phone: form.phone || null, route_ids: routeIds, pos_terminal_id: form.terminal ? Number(form.terminal) : null };
      return rep
        ? api(`/reps/${rep.id}`, { method: "PUT", body: { ...common, email: form.email, branch_id: Number(branchId), ...(form.password ? { password: form.password } : {}) } })
        : api("/reps", { method: "POST", body: { ...common, email: form.email, password: form.password, branch_id: Number(branchId) } });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["reps"] });
      queryClient.invalidateQueries({ queryKey: ["trip-terminals"] });
      queryClient.invalidateQueries({ queryKey: ["list", "/pos-terminals"] });
      onClose();
    },
    onError: (e: Error) => setErrors(e instanceof ApiError ? (e.errors ?? {}) : { _: [e.message] }),
  });

  const done = () => {
    queryClient.invalidateQueries({ queryKey: ["reps"] });
    queryClient.invalidateQueries({ queryKey: ["trip-terminals"] });
    onClose();
  };
  const remove = useMutation({ mutationFn: (id: number) => api(`/reps/${id}`, { method: "DELETE" }) });
  const archive = useMutation({ mutationFn: (id: number) => api(`/reps/${id}/archive`, { method: "POST" }) });

  const archiveMessage = (r: Rep) =>
    `${r.name} leaves the Van Salesmen list and can no longer log in to the van app. Their sales, trips and stock history stay, and you can restore them any time from Archived van salesmen.`;

  /** Delete; when they turn out to have history, offer to archive them instead. */
  const deleteOrArchive = async (r: Rep) => {
    const refused: { message: string | null } = { message: null };
    const ok = await askConfirm({
      title: `Delete ${r.name}?`, message: "Their login and van are removed. This cannot be undone.", confirmLabel: "Delete", danger: true,
      action: async () => {
        try { await remove.mutateAsync(r.id); } catch (e) {
          if (e instanceof ApiError && e.body?.code === "has_history") { refused.message = e.message; return; }
          throw e;
        }
      },
    });
    if (!ok) return;
    if (refused.message === null) return done();
    const archived = await askConfirm({ title: `Archive ${r.name} instead?`, message: `${refused.message}\n\n${archiveMessage(r)}`, confirmLabel: "Archive", danger: false, action: () => archive.mutateAsync(r.id) });
    if (archived) done();
  };

  const archiveNow = async (r: Rep) => {
    if (await askConfirm({ title: `Archive ${r.name}?`, message: archiveMessage(r), confirmLabel: "Archive", danger: false, action: () => archive.mutateAsync(r.id) })) done();
  };

  return (
    <Modal title={rep ? `Edit ${rep.name}` : "New van salesman"} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); setErrors({}); save.mutate(); }} className="space-y-4">
        {!rep && <p className="text-sm text-ink-soft">They get a login and their own van. They can only sell what you issue to them, and only see their own sales.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" value={form.name} onChange={(e) => set("name", e.target.value)} error={errors.name?.[0]} required className="sm:col-span-2" />
          <Field label="Email (their login)" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} error={errors.email?.[0]} required />
          <Field label="Phone" type="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} error={errors.phone?.[0]} />
          <Field
            label={rep ? "New password (optional)" : "Password"} type="password" value={form.password} onChange={(e) => set("password", e.target.value)} error={errors.password?.[0]}
            hint={rep ? "Leave empty to keep the current password." : "At least 8 characters. Share it with them privately."} required={!rep} autoComplete="new-password"
          />
          {branches.length > 1 && (
            <SelectField label="Branch" value={branchId} onChange={(v) => set("branch_id", v)} error={errors.branch_id?.[0]} required
              hint={rep ? "To move them to another branch: they need no stock out (check them in first)." : undefined}
              options={[{ value: "", label: "Choose…" }, ...branches]} />
          )}
          <div className="sm:col-span-2">
            <SelectField
              label="Card terminal (optional)" value={form.terminal} onChange={(v) => set("terminal", v)} error={errors.pos_terminal_id?.[0]}
              hint="The POS machine they carry. Their card payments and POS transfers are tied to it, between trips too. You can also pick one when issuing stock."
              options={[{ value: "", label: "None" }, ...machineList.map((m) => ({ value: m.id, label: `${m.name}${m.provider ? ` · ${m.provider}` : ""}` }))]}
            />
          </div>
        </div>
        <RoutePicker value={routeIds} onChange={setRouteIds} />
        {errors._ && <ErrorNote>{errors._[0]}</ErrorNote>}
        {!Object.keys(errors).length && save.error && <ErrorNote>{(save.error as Error).message}</ErrorNote>}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            {rep && (
              rep.can_delete
                ? <Button type="button" variant="danger" busy={remove.isPending || archive.isPending} onClick={() => void deleteOrArchive(rep)}>Delete</Button>
                : (
                  <div className="flex flex-col items-start gap-1">
                    <Button type="button" variant="secondary" busy={archive.isPending} disabled={!!rep.open_trip} onClick={() => void archiveNow(rep)}>Archive</Button>
                    <p className="max-w-60 text-xs text-ink-soft">{rep.open_trip ? "On a trip: check them in before archiving." : "Has sales or trip history, so they can't be deleted. Archive them to take them off the list."}</p>
                  </div>
                )
            )}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" busy={save.isPending} disabled={!form.name || !form.email || (!rep && form.password.length < 8) || (!!form.password && form.password.length < 8) || !branchId}>{rep ? "Save changes" : "Create van salesman"}</Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

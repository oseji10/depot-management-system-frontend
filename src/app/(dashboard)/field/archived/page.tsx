"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { askConfirm } from "../../../../components/confirm";
import { Button, ICON, PageHeader, TableCard, TableEmpty, TableError, TableLoading, theadClass, thClass } from "../../../../components/ui";
import { useSession } from "../../../../hooks/session";
import { api } from "../../../../lib/api";
import { formatDateTime } from "../../../../lib/format";
import type { Rep } from "../../../../lib/types";

/** Van salesmen with history who were taken off the list instead of deleted. They cannot log in; Restore brings one back. */
export default function ArchivedRepsPage() {
  const s = useSession();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["reps", "archived"], queryFn: () => api<Rep[]>("/reps?archived=1") });
  const restore = useMutation({
    mutationFn: (id: number) => api(`/reps/${id}/restore`, { method: "POST" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["reps"] }),
  });
  const rows = list.data ?? [];

  return (
    <div>
      <PageHeader
        crumb={<Link href="/field" className="hover:underline">← Van Salesmen</Link>}
        title="Archived van salesmen"
        description="Van salesmen with sales or trip history who were taken off the list instead of being deleted. They cannot log in to the van app, and all their history is kept. Restore one to use them again."
      />
      <TableCard min="40rem">
        <thead className={theadClass}>
          <tr>
            <th scope="col" className={`${thClass} px-5`}>Van Salesman</th>
            <th scope="col" className={thClass}>Branch</th>
            <th scope="col" className={thClass}>Archived</th>
            <th scope="col" className={thClass}><span className="sr-only">History</span></th>
            <th><span className="sr-only">Restore</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {list.isLoading && <TableLoading cols={5} />}
          {list.error && <TableError cols={5} message={(list.error as Error).message} />}
          {list.data && rows.length === 0 && <TableEmpty cols={5} title="No archived van salesmen" icon={ICON.people} hint="When a van salesman with history is deleted, you can archive them instead, and they show here." />}
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="px-5 py-3.5">
                <span className="font-semibold">{r.name}</span>
                <span className="block text-xs text-ink-soft">{[r.email, r.phone].filter(Boolean).join(" · ")}</span>
              </td>
              <td className="px-4 py-3.5 text-ink-soft">{r.branch?.name ?? "–"}</td>
              <td className="px-4 py-3.5 text-ink-soft">{r.archived_at ? formatDateTime(r.archived_at) : "–"}</td>
              <td className="px-4 py-3.5 text-sm"><Link href={`/field/trips?rep=${r.id}`} className="font-semibold text-[#f40009] hover:underline">Trips</Link></td>
              <td className="px-4 py-3.5 text-right">
                {s.can("trips.manage") && (
                  <Button size="sm" variant="secondary" busy={restore.isPending && restore.variables === r.id}
                    onClick={() => void askConfirm({ title: `Restore ${r.name}?`, message: "They go back on the Van Salesmen list and can log in to the van app again.", confirmLabel: "Restore", danger: false, action: () => restore.mutateAsync(r.id) })}>
                    Restore
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </TableCard>
    </div>
  );
}

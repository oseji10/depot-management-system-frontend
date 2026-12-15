"use client";

import { askConfirm } from "./confirm";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../lib/api";
import { Button } from "./ui";

/**
 * Deletes a record after a confirmation. Deleted records are hidden, not destroyed, and the server refuses (with the reason shown here)
 * when the record has already been used by something real.
 */
export function DeleteButton({ path, noun, onDone, size = "md", label = "Delete", message }: { path: string; noun: string; onDone: () => void; size?: "sm" | "md"; label?: string; /** What deleting does, when it is not the usual hide. */ message?: string }) {
  const [error, setError] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: () => api(path, { method: "DELETE" }),
    onSuccess: () => { setError(null); onDone(); },
    // A refusal (with its reason) shows in the confirmation window.
  });

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button type="button" size={size} variant="danger" busy={remove.isPending}
        onClick={() => { setError(null); void askConfirm({ title: `Delete this ${noun}?`, message: message ?? "It will be hidden from the system. If it has already been used, it cannot be deleted.", confirmLabel: "Delete", danger: true, action: () => remove.mutateAsync() }); }}>
        {label}
      </Button>
      {error && <span role="alert" className="max-w-xs text-xs text-[#c23a3a]">{error}</span>}
    </span>
  );
}

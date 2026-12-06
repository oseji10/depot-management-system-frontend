"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import type { PackagingType } from "../lib/types";

/** The business's packaging types (Settings → Packaging types). */
export function usePackagingTypes() {
  const q = useQuery({ queryKey: ["options", "/packaging-types"], queryFn: () => api<{ data: PackagingType[] }>("/packaging-types"), staleTime: 60_000 });
  const all = q.data?.data ?? [];
  const byCode = (code: string) => all.find((p) => p.code === code);

  return {
    all,
    byCode,
    /** Short label for a code: "RGB" for "RGB (returnable glass)". */
    label: (code: string) => (byCode(code)?.name ?? code).split(" (")[0],
    /** For a select: the active types, plus the current one even if it has been switched off. */
    options: (current?: string) => all.filter((p) => p.is_active || p.code === current).map((p) => ({ value: p.code, label: p.name })),
  };
}

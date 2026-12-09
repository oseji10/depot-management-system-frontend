"use client";

import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useEffect, useId, useRef, useState } from "react";
import { api } from "../lib/api";
import type { Paginated, Product } from "../lib/types";

/**
 * A searchable drop-down of the active products. Click it to see every product; type to narrow the list by name,
 * SKU or brand. Arrow keys and Enter work too.
 */
export function ProductPicker({ value, onChange, label = "Product" }: {
  value: Product | null;
  onChange: (product: Product | null) => void;
  label?: string;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const deferred = useDeferredValue(text.trim());

  const results = useQuery({
    queryKey: ["product-picker", deferred],
    enabled: open,
    staleTime: 60_000,
    queryFn: () => api<Paginated<Product>>(`/products?per_page=100&status=active${deferred ? `&search=${encodeURIComponent(deferred)}` : ""}`),
  });
  const list = results.data?.data ?? [];

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const pick = (p: Product) => { onChange(p); setOpen(false); setText(""); };

  return (
    <div ref={box} className="relative">
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          value={open ? text : value ? `${value.name}${value.sku ? ` · ${value.sku}` : ""}` : ""}
          onFocus={() => { setOpen(true); setActive(0); }}
          onClick={() => setOpen(true)}
          onChange={(e) => { setText(e.target.value); setOpen(true); setActive(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, list.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            else if (e.key === "Enter" && open && list[active]) { e.preventDefault(); pick(list[active]); }
            else if (e.key === "Escape") setOpen(false);
          }}
          placeholder={value ? `${value.name}` : "Select a product"}
          autoComplete="off"
          className="min-h-11 w-full rounded-xl border border-line bg-surface pr-9 pl-3 text-sm"
        />
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
          className={`pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-soft transition ${open ? "rotate-180" : ""}`}><path d="m6 9 6 6 6-6" /></svg>
      </div>
      {open && (
        <ul id={`${id}-list`} role="listbox" className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-line bg-surface py-1 shadow-lg">
          {results.isLoading && <li className="px-3 py-2 text-sm text-ink-soft">Loading products…</li>}
          {results.isError && <li className="px-3 py-2 text-sm text-[#c23a3a]">Could not load products.</li>}
          {results.data && list.length === 0 && <li className="px-3 py-2 text-sm text-ink-soft">No matching products.</li>}
          {list.map((p, i) => (
            <li key={p.id} role="option" aria-selected={value?.id === p.id}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)} onMouseEnter={() => setActive(i)}
                className={`block w-full px-3 py-2 text-left text-sm ${i === active ? "bg-paper" : ""} ${value?.id === p.id ? "font-semibold" : ""}`}>
                {p.name} <span className="font-normal text-ink-soft">· {p.sku}{p.size_label ? ` · ${p.size_label}` : ""}</span>
              </button>
            </li>
          ))}
          {results.data && results.data.total > list.length && <li className="px-3 py-2 text-xs text-ink-soft">Showing {list.length} of {results.data.total}. Type to find the rest.</li>}
        </ul>
      )}
    </div>
  );
}

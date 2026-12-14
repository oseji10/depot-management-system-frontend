"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Work in progress (a cart, a form) kept on this device while it is being filled, so leaving the page or closing the tab
 * does not lose it. It belongs to one user in one business (and whatever else the key names, e.g. the warehouse), is
 * cleared when the work is saved or the person starts afresh, and is forgotten after a week.
 */
const PREFIX = "depot.draft.";
const KEEP_MS = 7 * 24 * 3600 * 1000;

type Stored<T> = { at: number; value: T };

export function readDraft<T>(key: string): Stored<T> | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const d = JSON.parse(raw) as Stored<T>;
    if (!d || typeof d.at !== "number" || Date.now() - d.at > KEEP_MS) {
      localStorage.removeItem(PREFIX + key);
      return null;
    }
    return d;
  } catch {
    return null;
  }
}

export function writeDraft<T>(key: string, value: T): void {
  try { localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), value })); } catch { /* full or private mode: nothing kept */ }
}

export function clearDraft(key: string): void {
  try { localStorage.removeItem(PREFIX + key); } catch { /* ignore */ }
}

/**
 * Keeps `value` as a draft under `key` (null = not ready yet, e.g. no warehouse chosen). On the first ready render it
 * hands back any saved draft to `restore` (which may refuse it by returning false). Empty values are not kept.
 */
export function useDraft<T>(key: string | null, value: T, opts: { isEmpty: (v: T) => boolean; restore: (v: T) => boolean | void }) {
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const loadedFor = useRef<string | null>(null);
  const optsRef = useRef(opts);
  useEffect(() => { optsRef.current = opts; });

  // Restore once per key.
  useEffect(() => {
    if (!key || loadedFor.current === key) return;
    loadedFor.current = key;
    const d = readDraft<T>(key);
    if (d && !optsRef.current.isEmpty(d.value) && optsRef.current.restore(d.value) !== false) setRestoredAt(d.at);
    else setRestoredAt(null);
  }, [key]);

  // Save as it changes (shortly after the last change).
  useEffect(() => {
    if (!key || loadedFor.current !== key) return;
    const t = setTimeout(() => (optsRef.current.isEmpty(value) ? clearDraft(key) : writeDraft(key, value)), 300);
    return () => clearTimeout(t);
  }, [key, value]);

  const clear = useCallback(() => {
    if (key) clearDraft(key);
    setRestoredAt(null);
  }, [key]);

  return { restoredAt, clear };
}

/** "user 4, business 2" part of a draft key, so one person's draft never opens for another. */
export function draftOwner(s: { user: { id: number }; store: { id: number } | null }): string {
  return `${s.user.id}.${s.store?.id ?? 0}`;
}

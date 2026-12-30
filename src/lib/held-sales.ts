"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Sales put aside part-way through, so the queue keeps moving.
 *
 * A customer paying by transfer can take a few minutes, and the people behind him should not have to wait for his
 * bank. The sale he has already rung up is put on hold, the next customer is served on the same till, and his is
 * picked up again when the money lands.
 *
 * They live on this machine, like the draft of a sale in progress: a till is a place, not an account, and a sale
 * held at the Loko counter is picked up at the Loko counter. Nothing is sent to the server, so this works with no
 * network at all, which is the moment it matters most.
 */
const PREFIX = "depot.held.";
const KEEP_MS = 7 * 24 * 3600 * 1000;
/** Enough for any real queue; past this the oldest is the one to deal with, not another hold. */
export const MAX_HELD = 20;

export type Held<T> = {
  id: string;
  /** Who it is for: the customer's name, or "Walk-in". */
  label: string;
  /** What is on it, for telling two holds apart at a glance. */
  items: number;
  total: number;
  /** How they were going to pay, when that was already chosen — the reason most sales go on hold. */
  paying?: string;
  at: number;
  value: T;
};

function read<T>(key: string): Held<T>[] {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return [];
    const list = JSON.parse(raw) as Held<T>[];
    if (!Array.isArray(list)) return [];
    const fresh = list.filter((h) => h && typeof h.at === "number" && Date.now() - h.at <= KEEP_MS);
    if (fresh.length !== list.length) write(key, fresh);
    return fresh;
  } catch {
    return [];
  }
}

function write<T>(key: string, list: Held<T>[]): void {
  try {
    if (list.length === 0) localStorage.removeItem(PREFIX + key);
    else localStorage.setItem(PREFIX + key, JSON.stringify(list));
  } catch {
    /* full or private mode: nothing kept */
  }
}

/** Every till open on this machine shows the same holds, so one is never stranded in a tab nobody looks at. */
const listeners = new Set<() => void>();
const announce = () => listeners.forEach((fn) => fn());

/**
 * The sales on hold at this till. `key` is the till (null until a warehouse is chosen), the same name the draft of
 * the sale in progress uses.
 */
export function useHeldSales<T>(key: string | null) {
  const [held, setHeld] = useState<Held<T>[]>([]);

  const refresh = useCallback(() => setHeld(key ? read<T>(key) : []), [key]);

  useEffect(() => {
    refresh();
    listeners.add(refresh);
    // Another tab on the same machine holding or picking one up counts too.
    const onStorage = (e: StorageEvent) => { if (e.key === PREFIX + key) refresh(); };
    window.addEventListener("storage", onStorage);
    return () => { listeners.delete(refresh); window.removeEventListener("storage", onStorage); };
  }, [key, refresh]);

  /** Put one aside. Returns false when there is no room left. */
  const hold = useCallback((entry: Omit<Held<T>, "id" | "at">): boolean => {
    if (!key) return false;
    const list = read<T>(key);
    if (list.length >= MAX_HELD) return false;
    write(key, [{ ...entry, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, at: Date.now() }, ...list]);
    announce();
    return true;
  }, [key]);

  /** Take one off hold and hand it back; it stops being held. */
  const take = useCallback((id: string): Held<T> | null => {
    if (!key) return null;
    const list = read<T>(key);
    const found = list.find((h) => h.id === id) ?? null;
    if (found) { write(key, list.filter((h) => h.id !== id)); announce(); }
    return found;
  }, [key]);

  const discard = useCallback((id: string) => {
    if (!key) return;
    write(key, read<T>(key).filter((h) => h.id !== id));
    announce();
  }, [key]);

  return { held, hold, take, discard, full: held.length >= MAX_HELD };
}

/** "4 minutes ago", for a list where what matters is how long someone has been waiting. */
export function heldFor(at: number, now: number = Date.now()): string {
  const mins = Math.max(0, Math.round((now - at) / 60000));
  if (mins < 1) return "just now";
  if (mins === 1) return "1 minute ago";
  if (mins < 60) return `${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  if (hours === 1) return "about an hour ago";
  if (hours < 24) return `${hours} hours ago`;
  return new Date(at).toLocaleDateString("en-NG", { day: "numeric", month: "short" });
}

"use client";

import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

type Options = {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button, for deleting, cancelling or voiding. */
  danger?: boolean;
  /** Run the action inside the window: it shows "working", stays open with the error if it fails, closes when it succeeds. */
  action?: () => Promise<unknown>;
};

/**
 * An in-app confirmation window, in place of the browser's alert box. Resolves true when confirmed (and, with an action,
 * once the action has succeeded), false when cancelled.
 *
 *   if (await askConfirm({ message: "Delete this?", danger: true })) remove.mutate();
 */
export function askConfirm(opts: Options | string): Promise<boolean> {
  const o: Options = typeof opts === "string" ? { message: opts } : opts;
  if (typeof document === "undefined") return Promise.resolve(false);

  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const close = (ok: boolean) => {
      resolve(ok);
      setTimeout(() => { root.unmount(); host.remove(); }, 0);
    };
    root.render(<ConfirmWindow o={o} onClose={close} />);
  });
}

function ConfirmWindow({ o, onClose }: { o: Options; onClose: (ok: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const go = async () => {
    if (!o.action) return onClose(true);
    setBusy(true);
    setError(null);
    try {
      await o.action();
      onClose(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work. Try again.");
      setBusy(false);
    }
  };

  const red = o.danger ?? /\b(delete|remove|cancel|void|archive)\b/i.test(o.message);

  return (
    <div className="animate-fade fixed inset-0 z-[60] flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={() => !busy && onClose(false)}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message" onMouseDown={(e) => e.stopPropagation()}
        className="animate-rise w-full rounded-t-3xl bg-surface p-6 shadow-2xl sm:max-w-md sm:rounded-3xl">
        <h2 id="confirm-title" className="text-lg font-semibold tracking-tight">{o.title ?? (red ? "Are you sure?" : "Please confirm")}</h2>
        <p id="confirm-message" className="mt-2 text-sm whitespace-pre-line text-ink-soft">{o.message}</p>
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-[#c23a3a]">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" disabled={busy} onClick={() => onClose(false)} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-ink-soft transition hover:bg-paper disabled:opacity-50">
            {error ? "Close" : o.cancelLabel ?? "Cancel"}
          </button>
          {/* Autofocus the safe choice for a red action; the confirm button otherwise. */}
          <button type="button" disabled={busy} onClick={() => void go()} autoFocus={!red}
            className={`min-h-11 rounded-xl px-5 text-sm font-semibold text-white transition disabled:opacity-60 ${red ? "bg-[#c23a3a] hover:bg-[#a82f2f]" : "bg-[#f40009] hover:bg-[#d40008]"}`}>
            {busy ? "Working…" : error ? "Try again" : o.confirmLabel ?? (red ? "Yes, go ahead" : "Confirm")}
          </button>
        </div>
      </div>
    </div>
  );
}

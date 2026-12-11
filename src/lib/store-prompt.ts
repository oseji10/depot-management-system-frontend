/**
 * A platform admin viewing "All stores" who does something that belongs to one business (saving a form, opening a
 * business-only page) is asked which business, in a pop-up, instead of being told to "select a store first". The request
 * then goes through as if the store had been picked beforehand. The Shell shows the pop-up; the API client asks here.
 */
type Answer = (storeId: string | null) => void;

let show: ((answer: Answer) => void) | null = null;
let pending: Promise<string | null> | null = null;

/** The Shell registers the pop-up. Returns the unregister function. */
export function onStorePrompt(fn: (answer: Answer) => void): () => void {
  show = fn;
  return () => { if (show === fn) show = null; };
}

/** Ask once, however many requests need it at the same moment. Resolves to the chosen store id, or null if dismissed. */
export function askForStore(): Promise<string | null> {
  if (!show) return Promise.resolve(null);
  if (pending) return pending;
  const open = show;
  pending = new Promise<string | null>((resolve) => open((id) => { pending = null; resolve(id); }));
  return pending;
}

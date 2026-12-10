/**
 * Prints a page of this site without leaving the current tab: the page is loaded in a hidden frame and its own print
 * (?print=1) opens the print dialog over the current tab. The frame is removed once printing is done.
 */
export function printInPlace(path: string, onReady?: () => void): void {
  if (typeof document === "undefined") return;
  document.getElementById("print-frame")?.remove();

  const frame = document.createElement("iframe");
  frame.id = "print-frame";
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  // Off screen but full size: browsers print a zero-sized frame as a blank page.
  Object.assign(frame.style, { position: "fixed", left: "-10000px", top: "0", width: "420px", height: "900px", border: "0", opacity: "0", pointerEvents: "none" });
  frame.src = `${path}${path.includes("?") ? "&" : "?"}print=1`;

  let done = false;
  const cleanup = () => { if (!done) { done = true; setTimeout(() => frame.remove(), 1000); } };
  frame.onload = () => {
    onReady?.();
    try { frame.contentWindow?.addEventListener("afterprint", cleanup); } catch { /* same site, so this should not fail */ }
  };
  setTimeout(cleanup, 120_000); // never leave it behind
  document.body.appendChild(frame);
}

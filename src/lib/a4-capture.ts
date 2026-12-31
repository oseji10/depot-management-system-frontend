// A4 with 10mm margins, in CSS pixels (190mm x 277mm)
const W = 718;
const H = 1047;

/** All the app's CSS, with the print rules switched on. */
function printCss() {
  return Array.from(document.styleSheets).map((sheet) => {
    try {
      const base = sheet.href ?? document.baseURI;
      return Array.from(sheet.cssRules).map((r) => r.cssText).join("\n")
        .replace(/url\("(?!data:|blob:)([^"]+)"\)/g, (_, u) => `url("${new URL(u, base).href}")`);
    } catch { return ""; } // cross-origin stylesheet
  }).join("\n").replace(/@media print/g, "@media all");
}

export async function captureA4(source: HTMLElement, name: string): Promise<File> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);

  const frame = document.createElement("iframe");
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${W}px;height:${H}px;border:0`;
  document.body.appendChild(frame);
  // Stops Tailwind's img reset from pushing captured text downwards
  const fix = document.createElement("style");
  fix.textContent = "body > div:last-child img { display: inline-block !important; }";
  document.head.appendChild(fix);

  try {
    const doc = frame.contentDocument!;
    doc.open(); doc.write("<!doctype html><html><head></head><body></body></html>"); doc.close();
    doc.documentElement.className = document.documentElement.className;
    doc.body.className = document.body.className;
    const style = doc.createElement("style");
    style.textContent = `${printCss()}\nhtml,body{margin:0!important;padding:0!important;background:#fff!important}`;
    doc.head.appendChild(style);

    const article = doc.importNode(source, true);
    doc.body.appendChild(article);
    const footer = article.lastElementChild as HTMLElement; // the closing band
    footer.style.position = "static";
    footer.style.fontSize = "11px";
    doc.body.appendChild(footer);
    article.style.paddingBottom = "0";

    await doc.fonts.ready;
    await Promise.all(Array.from(doc.images).map((i) => i.decode().catch(() => undefined)));

    const top = article.getBoundingClientRect().top;
    const box = (el: Element) => el.getBoundingClientRect();
    const table = article.querySelector("table")!;
    const head = table.querySelector("thead")!;
    const total = box(article).height;
    const headTop = box(head).top - top;
    const headH = box(head).height;
    const tableBottom = box(table).bottom - top;
    // Places where a page may break without cutting through anything
    const cuts = [...table.querySelectorAll("tbody tr"), table.nextElementSibling, article.querySelector("section")]
      .filter((el): el is Element => !!el)
      .map((el) => box(el).bottom - top);

    const scale = Math.min(3, Math.sqrt(16_000_000 / (W * total))); // iOS canvas size limit
    const options = { scale, backgroundColor: "#ffffff", useCORS: true, windowWidth: W, windowHeight: H };
    const body = await html2canvas(article, options);
    const band = await html2canvas(footer, options);
    const room = H - band.height / scale - 8;

    const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
    let start = 0;
    while (start < total - 1) {
      const repeat = start > headTop && start < tableBottom ? headH : 0;
      const limit = start + room - repeat;
      const fits = cuts.filter((c) => c > start && c <= limit);
      const end = total <= limit ? total : fits.length ? Math.max(...fits) : limit;

      const page = document.createElement("canvas");
      page.width = Math.round(W * scale);
      page.height = Math.round(H * scale);
      const ctx = page.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, page.width, page.height);
      const draw = (from: number, height: number, at: number) =>
        ctx.drawImage(body, 0, from * scale, body.width, height * scale, 0, at * scale, body.width, height * scale);
      if (repeat) draw(headTop, headH, 0);
      draw(start, end - start, repeat);
      ctx.drawImage(band, 0, page.height - band.height);

      if (start > 0) pdf.addPage();
      pdf.addImage(page.toDataURL("image/jpeg", 0.95), "JPEG", 10, 10, 190, 277);
      start = end;
    }

    return new File([pdf.output("blob")], name, { type: "application/pdf" });
  } finally {
    frame.remove();
    fix.remove();
  }
}
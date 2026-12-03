<script lang="ts">
  // A PDF from the server (base64, like an image), drawn by pdf.js – WKWebView, WebView2 and WebKitGTK don't all show
  // PDFs in a frame. pdf.js (the legacy build: polyfilled for older WebKit) and its worker load only when a PDF opens.
  // Pages one under the other, fitted to the width; −/+ (or pinch, ⌃-scroll) zoom, the floating bar shows the page.
  import { onDestroy } from "svelte";
  import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
  import { t } from "../../i18n";
  import Icon from "../git/Icon.svelte";
  import PdfPage from "./PdfPage.svelte";

  type Pdfjs = typeof import("pdfjs-dist");
  let { data, onPages }: { data: string; onPages?: (n: number) => void } = $props();

  /** pdf.js scale 1 is 72 dpi; "100 %" is the page at CSS size (96 dpi) like in every PDF viewer */
  const CSS_UNITS = 96 / 72;
  const GAP = 14;
  const PAD = 20;
  const MIN = 0.25;
  const MAX = 5;

  let pdfjs = $state.raw<Pdfjs | null>(null);
  let doc = $state.raw<PDFDocumentProxy | null>(null);
  /** page sizes at scale 1 (PDF points) */
  let sizes = $state.raw<{ w: number; h: number }[]>([]);
  let error = $state("");
  let scroller: HTMLDivElement | undefined = $state();
  let boxWidth = $state(0);
  let fit = $state(true);
  let zoom = $state(1);
  let current = $state(1);
  let task: PDFDocumentLoadingTask | undefined;

  const widest = $derived(sizes.reduce((m, s) => Math.max(m, s.w), 0));
  const fitZoom = $derived(widest && boxWidth ? Math.max(MIN, Math.min(MAX, (boxWidth - 2 * PAD) / (widest * CSS_UNITS))) : 1);
  const shown = $derived(fit ? fitZoom : zoom);
  const scale = $derived(shown * CSS_UNITS);

  function bytesOf(b64: string): Uint8Array {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function load(b64: string) {
    try {
      const [lib, worker] = await Promise.all([
        import("pdfjs-dist/legacy/build/pdf.mjs"),
        import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
      ]);
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      task = lib.getDocument({ data: bytesOf(b64), enableXfa: false });
      const d = await task.promise;
      const all = await Promise.all(Array.from({ length: d.numPages }, (_, i) => d.getPage(i + 1)));
      sizes = all.map((p) => {
        const v = p.getViewport({ scale: 1 });
        return { w: v.width, h: v.height };
      });
      pdfjs = lib;
      doc = d;
      onPages?.(d.numPages);
    } catch (e) {
      const name = e instanceof Error ? e.name : "";
      error = name === "PasswordException" ? t("Die PDF-Datei ist passwortgeschützt.")
        : name === "InvalidPDFException" ? t("Die PDF-Datei ist beschädigt.")
        : t("Die PDF-Datei lässt sich nicht anzeigen: {e}", { e: e instanceof Error ? e.message : String(e) });
    }
  }
  // svelte-ignore state_referenced_locally
  void load(data);
  onDestroy(() => void task?.destroy());

  $effect(() => {
    if (!scroller) return;
    const box = scroller;
    const ro = new ResizeObserver(() => (boxWidth = box.clientWidth));
    ro.observe(box);
    // not passive: a pinch must not zoom the whole webview
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      box.removeEventListener("wheel", onWheel);
    };
  });

  /** the page at a third of the view's height */
  function onScroll() {
    if (!scroller) return;
    const y = scroller.scrollTop + scroller.clientHeight / 3;
    const pages = scroller.querySelectorAll<HTMLElement>(".pages > [data-page]");
    let n = 1;
    for (const p of pages) {
      if (p.offsetTop > y) break;
      n = Number(p.dataset.page);
    }
    current = n;
  }

  function goTo(n: number) {
    const p = scroller?.querySelector<HTMLElement>(`.pages > [data-page="${n}"]`);
    if (scroller && p) scroller.scrollTo({ top: p.offsetTop - PAD });
  }

  /** a new zoom, keeping the point under `at` (view coordinates; default the view's centre) where it is */
  function setZoom(z: number, at?: { x: number; y: number }) {
    const box = scroller;
    const next = Math.max(MIN, Math.min(MAX, z));
    if (!box || next === shown) return;
    const ax = at?.x ?? box.clientWidth / 2;
    const ay = at?.y ?? box.clientHeight / 2;
    const fx = (box.scrollLeft + ax) / box.scrollWidth;
    const fy = (box.scrollTop + ay) / box.scrollHeight;
    zoom = next;
    fit = false;
    requestAnimationFrame(() => {
      box.scrollLeft = fx * box.scrollWidth - ax;
      box.scrollTop = fy * box.scrollHeight - ay;
    });
  }
  const STEP = 1.25;
  const zoomIn = () => setZoom(shown * STEP);
  const zoomOut = () => setZoom(shown / STEP);
  function fitWidth() {
    const box = scroller;
    if (!box) return;
    const fy = box.scrollTop / Math.max(1, box.scrollHeight);
    fit = true;
    requestAnimationFrame(() => (box.scrollTop = fy * box.scrollHeight));
  }

  // pinch on the trackpad (and ⌃-scroll) arrives as a wheel event with ctrlKey
  function onWheel(e: WheelEvent) {
    if (!e.ctrlKey || !scroller) return;
    e.preventDefault();
    const r = scroller.getBoundingClientRect();
    setZoom(shown * Math.exp(-e.deltaY * 0.01), { x: e.clientX - r.left, y: e.clientY - r.top });
  }
</script>

<div class="pdf">
  {#if error}
    <div class="empty"><Icon name="doc" size={26} /><b>{t("Kann nicht geöffnet werden")}</b><span class="err">{error}</span></div>
  {:else}
    <div class="scroller" bind:this={scroller} onscroll={onScroll} style:--gap="{GAP}px" style:--pad="{PAD}px">
      {#if pdfjs && doc && scroller}
        <div class="pages">
          {#each sizes as s, i (i)}
            <PdfPage {pdfjs} {doc} n={i + 1} width={Math.floor(s.w * scale)} height={Math.floor(s.h * scale)} {scale} root={scroller} />
          {/each}
        </div>
      {:else}
        <div class="empty dim">{t("Lädt …")}</div>
      {/if}
    </div>
    {#if doc}
      <div class="bar" role="toolbar" aria-label={t("PDF")}>
        <button class="ib" onclick={() => goTo(current - 1)} disabled={current <= 1} title={t("Vorige Seite")} aria-label={t("Vorige Seite")}>
          <Icon name="chevron-up" size={15} /></button>
        <span class="pg" aria-live="polite">{t("Seite {n} von {count}", { n: current, count: sizes.length })}</span>
        <button class="ib" onclick={() => goTo(current + 1)} disabled={current >= sizes.length} title={t("Nächste Seite")} aria-label={t("Nächste Seite")}>
          <Icon name="chevronD" size={15} /></button>
        <span class="sep"></span>
        <button class="ib" onclick={zoomOut} disabled={shown <= MIN} title={t("Verkleinern")} aria-label={t("Verkleinern")}><Icon name="minus" size={15} /></button>
        <span class="pct">{Math.round(shown * 100)} %</span>
        <button class="ib" onclick={zoomIn} disabled={shown >= MAX} title={t("Vergrößern")} aria-label={t("Vergrößern")}><Icon name="plus" size={15} /></button>
        <button class="tb" class:on={fit} onclick={fitWidth} title={t("Auf Breite einpassen")}>{t("Einpassen")}</button>
      </div>
    {/if}
  {/if}
</div>

<style>
  .pdf { flex: 1; min-height: 0; position: relative; display: flex; flex-direction: column; }
  .scroller { position: relative; flex: 1; min-height: 0; overflow: auto; background: var(--bg); }
  .pages { display: flex; flex-direction: column; gap: var(--gap); padding: var(--pad) var(--pad) 72px; width: max-content; min-width: 100%; }
  .empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 60px 20px; color: var(--muted); text-align: center; }
  .empty b { color: var(--fg); font-size: 15px; }
  .err { color: var(--red); max-width: 520px; }
  .dim { color: var(--dim); }
  .bar { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); display: flex; align-items: center; gap: 2px; padding: 4px;
    background: var(--elevated); border: 1px solid var(--border-strong); border-radius: var(--r-lg); box-shadow: var(--shadow-float);
    font-size: 12.5px; color: var(--muted); white-space: nowrap; }
  .pg, .pct { font-variant-numeric: tabular-nums; padding: 0 6px; }
  .pct { min-width: 50px; text-align: center; }
  .sep { width: 1px; height: 18px; background: var(--border-strong); margin: 0 4px; }
  .ib { all: unset; cursor: pointer; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 9px; color: var(--muted); }
  .ib:hover:not(:disabled) { background: var(--wash); color: var(--fg); }
  .ib:disabled { opacity: 0.35; cursor: default; }
  .tb { background: none; border: 1px solid transparent; border-radius: 9px; padding: 4px 10px; margin-left: 2px; color: var(--muted); font-size: 12.5px; }
  .tb:hover { background: var(--wash); color: var(--fg); }
  .tb.on { background: var(--wash); color: var(--fg); border-color: var(--border); }
  .ib:focus-visible, .tb:focus-visible { outline: 2px solid var(--accent); }
</style>

<script lang="ts">
  // One page of a PdfView: an empty white sheet of the right size until it scrolls near the view, then a canvas (at
  // the screen's pixel density) with pdf.js' text layer on top, so text can be selected and copied. Far out of view
  // again it gives its pixels back – a 300-page PDF holds only the few canvases around the visible pages.
  import type { PDFDocumentProxy, RenderTask, TextLayer } from "pdfjs-dist";

  type Pdfjs = typeof import("pdfjs-dist");
  let { pdfjs, doc, n, width, height, scale, root }: {
    pdfjs: Pdfjs;
    doc: PDFDocumentProxy;
    /** 1-based */
    n: number;
    /** CSS px at `scale` */
    width: number;
    height: number;
    /** pdf.js viewport scale (1 = 72 dpi) */
    scale: number;
    /** the scrolling box the page lives in */
    root: HTMLElement;
  } = $props();

  let el: HTMLDivElement | undefined = $state();
  let canvasBox: HTMLDivElement | undefined = $state();
  let textBox: HTMLDivElement | undefined = $state();
  let near = $state(false);

  $effect(() => {
    if (!el) return;
    // a screen ahead and behind: pages are ready before they scroll in
    const io = new IntersectionObserver((es) => (near = es.some((e) => e.isIntersecting)), { root, rootMargin: "100% 0px" });
    io.observe(el);
    return () => io.disconnect();
  });

  $effect(() => {
    const box = canvasBox;
    const text = textBox;
    if (!box || !text) return;
    if (!near) {
      box.replaceChildren();
      text.replaceChildren();
      return;
    }
    const s = scale;
    let task: RenderTask | undefined;
    let layer: TextLayer | undefined;
    let cancelled = false;
    void (async () => {
      const page = await doc.getPage(n);
      if (cancelled) return;
      const viewport = page.getViewport({ scale: s });
      const dpr = window.devicePixelRatio || 1;
      // a new canvas replaces the old one when it's done – zooming never flashes an empty page
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      task = page.render({ canvas, viewport, transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0] });
      try {
        await task.promise;
      } catch {
        return; // cancelled by a newer scale, or the page can't be drawn: it stays a blank sheet
      }
      if (cancelled) return;
      box.replaceChildren(canvas);
      const layerBox = document.createElement("div");
      layerBox.className = "textLayer";
      layer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: layerBox, viewport });
      try {
        await layer.render();
      } catch {
        return;
      }
      if (!cancelled) text.replaceChildren(layerBox);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
      layer?.cancel();
    };
  });
</script>

<div class="page" bind:this={el} data-page={n} style:width="{width}px" style:height="{height}px"
  style:--scale-factor={scale}>
  <div class="canvas" bind:this={canvasBox}></div>
  <div class="text" bind:this={textBox}></div>
</div>

<style>
  .page { position: relative; flex: none; margin: 0 auto; background: #fff; border-radius: 3px; overflow: hidden;
    box-shadow: var(--shadow-card), 0 0 0 1px var(--border); --user-unit: 1; --total-scale-factor: calc(var(--scale-factor) * var(--user-unit));
    --scale-round-x: 1px; --scale-round-y: 1px; }
  .canvas, .text { position: absolute; inset: 0; }
  .canvas :global(canvas) { display: block; width: 100%; height: 100%; }
  /* pdf.js' text layer (web/pdf_viewer.css, the parts a plain viewer needs): transparent text over the canvas */
  .text :global(.textLayer) { position: absolute; inset: 0; overflow: clip; line-height: 1; text-align: initial; opacity: 1;
    letter-spacing: normal; word-spacing: normal; -webkit-text-size-adjust: none; text-size-adjust: none; forced-color-adjust: none;
    transform-origin: 0 0; caret-color: CanvasText; color-scheme: only light;
    --min-font-size: 1; --text-scale-factor: calc(var(--total-scale-factor) * var(--min-font-size)); --min-font-size-inv: calc(1 / var(--min-font-size)); }
  .text :global(.textLayer :is(span, br)) { color: transparent; position: absolute; white-space: pre; cursor: text; transform-origin: 0% 0%;
    -webkit-user-select: text; user-select: text; }
  .text :global(.textLayer > :not(.markedContent)), .text :global(.textLayer .markedContent span:not(.markedContent)) {
    z-index: 1; --font-height: 0; font-size: calc(var(--text-scale-factor) * var(--font-height));
    --scale-x: 1; --rotate: 0deg; transform: rotate(var(--rotate)) scaleX(var(--scale-x)) scale(var(--min-font-size-inv)); }
  .text :global(.textLayer .markedContent) { display: contents; }
  .text :global(.textLayer span[role="img"]) { user-select: none; cursor: default; }
  .text :global(.textLayer ::selection) { background: color-mix(in srgb, var(--accent) 35%, transparent); color: transparent; }
  .text :global(.textLayer br::selection) { background: transparent; }
  .text :global(.textLayer .endOfContent) { display: block; position: absolute; inset: 100% 0 0; z-index: 0; cursor: default; user-select: none; }
  .text :global(.textLayer.selecting .endOfContent) { top: 0; }
</style>

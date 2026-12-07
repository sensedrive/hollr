<script lang="ts">
  // The preview for a path the agent mentioned (⌘-click in the terminal, click in the chat): the server resolves it
  // (`hollr gate file`, relative paths from the pane's folder) and this shows images (fit or 100 %, drag to pan),
  // text and code with the `:line` in view (FileViewer), HTML rendered without scripts (or as source), PDFs page by
  // page, folders as a list to walk, refusals in words. Video and audio play once fetched to this computer; every
  // other file goes to the system's default app the same way (fileOpen.ts). Esc closes.
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { onMount } from "svelte";
  import * as api from "../api";
  import * as git from "../git";
  import { handling, percent } from "../fileOpen";
  import { htmlMode, isHtml, setHtmlMode, type HtmlMode } from "../htmlPreview";
  import { t } from "../i18n";
  import { copy } from "../serverapi";
  import FileGlyph from "./git/FileGlyph.svelte";
  import FileViewer from "./git/FileViewer.svelte";
  import Icon from "./git/Icon.svelte";
  import HtmlView from "./preview/HtmlView.svelte";
  import PdfView from "./preview/PdfView.svelte";

  let { server, pane, path, line, onClose, onGit }: {
    server: string;
    /** relative paths resolve from this pane's folder */
    pane: string;
    path: string;
    line?: number;
    onClose: () => void;
    /** "Im Git-Panel öffnen": the path relative to the space root, and whether it is a folder */
    onGit?: (rel: string, dir: boolean) => void;
  } = $props();

  // folders opened from here stack up; ← goes back
  // svelte-ignore state_referenced_locally
  let stack = $state<{ path: string; line?: number }[]>([{ path, line }]);
  const cur = $derived(stack[stack.length - 1] ?? { path });
  let info = $state<api.FileInfo | null>(null);
  let error = $state("");
  let zoom = $state<"fit" | "full">("fit");
  let natural = $state<{ w: number; h: number } | null>(null);
  let copied = $state<"" | "path" | "content">("");
  let copyError = $state("");
  let dialog: HTMLDivElement | undefined = $state();
  let img: HTMLImageElement | undefined = $state();
  let imgBox: HTMLDivElement | undefined = $state();
  let htmlAs = $state<HtmlMode>(htmlMode());
  let pdfPages = $state(0);

  function errorText(e: unknown): string {
    const code = e instanceof Error ? e.message : String(e);
    const known: Record<string, string> = {
      not_found: t("Nicht gefunden – weder im Ordner der Session noch im Space."),
      outside: t("Nicht erlaubt: Hollr zeigt nur Dateien in deinem Home-Ordner und in /tmp."),
      secret: t("Nicht erlaubt: Schlüssel, Zugangsdaten und .env-Dateien zeigt Hollr nicht an."),
      unreadable: t("Die Datei lässt sich nicht lesen (keine Berechtigung?)."),
      not_allowed: t("Hollr auf dem Server ist zu alt – unter Server › Werkzeuge aktualisieren."),
      changed: t("Die Datei hat sich auf dem Server geändert – erneut versuchen."),
    };
    return known[code] ?? code;
  }

  let seq = 0;
  $effect(() => {
    const p = cur.path;
    const n = ++seq;
    info = null;
    error = "";
    natural = null;
    pdfPages = 0;
    zoom = "fit";
    cancelFetch();
    local = "";
    fetchError = "";
    sys = "";
    mediaError = false;
    api.file(server, pane, p).then(
      (r) => {
        if (n !== seq) return;
        info = r;
        // what the preview can't draw comes to this computer right away: to play, or for the system's app
        const how = handling(r, canPlay);
        if (how === "video" || how === "audio") fetchLocal().catch(() => {});
        else if (how === "system") void openWithSystem();
      },
      (e) => { if (n === seq) error = errorText(e); },
    );
  });

  onMount(() => {
    dialog?.focus();
    const unlisten = api.onFileFetch((p) => { if (p.id === job?.id) progress = { done: p.done, size: p.size }; });
    // closing stops a running download
    return () => {
      void unlisten.then((f) => f());
      cancelFetch();
    };
  });

  // ---- the file on this computer (api.fileFetch, piece by piece into the app's cache): players stream it from
  // there (asset protocol), the system's default app opens it
  let local = $state("");
  let progress = $state<{ done: number; size: number } | null>(null);
  let fetchError = $state("");
  /** handing the file to the system's app: "" not yet, "opening" (fetching first), "opened" */
  let sys = $state<"" | "opening" | "opened">("");
  /** the player gave up on the file (codec, broken file) */
  let mediaError = $state(false);
  let job: { id: string; promise: Promise<string> } | null = null;
  let jobs = 0;

  const canPlay = (mime: string) => document.createElement(mime.startsWith("audio/") ? "audio" : "video").canPlayType(mime) !== "";
  const how = $derived(info ? handling(info, canPlay) : "show");

  /** the running download is shared: the player and the header's "open with the system" wait for the same one */
  function fetchLocal(): Promise<string> {
    if (local) return Promise.resolve(local);
    if (job) return job.promise;
    if (!info) return Promise.reject(new Error("no file"));
    const id = `f${Date.now().toString(36)}-${++jobs}`;
    progress = { done: 0, size: info.size };
    fetchError = "";
    const promise = api.fileFetch(id, server, pane, info).then(
      (p) => {
        if (job?.id === id) {
          job = null;
          progress = null;
          local = p;
        }
        return p;
      },
      (e) => {
        if (job?.id === id) {
          job = null;
          progress = null;
          fetchError = errorText(e);
        }
        throw e;
      },
    );
    job = { id, promise };
    return promise;
  }
  function cancelFetch() {
    if (job) void api.fileFetchCancel(job.id);
    job = null;
    progress = null;
  }
  async function openWithSystem() {
    const n = seq;
    sys = "opening";
    fetchError = "";
    try {
      const p = await fetchLocal();
      if (n !== seq) return;
      await api.openLocal(p);
      if (n === seq) sys = "opened";
    } catch (e) {
      if (n !== seq) return;
      sys = "";
      fetchError ||= errorText(e);
    }
  }
  function retry() {
    fetchError = "";
    if (how === "video" || how === "audio") fetchLocal().catch(() => {});
    else void openWithSystem();
  }

  /** macOS: the traffic lights sit in the window's top-left corner (overlay title bar, tauri.conf.json) */
  const mac = navigator.platform.toLowerCase().includes("mac");

  const open = (p: string) => (stack = [...stack, { path: p }]);
  const back = () => (stack = stack.slice(0, -1));
  const join = (dir: string, name: string) => (dir.endsWith("/") ? dir + name : `${dir}/${name}`);
  const parent = $derived(info?.kind === "dir" && info.path !== "/" ? info.path.split("/").slice(0, -1).join("/") || "/" : "");
  const src = $derived(info?.kind === "image" && info.data ? `data:${info.mime};base64,${info.data}` : "");
  const html = $derived(info?.kind === "text" && isHtml(info.mime, info.name));
  const pdf = $derived(info?.kind === "binary" && info.mime === "application/pdf");
  const showHtml = (mode: HtmlMode) => setHtmlMode((htmlAs = mode));
  const shownPath = $derived(info?.path ?? cur.path);
  const nameOf = (p: string) => p.replace(/\/+$/, "").split("/").pop() || p;
  const dirOf = (p: string) => p.slice(0, p.replace(/\/+$/, "").length - nameOf(p).length);

  function flash(what: "path" | "content") {
    copied = what;
    copyError = "";
    setTimeout(() => { if (copied === what) copied = ""; }, 1400);
  }
  async function copyPath() {
    if (await copy(shownPath)) flash("path");
  }
  /** the image as PNG – the one image type every clipboard takes */
  async function pngBlob(): Promise<Blob> {
    if (info?.mime === "image/png") return (await fetch(src)).blob();
    const el = img;
    if (!el) throw new Error("no image");
    const canvas = document.createElement("canvas");
    canvas.width = el.naturalWidth;
    canvas.height = el.naturalHeight;
    canvas.getContext("2d")?.drawImage(el, 0, 0);
    return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("no png"))), "image/png"));
  }
  async function copyContent() {
    if (!info) return;
    try {
      if (info.kind === "image") {
        // the item takes a promise: WebKit wants clipboard.write called right in the click
        await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob() })]);
      } else if (!(await copy(info.text ?? ""))) throw new Error("copy");
      flash("content");
    } catch (e) {
      copyError = t("Kopieren ging nicht: {e}", { e: e instanceof Error ? e.message : String(e) });
    }
  }

  // 100 %: drag to pan (a click without moving switches back to fit)
  function pointerDown(e: PointerEvent) {
    if (e.button !== 0 || !imgBox) return;
    const box = imgBox;
    const start = { x: e.clientX, y: e.clientY, left: box.scrollLeft, top: box.scrollTop };
    let moved = false;
    const move = (m: PointerEvent) => {
      const dx = m.clientX - start.x;
      const dy = m.clientY - start.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      if (zoom === "full") {
        box.scrollLeft = start.left - dx;
        box.scrollTop = start.top - dy;
      }
    };
    const up = (u: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!moved) toggleZoom(u);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    e.preventDefault();
  }
  /** to 100 % around the clicked point, or back to fit */
  function toggleZoom(e?: { clientX: number; clientY: number }) {
    if (!imgBox || !img) return;
    if (zoom === "full") { zoom = "fit"; return; }
    const r = img.getBoundingClientRect();
    const fx = e && r.width ? (e.clientX - r.left) / r.width : 0.5;
    const fy = e && r.height ? (e.clientY - r.top) / r.height : 0.5;
    zoom = "full";
    const box = imgBox;
    requestAnimationFrame(() => {
      box.scrollLeft = fx * box.scrollWidth - box.clientWidth / 2;
      box.scrollTop = fy * box.scrollHeight - box.clientHeight / 2;
    });
  }

  // on the window: a clicked folder row re-renders away and takes the focus with it
  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "Backspace" && stack.length > 1 && (e.target as HTMLElement).tagName !== "INPUT") {
      e.preventDefault();
      back();
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={(e) => e.target === e.currentTarget && onClose()}>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="preview" role="dialog" aria-label={info?.name ?? cur.path} tabindex="-1" bind:this={dialog}>
    <!-- macOS: the traffic lights sit over its left end (overlay title bar); its empty parts move the window -->
    <header class:inset={mac} data-tauri-drag-region>
      <button class="tb back" onclick={() => (stack.length > 1 ? back() : onClose())} title={stack.length > 1 ? t("Zurück") : `${t("Schließen")} (Esc)`}>
        <Icon name="back" size={14} /><span>{t("Zurück")}</span></button>
      <div class="path mono" title={shownPath}><bdi>{dirOf(shownPath)}<b>{nameOf(shownPath)}</b>{cur.line ? `:${cur.line}` : ""}</bdi></div>
      {#if info}
        <span class="meta">{[
          info.kind === "dir" ? "" : git.bytes(info.size),
          natural ? `${natural.w} × ${natural.h}` : "",
          pdfPages ? t(pdfPages === 1 ? "1 Seite" : "{n} Seiten", { n: pdfPages }) : "",
          info.mtime ? git.relative(info.mtime) : "",
        ].filter(Boolean).join(" · ")}</span>
      {/if}
      <span class="tools">
        {#if html}
          <span class="seg" role="radiogroup" aria-label={t("Vorschau oder Quelltext")}>
            <button role="radio" aria-checked={htmlAs === "render"} class:on={htmlAs === "render"} onclick={() => showHtml("render")}>
              <Icon name="eye" size={14} /><span>{t("Vorschau")}</span></button>
            <button role="radio" aria-checked={htmlAs === "source"} class:on={htmlAs === "source"} onclick={() => showHtml("source")}>
              <Icon name="code" size={14} /><span>{t("Quelltext")}</span></button>
          </span>
        {/if}
        {#if info?.kind === "image" && src}
          <button class="tb bordered" class:on={zoom === "full"} onclick={() => toggleZoom()} title={t("Einpassen / 100 %")}>
            {zoom === "fit" ? t("Einpassen") : "100 %"}</button>
        {/if}
        <button class="ib" onclick={copyPath} title={t("Pfad kopieren")} aria-label={t("Pfad kopieren")}>
          <Icon name={copied === "path" ? "check" : "copy"} size={15} /></button>
        {#if (info?.kind === "image" && src) || info?.kind === "text"}
          {@const label = info.kind === "image" ? t("Bild kopieren") : t("Text kopieren")}
          <button class="ib" onclick={copyContent} title={label} aria-label={label}>
            <Icon name={copied === "content" ? "check" : info.kind === "image" ? "image" : "doc"} size={15} /></button>
        {/if}
        {#if info && info.inSpace !== undefined && onGit}
          {@const rel = info.inSpace}
          {@const dir = info.kind === "dir"}
          <button class="ib" onclick={() => onGit(rel, dir)} title={t("Im Git-Panel öffnen")} aria-label={t("Im Git-Panel öffnen")}>
            <Icon name="branch" size={15} /></button>
        {/if}
        {#if info && info.kind !== "dir"}
          <button class="ib" onclick={openWithSystem} disabled={sys === "opening"} title={t("Mit dem System öffnen")} aria-label={t("Mit dem System öffnen")}>
            <Icon name={sys === "opening" ? "loader" : "external"} spin={sys === "opening"} size={15} /></button>
        {/if}
        <button class="ib" onclick={onClose} title={`${t("Schließen")} (Esc)`} aria-label={t("Schließen")}><Icon name="x" size={15} /></button>
      </span>
    </header>
    {#if copyError}<div class="copyerr">{copyError}</div>{/if}
    <!-- the header's "open with the system" on a file the preview shows: its download and errors here -->
    {#if how === "show" && fetchError}
      <div class="copyerr row"><span>{fetchError}</span>
        <button class="btn secondary small" onclick={retry}><Icon name="reload" size={13} />{t("Erneut versuchen")}</button></div>
    {:else if how === "show" && sys === "opening" && progress}
      <div class="note row"><span>{t("Wird mit dem System geöffnet …")}</span>
        <span class="bar"><i style:width="{percent(progress.done, progress.size)}%"></i></span>
        <span class="dim">{percent(progress.done, progress.size)} %</span></div>
    {/if}

    <div class="body">
      {#if error}
        <div class="empty"><Icon name="x" size={22} /><b>{t("Kann nicht geöffnet werden")}</b><span class="err">{error}</span></div>
      {:else if !info}
        <div class="empty dim">{t("Lädt …")}</div>
      {:else if info.kind === "image" && src}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="imgbox" class:full={zoom === "full"} bind:this={imgBox} onpointerdown={pointerDown}>
          <img bind:this={img} {src} alt={info.name} draggable="false"
            onload={() => img && (natural = { w: img.naturalWidth, h: img.naturalHeight })} />
        </div>
      {:else if info.kind === "text" && html && htmlAs === "render"}
        <HtmlView html={info.text ?? ""} name={info.name} truncated={info.truncated} />
      {:else if info.kind === "text"}
        <FileViewer {server} ws="" path={info.path} line={cur.line}
          loaded={{ path: info.path, size: info.size, binary: false, truncated: info.truncated, text: info.text ?? "" }} />
      {:else if info.kind === "dir"}
        {@const dir = info.path}
        <div class="list">
          {#if parent}
            <button class="item" onclick={() => open(parent)}><Icon name="up" size={15} /><span class="nm dim">..</span></button>
          {/if}
          {#each info.entries ?? [] as e (e.name)}
            <button class="item" onclick={() => open(join(dir, e.name))} title={join(dir, e.name)}>
              <FileGlyph name={e.name} dir={e.dir} /><span class="nm">{e.name}</span>
              {#if !e.dir}<span class="sz dim">{git.bytes(e.size)}</span>{/if}
            </button>
          {:else}
            <div class="empty dim">{t("Leerer Ordner")}</div>
          {/each}
          {#if info.truncated}<div class="more dim">{t("… weitere Einträge nicht gezeigt")}</div>{/if}
        </div>
      {:else if pdf && info.data}
        {#key info.path}
          <PdfView data={info.data} onPages={(n) => (pdfPages = n)} />
        {/key}
      {:else if (how === "video" || how === "audio") && local && !mediaError}
        <!-- streamed from the cache through the asset protocol (range requests), never as one big blob -->
        {#key local}
          <div class="player" class:audio={how === "audio"}>
            {#if how === "video"}
              <!-- svelte-ignore a11y_media_has_caption -->
              <video src={convertFileSrc(local)} controls autoplay onerror={() => (mediaError = true)}></video>
            {:else}
              <span class="glyph"><Icon name="volume" size={30} /></span>
              <b class="cname">{info.name}</b>
              <audio src={convertFileSrc(local)} controls autoplay onerror={() => (mediaError = true)}></audio>
            {/if}
          </div>
        {/key}
      {:else}
        {@const media = how === "video" || how === "audio"}
        {@const reason = how !== "system" ? ""
          : info.kind === "image" ? t("Zu groß für die Vorschau")
          : pdf ? (info.truncated || info.size > 15 * 1024 * 1024 ? t("PDF ist zu groß für die Vorschau") : t("Keine PDF-Vorschau"))
          : ""}
        <div class="card">
          <span class="glyph"><Icon name={how === "video" ? "play" : how === "audio" ? "volume" : info.kind === "image" ? "image" : "doc"} size={30} /></span>
          <b class="cname">{info.name}</b>
          <span class="dim">{[reason, info.mime, git.bytes(info.size)].filter(Boolean).join(" · ")}</span>
          {#if fetchError}
            <span class="err">{fetchError}</span>
            <button class="btn primary" onclick={retry}><Icon name="reload" size={14} />{t("Erneut versuchen")}</button>
          {:else if progress}
            {@const p = percent(progress.done, progress.size)}
            <span class="bar wide" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p}><i style:width="{p}%"></i></span>
            <span class="dim">{sys === "opening" || !media ? t("Wird mit dem System geöffnet …") : t("Wird geladen …")}
              {t("{done} von {size}", { done: git.bytes(progress.done), size: git.bytes(progress.size) })}</span>
          {:else if sys === "opening"}
            <span class="dim"><Icon name="loader" spin size={13} /> {t("Wird mit dem System geöffnet …")}</span>
          {:else if sys === "opened"}
            <span class="ok"><Icon name="check" size={14} /> {t("Geöffnet mit dem System")}</span>
            <button class="btn secondary" onclick={openWithSystem}><Icon name="external" size={14} />{t("Erneut öffnen")}</button>
          {:else}
            {#if mediaError}<span class="err">{t("Hollr kann diese Datei nicht abspielen.")}</span>{/if}
            <button class="btn primary" onclick={openWithSystem}><Icon name="external" size={14} />{t("Mit dem System öffnen")}</button>
          {/if}
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  /* the whole window, like a page of its own (design: Magic Fink "FilePreview") */
  .backdrop { position: fixed; inset: 0; z-index: 50; display: flex; background: var(--bg); animation: fade 0.12s ease-out; }
  .preview { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden; outline: none; background: var(--bg); }
  header { display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 10px; border-bottom: 1px solid var(--border); min-width: 0; flex: none; }
  /* clear of the traffic lights (same room the top bar leaves them) */
  header.inset { padding-left: 84px; }
  .path { flex: 1; min-width: 0; font-size: 12.5px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; direction: rtl; text-align: left; }
  .path b { color: var(--fg); font-weight: 600; }
  .meta { font-size: 11.5px; color: var(--dim); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .tools { display: flex; gap: 2px; align-items: center; flex: none; }
  .tb { display: inline-flex; align-items: center; gap: 6px; background: none; border: 1px solid transparent; border-radius: 7px; padding: 4px 8px;
    color: var(--muted); font-size: 12.5px; white-space: nowrap; flex: none; }
  .tb:hover { background: var(--card); color: var(--fg); }
  .tb.bordered { border-color: var(--border); margin-right: 4px; }
  .tb.on { background: var(--card); color: var(--fg); }
  .seg { display: inline-flex; gap: 2px; padding: 2px; margin-right: 6px; border-radius: 9px; background: var(--raised); border: 1px solid var(--border); }
  .seg button { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 7px;
    color: var(--muted); font-size: 12.5px; }
  .seg button:hover { color: var(--fg); }
  .seg button.on { background: var(--elevated); color: var(--fg); box-shadow: var(--shadow-card); }
  .seg button:focus-visible { outline: 2px solid var(--accent); }
  .tb:focus-visible, .ib:focus-visible { outline: 2px solid var(--accent); }
  .ib { all: unset; cursor: pointer; width: 28px; height: 28px; display: grid; place-items: center; border-radius: 7px; color: var(--muted); }
  .ib:hover { background: var(--card); color: var(--fg); }
  .ib:disabled { cursor: default; opacity: 0.6; }
  @keyframes fade { from { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .backdrop { animation: none; } }
  .copyerr { padding: 6px 16px; font-size: 12px; color: var(--red); border-bottom: 1px solid var(--border); }
  .body { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
  .empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 60px 20px; color: var(--muted); text-align: center; }
  .empty b { color: var(--fg); font-size: 15px; }
  .err { color: var(--red); max-width: 520px; }
  .row { display: flex; align-items: center; gap: 10px; }
  .note { padding: 6px 16px; font-size: 12px; color: var(--muted); border-bottom: 1px solid var(--border); font-variant-numeric: tabular-nums; }
  .bar { flex: none; width: 160px; height: 4px; border-radius: 2px; overflow: hidden; background: var(--wash); }
  .bar i { display: block; height: 100%; background: var(--accent); transition: width 0.2s ease-out; }
  .bar.wide { width: min(320px, 80%); margin-top: 6px; }
  /* a file the preview hands on or plays: what it is and the one thing to do with it */
  .card { margin: auto; display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 32px 40px; max-width: 520px;
    color: var(--muted); text-align: center; font-size: 12.5px; font-variant-numeric: tabular-nums; }
  .card .btn { margin-top: 8px; }
  .glyph { width: 64px; height: 64px; display: grid; place-items: center; margin-bottom: 4px; border-radius: 16px; color: var(--fg);
    background: var(--card); border: 1px solid var(--border); }
  .cname { color: var(--fg); font-size: 15px; max-width: 100%; overflow-wrap: anywhere; }
  .ok { display: inline-flex; align-items: center; gap: 6px; color: var(--green); }
  .player { flex: 1; min-height: 0; display: flex; background: #000; }
  /* the element fills the body, the picture letterboxes inside it */
  .player video { flex: 1; min-width: 0; min-height: 0; width: 100%; height: 100%; object-fit: contain; outline: none; }
  .player.audio { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: none; }
  .player audio { width: min(480px, 90%); margin-top: 8px; }
  @media (prefers-reduced-motion: reduce) { .bar i { transition: none; } }
  .imgbox { flex: 1; min-height: 0; display: grid; place-items: center; overflow: hidden; padding: 24px; cursor: zoom-in;
    background: repeating-conic-gradient(color-mix(in srgb, var(--fg) 4%, transparent) 0 25%, transparent 0 50%) 0 0 / 20px 20px; }
  .imgbox img { max-width: 100%; max-height: 100%; object-fit: contain; user-select: none; border-radius: var(--r-md); border: 1px solid var(--border);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25); }
  .imgbox.full { display: block; overflow: auto; cursor: grab; padding: 0; }
  .imgbox.full:active { cursor: grabbing; }
  .imgbox.full img { max-width: none; max-height: none; display: block; margin: auto; border: 0; border-radius: 0; box-shadow: none; }
  .list { overflow: auto; padding: 6px 0; }
  .item { all: unset; box-sizing: border-box; cursor: pointer; display: flex; align-items: center; gap: 10px; width: 100%; padding: 5px 16px; font-size: 13px; }
  .item:hover, .item:focus-visible { background: color-mix(in srgb, var(--fg) 6%, transparent); }
  .nm { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sz { font-size: 11.5px; }
  .more { padding: 8px 16px; font-size: 12px; }
  .dim { color: var(--dim); }
  .mono { font-family: var(--mono); }
</style>

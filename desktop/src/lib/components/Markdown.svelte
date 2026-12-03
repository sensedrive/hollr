<script module lang="ts">
  import { Marked, Renderer, type Tokens } from "marked";
  import { t } from "../i18n";
  import { highlight, langOf } from "../highlight.svelte";
  import { findPaths, looksLikePath, pathHref, splitLine } from "../paths";
  import { findIssues, type LinkInfo } from "../issueLinks";

  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const plainRenderer = new Renderer();

  // One parser for every answer: code blocks get a language label, a copy button (handled in `click`) and
  // highlighting once their language has loaded; tables scroll inside their own box with a sticky header.
  const md = new Marked({
    gfm: true,
    renderer: {
      code({ text, lang }: Tokens.Code) {
        const name = langOf(lang);
        const body = (name && highlight(text, name)) || esc(text);
        const label = lang?.trim().split(/\s+/)[0] ?? "";
        return `<div class="codeblock"><div class="codebar">${label ? `<span class="codelang">${esc(label)}</span>` : ""}`
          + `<button type="button" class="codecopy" title="${esc(t("Code kopieren"))}" aria-label="${esc(t("Code kopieren"))}"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 5.5h7v7.5h-7zM3.5 10.5V3h7"/></svg></button></div>`
          + `<pre><code class="hljs${name ? ` language-${name}` : ""}">${body}</code></pre></div>\n`;
      },
      table(token: Tokens.Table) {
        return `<div class="tablewrap">${plainRenderer.table.call(this, token)}</div>\n`;
      },
      listitem(item: Tokens.ListItem) {
        const html = plainRenderer.listitem.call(this, item);
        return item.task ? html.replace(/^<li>/, '<li class="task">') : html;
      },
    },
  });

  /** File paths and ticket/issue references (when the pane's project is known) in text and inline code become
   *  clickable spans – not inside code blocks or links. */
  function linkText(html: string, issues: LinkInfo | undefined): string {
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement?.closest("pre, a") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    for (const node of nodes) {
      const text = node.data;
      const found = [
        ...findPaths(text).map((p) => ({ start: p.start, end: p.end, path: p })),
        ...(issues ? findIssues(text, issues) : []).map((f) => ({ start: f.start, end: f.end, issue: f.url })),
      ].sort((a, b) => a.start - b.start);
      if (!found.length) continue;
      const frag = document.createDocumentFragment();
      let at = 0;
      for (const f of found) {
        if (f.start < at) continue; // overlaps the one before
        frag.append(text.slice(at, f.start));
        const span = document.createElement("span");
        if ("path" in f) {
          span.className = "fpath";
          span.dataset.path = f.path.path;
          if (f.path.line) span.dataset.line = String(f.path.line);
        } else {
          span.className = "issue";
          span.dataset.href = f.issue;
          span.title = t("Im Board zeigen");
        }
        span.textContent = text.slice(f.start, f.end);
        frag.append(span);
        at = f.end;
      }
      frag.append(text.slice(at));
      node.replaceWith(frag);
    }
    return tpl.innerHTML;
  }
</script>

<script lang="ts">
  const COPY_SVG = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 5.5h7v7.5h-7zM3.5 10.5V3h7"/></svg>';
  const CHECK_SVG = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>';
  // Agent answer as GitHub-flavoured Markdown (AgentMarkdown.swift). Long answers start folded unless `plain`
  // (omp transcript style). Link clicks go to `onLink` (the session view asks: Hollr browser or system browser);
  // with `onLink`, file paths in the text are clickable too and go there as path links (the file preview).
  import DOMPurify from "dompurify";
  import { highlighter } from "../highlight.svelte";
  import { copy } from "../serverapi";
  import MsgActions from "./MsgActions.svelte";
  import { issueLinksContext } from "../paneLinks";

  let { text, plain = false, dimmed = false, onLink }: {
    text: string; plain?: boolean; dimmed?: boolean; onLink?: (url: string) => void;
  } = $props();

  const COLLAPSE_AT = 900;
  let expanded = $state(false);
  /** the session's ticket links (AgentView); none elsewhere */
  const issueLinks = issueLinksContext();

  /** First paragraphs up to the limit, never cutting inside a code block or table. */
  function preview(s: string): string {
    const out: string[] = [];
    let count = 0;
    let fence = false;
    for (const line of s.split("\n")) {
      if (line.trim().startsWith("```")) fence = !fence;
      out.push(line);
      count += line.length + 1;
      if (count > COLLAPSE_AT && !fence && !line.trim().startsWith("|")) break;
    }
    if (fence) out.push("```");
    return `${out.join("\n")}\n\n…`;
  }

  const long = $derived(!plain && text.length > COLLAPSE_AT);
  const html = $derived.by(() => {
    // a language that finished loading renders its blocks again, now highlighted
    void highlighter.version;
    const clean = DOMPurify.sanitize(md.parse(long && !expanded ? preview(text) : text, { async: false }) as string, {
      // omp's "local://…" artifacts stay links (the preview opens them); DOMPurify's default list drops them
      ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel|local|file):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
    });
    return onLink ? linkText(clean, issueLinks?.()) : clean;
  });

  async function click(e: MouseEvent) {
    const el = e.target as HTMLElement | null;
    const button = el?.closest<HTMLButtonElement>("button.codecopy");
    if (button) {
      const code = button.closest(".codeblock")?.querySelector("code")?.textContent ?? "";
      if (await copy(code)) {
        button.innerHTML = CHECK_SVG;
        button.classList.add("done");
        setTimeout(() => {
          button.innerHTML = COPY_SVG;
          button.classList.remove("done");
        }, 1200);
      }
      return;
    }
    const issue = el?.closest<HTMLElement>(".issue");
    if (issue?.dataset.href) {
      if (window.getSelection()?.toString()) return;
      onLink?.(issue.dataset.href);
      return;
    }
    const path = el?.closest<HTMLElement>(".fpath");
    if (path?.dataset.path) {
      // selecting a path to copy it is not a click on it
      if (window.getSelection()?.toString()) return;
      onLink?.(pathHref(path.dataset.path, Number(path.dataset.line) || undefined));
      return;
    }
    const a = el?.closest("a");
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute("href");
    if (!href || href.startsWith("#")) return;
    // [shot](test-results/a.png): a relative link to a file the agent made, not a page
    let plainHref = href;
    try { plainHref = decodeURI(href); } catch {}
    const file = /^[a-z][a-z0-9+.-]*:/i.test(href) ? undefined : splitLine(plainHref);
    if (file && looksLikePath(file.path)) onLink?.(pathHref(file.path, file.line));
    else onLink?.(a.href || href);
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="md" class:card={!plain} class:dimmed onclick={click}>
  {@html html}
  {#if long}
    <button class="more" onclick={() => (expanded = !expanded)}>{expanded ? t("Weniger anzeigen") : t("Ganze Antwort anzeigen")}</button>
  {/if}
  <MsgActions {text} />
</div>

<style>
  .md { position: relative; user-select: text; overflow-wrap: anywhere; line-height: 1.55; padding: 0 4px; }
  .md.card { background: var(--card); border-radius: 16px; padding: 10px 14px; }
  .md.dimmed { opacity: 0.75; }
  .md > :global(:first-child) { margin-top: 0; }
  .md :global(p) { margin: 0 0 10px; }
  .md :global(:is(.fpath, .issue)) { cursor: pointer; }
  .md :global(.issue) { color: var(--accent); }
  .md :global(:is(.fpath, .issue):hover) { text-decoration: underline; text-underline-offset: 2px; color: var(--accent); }
  .md :global(:is(p, ul, ol, pre, blockquote, .codeblock, .tablewrap):last-child) { margin-bottom: 0; }
  .md :global(h1), .md :global(h2), .md :global(h3), .md :global(h4), .md :global(h5), .md :global(h6) { line-height: 1.3; font-weight: 650; }
  .md :global(h1) { font-size: 1.3em; margin: 18px 0 8px; }
  .md :global(h2) { font-size: 1.15em; margin: 16px 0 6px; padding-bottom: 3px; border-bottom: 1px solid color-mix(in srgb, var(--fg) 10%, transparent); }
  .md :global(h3) { font-size: 1.05em; margin: 14px 0 4px; }
  .md :global(h4), .md :global(h5), .md :global(h6) { font-size: 1em; margin: 12px 0 4px; color: color-mix(in srgb, var(--fg) 85%, transparent); }
  .md :global(ul), .md :global(ol) { margin: 0 0 10px; padding-left: 22px; }
  .md :global(li + li) { margin-top: 0.2em; }
  .md :global(li > ul), .md :global(li > ol) { margin: 0.2em 0 0; }
  .md :global(li::marker) { color: var(--muted); }
  /* task list: the checkbox takes the bullet's place */
  .md :global(li.task) { list-style: none; margin-left: -20px; }
  .md :global(li.task input) { appearance: none; -webkit-appearance: none; position: relative; width: 13px; height: 13px; margin: 0 7px 0 0;
    vertical-align: -2px; padding: 0; border: 1.5px solid var(--muted); border-radius: 4px; pointer-events: none; box-sizing: border-box; }
  .md :global(li.task input:checked) { background: var(--green); border-color: var(--green); }
  .md :global(li.task input:checked)::after { content: ""; position: absolute; left: 3px; top: 0; width: 3px; height: 7px;
    border: solid var(--bg); border-width: 0 2px 2px 0; transform: rotate(45deg); }
  .md :global(li.task:has(input:checked)) { color: var(--muted); }
  .md :global(a) { color: var(--accent); text-decoration: none; cursor: pointer; }
  .md :global(a:hover) { text-decoration: underline; }
  /* colours like omp's terminal: bold in magenta, inline code green, table heads yellow, headings magenta */
  .md :global(strong) { font-weight: 650; color: var(--purple); }
  .md :global(em) { color: color-mix(in srgb, var(--fg) 70%, var(--purple)); }
  .md :global(:is(h1, h2, h3, h4)) { color: var(--purple); }
  .md :global(code) { font-family: var(--mono); font-size: 0.86em; }
  .md :global(:not(pre) > code) { color: var(--green); background: color-mix(in srgb, var(--fg) 9%, transparent); padding: 1px 5px; border-radius: 5px;
    border: 1px solid color-mix(in srgb, var(--fg) 6%, transparent); overflow-wrap: anywhere; }
  /* a file name or identifier in a table cell stays whole – the table scrolls instead */
  .md :global(td code) { overflow-wrap: normal; white-space: nowrap; }
  .md :global(blockquote) { margin: 0 0 10px; padding: 4px 12px; border-left: 3px solid color-mix(in srgb, var(--accent) 55%, transparent);
    background: color-mix(in srgb, var(--fg) 4%, transparent); border-radius: 0 8px 8px 0; color: color-mix(in srgb, var(--fg) 78%, transparent); }
  .md :global(blockquote p:last-child) { margin-bottom: 0; }
  .md :global(hr) { border: 0; border-top: 1px solid var(--border); margin: 14px 0; }
  .md :global(img) { max-width: 100%; }

  /* code blocks: label + copy button in the corner, highlighted with omp-like colours */
  .md :global(.codeblock) { position: relative; margin: 0 0 10px; border-radius: var(--r-md); background: color-mix(in srgb, var(--fg) 6%, transparent);
    border: 1px solid color-mix(in srgb, var(--fg) 7%, transparent); }
  .md :global(.codebar) { position: absolute; top: 4px; right: 6px; display: flex; align-items: center; gap: 6px; z-index: 1; }
  .md :global(.codelang) { font-family: var(--mono); font-size: 10.5px; color: var(--dim); user-select: none; }
  .md :global(.codecopy) { all: unset; cursor: pointer; width: 24px; height: 22px; display: grid; place-items: center; border-radius: 6px;
    font-size: 12px; color: var(--muted); opacity: 0; background: color-mix(in srgb, var(--bg) 70%, transparent); }
  .md :global(.codeblock:hover .codecopy), .md :global(.codecopy:focus-visible), .md :global(.codecopy.done) { opacity: 1; }
  .md :global(.codecopy:hover) { color: var(--fg); background: color-mix(in srgb, var(--fg) 12%, transparent); }
  .md :global(.codecopy.done) { color: var(--green); }
  .md :global(pre) { margin: 0; padding: 10px 12px; overflow-x: auto; line-height: 1.45; }
  .md :global(pre code) { font-size: 0.82em; white-space: pre; overflow-wrap: normal; }
  .md :global(.hljs-keyword), .md :global(.hljs-selector-tag), .md :global(.hljs-built_in), .md :global(.hljs-meta .hljs-keyword) { color: var(--purple); }
  .md :global(.hljs-string), .md :global(.hljs-regexp), .md :global(.hljs-addition), .md :global(.hljs-attr .hljs-string) { color: var(--green); }
  .md :global(.hljs-number), .md :global(.hljs-literal), .md :global(.hljs-symbol), .md :global(.hljs-bullet) { color: var(--orange); }
  .md :global(.hljs-comment), .md :global(.hljs-quote) { color: var(--dim); font-style: italic; }
  .md :global(.hljs-title), .md :global(.hljs-section), .md :global(.hljs-selector-id), .md :global(.hljs-selector-class) { color: var(--accent); }
  .md :global(.hljs-attr), .md :global(.hljs-attribute), .md :global(.hljs-variable), .md :global(.hljs-template-variable),
  .md :global(.hljs-type), .md :global(.hljs-params) { color: var(--yellow); }
  .md :global(.hljs-name), .md :global(.hljs-tag), .md :global(.hljs-meta) { color: var(--red); }
  .md :global(.hljs-deletion) { color: var(--red); }
  .md :global(.hljs-emphasis) { font-style: italic; }
  .md :global(.hljs-strong) { font-weight: 700; }

  /* tables: compact, scroll sideways (and down when tall) inside their box, header stays on top */
  .md :global(.tablewrap) { margin: 0 0 10px; max-width: 100%; max-height: 460px; overflow: auto; border-radius: 8px;
    border: 1px solid color-mix(in srgb, var(--fg) 12%, transparent); }
  .md :global(table) { border-collapse: separate; border-spacing: 0; font-size: 0.86em; min-width: 100%; }
  .md :global(th) { position: sticky; top: 0; z-index: 1; font-weight: 600; white-space: nowrap; color: var(--yellow);
    background: color-mix(in srgb, var(--fg) 9%, var(--card)); }
  .md :global(th:not([align])) { text-align: left; }
  .md :global(td), .md :global(th) { padding: 4px 10px; border-bottom: 1px solid color-mix(in srgb, var(--fg) 9%, transparent); vertical-align: top; }
  .md :global(td + td), .md :global(th + th) { border-left: 1px solid color-mix(in srgb, var(--fg) 7%, transparent); }
  .md :global(tr:last-child td) { border-bottom: 0; }
  .md :global(tbody tr:nth-child(even) td) { background: color-mix(in srgb, var(--fg) 3.5%, transparent); }
  .md :global(td) { overflow-wrap: normal; min-width: 4ch; }

  .more { all: unset; cursor: pointer; display: block; margin-top: 8px; font-size: 12.5px; font-weight: 600; color: var(--accent); }
  .more:hover { text-decoration: underline; }
</style>

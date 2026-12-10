/**
 * The one details panel beside the board (a sheet on phones), its shared parts, and the GitHub issue details (Recto
 * `sandcastle-details*`: „Issue-Details“). The text and comments come from /api/issue once per opening; the live
 * parts (labels, grill, run, pull requests) follow every poll in place and only rebuild when what they show changed –
 * a half-written comment is never touched.
 */
import { editLabels } from "../actions";
import { api, openExternal } from "../api";
import { type ProjectView, projectView } from "../derive";
import { withoutKey } from "../dock";
import { fill, fmtDate, h, html, icon, isNarrow } from "../dom";
import { ICON } from "../icons";
import { branchColour, PHASE_TEXT, since } from "../model";
import { trackName } from "../plan";
import { errorText, hooks, prefGet, prefSet, projects, serverLabel, state, toast } from "../state";
import { CI_TEXT, PR_STATE_TEXT } from "../tickets";
import type { Comment, IssueDetail, PullRequest } from "../types";
import { grillBlock, grillBlockSig } from "./grilling";
import { menuRow, popover } from "./menu";

let panel: HTMLElement | null = null;
let shown: number | null = null;
/** the shown issue's project */
let issueSlug = "";
let detail: IssueDetail | null = null;
let live: HTMLElement | null = null;
let liveSig = "";
/** the grill card: rebuilt on its own, so a poll of the board does not reset a half-chosen advisor */
let grillHost: HTMLElement | null = null;
let grillSig = "";
let prsHost: HTMLElement | null = null;

const SIDE_DEFAULT = 420;
const SIDE_MIN = 320;
const sideMax = () => Math.max(SIDE_MIN, Math.round(window.innerWidth * 0.85));
const setSideWidth = (w: number) => document.documentElement.style.setProperty("--side-w", `${w}px`);

/**
 * Drag handle on the panel's left edge (a sibling, since owners refill the panel): drag to resize, double click
 * resets; the width is kept in the plugin's prefs like the other settings.
 */
function sideGrip(): HTMLElement {
  const grip = h("div", {
    id: "sidebar-grip",
    role: "separator",
    "aria-orientation": "vertical",
    "aria-label": "Breite der Seitenleiste",
    title: "Ziehen: Breite ändern · Doppelklick: zurücksetzen",
  });
  grip.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    document.body.classList.add("is-resizing");
    const move = (ev: PointerEvent) => setSideWidth(Math.min(sideMax(), Math.max(SIDE_MIN, Math.round(window.innerWidth - ev.clientX))));
    const up = () => {
      grip.removeEventListener("pointermove", move);
      document.body.classList.remove("is-resizing");
      const w = Number.parseInt(getComputedStyle(document.documentElement).getPropertyValue("--side-w"), 10);
      if (Number.isFinite(w)) prefSet("sideWidth", w);
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up, { once: true });
    grip.addEventListener("pointercancel", up, { once: true });
  });
  grip.addEventListener("dblclick", () => {
    setSideWidth(SIDE_DEFAULT);
    prefSet("sideWidth", SIDE_DEFAULT);
  });
  return grip;
}

function ensurePanel(): HTMLElement {
  if (panel) return panel;
  const saved = prefGet<number>("sideWidth");
  setSideWidth(typeof saved === "number" ? Math.min(sideMax(), Math.max(SIDE_MIN, saved)) : SIDE_DEFAULT);
  panel = h("aside", { id: "sidebar", "aria-label": "Details" });
  document.body.append(panel, sideGrip());
  return panel;
}

/** Whoever fills the panel now (issue, ticket or story details); told to let go when another one claims it. */
let release: (() => void) | null = null;

/** The one details panel, opened for a new owner; the previous owner forgets what it showed. */
export function claimPanel(onRelease: () => void): HTMLElement {
  const el = ensurePanel();
  if (release !== onRelease) release?.();
  release = onRelease;
  el.classList.add("open");
  document.body.classList.add("sidebar-open");
  return el;
}

const releaseIssue = () => {
  shown = null;
  detail = null;
  live = null;
  grillHost = null;
  prsHost = null;
  panel?.classList.remove("det");
};

export function closeSidebar(): void {
  release?.();
  release = null;
  panel?.classList.remove("open");
  document.body.classList.remove("sidebar-open");
}

/** Public links inside rendered markdown go to the system browser. */
export function externalLinks(el: HTMLElement): HTMLElement {
  el.addEventListener("click", (e) => {
    const a = (e.target as Element).closest("a");
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute("href") ?? "";
    if (/^https?:/i.test(href)) openExternal(href);
  });
  return el;
}

export const extLink = (text: string, url: string, cls = "link") =>
  h("a", { href: url, class: cls, onclick: (e: Event) => { e.preventDefault(); openExternal(url); } }, text, " ↗");

// ---- parts of the ticket and issue details (Recto sandcastle-details)

/** The phone sheet's grabber; a tap closes the sheet. */
export const sheetHandle = () => (isNarrow() ? h("button", { class: "sc-handle det-handle", "aria-label": "Schließen", onclick: closeSidebar }) : null);

/** The head row: key, a tag beside it, the external link and ✕. */
export function headRow(key: string, tag: HTMLElement | string | null, link: { text: string; url: string } | null): HTMLElement {
  return h(
    "div",
    { class: "det-head" },
    h("span", { class: "det-key" }, key),
    typeof tag === "string" ? h("span", { class: "det-cap" }, tag) : tag,
    h("span", { class: "sc-grow" }),
    link
      ? h("a", { href: link.url, class: "det-ext", onclick: (e: Event) => { e.preventDefault(); openExternal(link.url); } }, link.text, icon(ICON.external, "sc-ico"))
      : null,
    h("button", { class: "sc-icon-btn", "aria-label": "Schließen", title: "Schließen (Esc)", onclick: closeSidebar }, icon(ICON.x, "sc-ico")),
  );
}

/** One line of facts, a quiet dot between them. */
export function metaLine(...parts: (HTMLElement | null)[]): HTMLElement {
  const items = parts.filter((p): p is HTMLElement => !!p);
  return h("div", { class: "det-meta" }, ...items.flatMap((p, i) => (i ? [h("span", { class: "det-sep", "aria-hidden": "true" }, "·"), p] : [p])));
}

/** A label chip with ✕. */
export const labelChip = (name: string, remove: () => unknown) =>
  h("span", { class: "det-chip" }, name, h("button", { class: "det-chip-x", "aria-label": `${name} entfernen`, onclick: remove }, icon(ICON.x, "sc-ico")));

/** The dashed „+ Label“ chip. */
export const addChip = (onclick: (e: Event) => unknown) => h("button", { class: "det-add", onclick }, icon(ICON.plus, "sc-ico"), "Label");

/** A listed part: an uppercase caption with a quiet note on the right, then its rows. */
export function detSection(label: string, note: string, ...rows: (HTMLElement | null)[]): HTMLElement {
  return h("section", { class: "det-sec", "aria-label": label }, h("div", { class: "det-sec-head" }, h("span", {}, label), h("span", { class: "det-cap" }, note)), ...rows);
}

/** A pill; `tone` picks the colour (see app.css „details panel“). */
export const detPill = (text: string, tone = "", ico?: string) => h("span", { class: "det-pill", "data-tone": tone || undefined }, ico ? icon(ico, "sc-ico") : null, text);

/** The drawings' project tag: the project's name in a quiet pill (cards, run cards, details heads). */
export function projectTag(slug: string): HTMLElement {
  const name = projects().find((p) => p.slug === slug)?.name ?? slug;
  return h("span", { class: "sc-ptag", title: `Projekt ${name}` }, name);
}

/** The family member row of the project `slug`: number, role tag, title, state pill; opens the issue. */
export function memberRow(slug: string, n: number, title: string, pill: HTMLElement, opts: { role?: string; dim?: boolean; live?: boolean } = {}): HTMLElement {
  return h(
    "button",
    { class: `det-item${opts.dim ? " dim" : ""}${opts.live ? " live" : ""}`, title: "Issue öffnen", onclick: () => openIssue(slug, n) },
    h("span", { class: "det-num" }, `#${n}`),
    h("span", { class: "det-item-t" }, opts.role ? h("span", { class: "det-role" }, opts.role) : null, title),
    pill,
  );
}

let textTab: "desc" | "comments" = "desc";

/** „Beschreibung · Kommentare n“ as tabs; the comments pane has the list and the form. `post` sends one comment. */
export function textTabs(o: { html: string; empty: string; comments: Comment[]; post: (body: string) => Promise<Comment | null> }): HTMLElement {
  const count = h("span", { class: "det-count" }, String(o.comments.length));
  const list = commentList(o.comments, (n) => {
    count.textContent = String(n);
  });
  const text = h("textarea", { rows: 3, placeholder: "Kommentar schreiben …", "aria-label": "Kommentar" });
  const send = h("button", { class: "btn primary" }, "Kommentieren");
  send.addEventListener("click", async () => {
    const body = text.value.trim();
    if (!body) return;
    send.disabled = true;
    try {
      const c = await o.post(body);
      text.value = "";
      if (c) list.add(c);
    } catch (err) {
      toast(errorText(err));
    } finally {
      send.disabled = false;
    }
  });
  const desc = h("div", { class: "det-pane", role: "tabpanel" }, externalLinks(html("markdown", o.html || `<p class="muted">${o.empty}</p>`)));
  const talk = h("div", { class: "det-pane", role: "tabpanel" }, list.tools, list.el, h("div", { class: "comment-form" }, text, send));
  const tabDesc = h("button", { class: "det-tab", role: "tab" }, "Beschreibung");
  const tabTalk = h("button", { class: "det-tab", role: "tab" }, "Kommentare ", count);
  const show = (which: typeof textTab) => {
    textTab = which;
    tabDesc.setAttribute("aria-selected", String(which === "desc"));
    tabTalk.setAttribute("aria-selected", String(which === "comments"));
    desc.hidden = which !== "desc";
    talk.hidden = which !== "comments";
  };
  tabDesc.addEventListener("click", () => show("desc"));
  tabTalk.addEventListener("click", () => show("comments"));
  show(textTab);
  return h("div", { class: "det-text" }, h("div", { class: "det-tabs", role: "tablist", "aria-label": "Text" }, tabDesc, tabTalk), desc, talk);
}

/** A details panel opens on its description. */
export const resetTextTab = () => {
  textTab = "desc";
};

const REVIEW_TEXT: Readonly<Record<string, string>> = { approved: "freigegeben", "changes-requested": "Änderungen gewünscht", "review-required": "Review offen" };

/** Pull requests as rows: state pill, CI dot (open ones), number and title as link, `action` (a compact button), head
 *  branch, review. */
export function prListEl(prs: PullRequest[], action?: (p: PullRequest) => HTMLElement | null): HTMLElement {
  const live = (p: PullRequest) => p.state === "open" || p.state === "draft";
  return h(
    "div",
    { class: "pr-list" },
    ...prs.map((p) =>
      h(
        "div",
        { class: "pr-row" },
        h("span", { class: `pr-state pr-${p.state}` }, PR_STATE_TEXT[p.state]),
        p.checks && live(p) ? h("span", { class: `ci-dot ci-${p.checks}`, title: CI_TEXT[p.checks], "aria-label": CI_TEXT[p.checks] }) : null,
        extLink(`#${p.n} ${p.title}`, p.url, "link pr-title"),
        action?.(p) ?? null,
        h(
          "span",
          { class: "pr-meta small muted" },
          h("span", { class: "dot", style: `background:${branchColour(p.branch)}` }),
          h("span", { class: "mono", title: p.branch }, p.branch),
          p.review && live(p) ? ` · ${REVIEW_TEXT[p.review] ?? p.review}` : null,
          p.mergedAt ? ` · gemergt ${fmtDate(p.mergedAt)}` : null,
        ),
      ),
    ),
  );
}

// ---- issue details

export async function openIssue(slug: string, n: number): Promise<void> {
  const el = claimPanel(releaseIssue);
  el.classList.add("det");
  if (shown !== n || issueSlug !== slug) resetTextTab();
  shown = n;
  issueSlug = slug;
  detail = null;
  // what the board already knows shows at once; text and comments follow
  render(n);
  try {
    const d = await api<IssueDetail>(`/api/issue?slug=${encodeURIComponent(slug)}&n=${n}`);
    if (shown === n && slug === issueSlug) {
      detail = d;
      render(n);
    }
  } catch (err) {
    if (shown === n) {
      const body = el.querySelector(".det-static");
      if (body) fill(body, h("p", { class: "error" }, errorText(err)));
    }
  }
}

function render(n: number): void {
  const el = ensurePanel();
  const d = projectView(issueSlug);
  const issue = d.issues.get(n);
  const title = issue?.title ?? detail?.title ?? `#${n}`;
  const url = issue?.url ?? detail?.url;
  const jira = issue?.jira ?? detail?.jira ?? null;
  live = h("div", { class: "det-live" });
  liveSig = "";
  grillHost = h("div", { class: "det-grill" });
  grillSig = "";
  prsHost = h("div", { class: "det-live" });
  fill(
    el,
    sheetHandle(),
    headRow(`#${n}`, h("span", { class: "det-tags" }, projectTag(issueSlug), h("span", { class: "det-state" })), url ? { text: "GitHub", url } : null),
    h(
      "div",
      { class: "det-body" },
      // the key stands in the meta line below; title and story link would repeat it
      h("h2", { class: "det-title" }, withoutKey(title, jira)),
      live,
      grillHost,
      h("div", { class: "det-blockers" }, detail ? blockersSection(detail) : null),
      prsHost,
      h("div", { class: "det-static" }, detail ? staticPart(n, detail) : h("p", { class: "det-cap" }, "Text und Kommentare laden …")),
    ),
  );
  renderLive();
}

function staticPart(n: number, d: IssueDetail): HTMLElement {
  const slug = issueSlug;
  return textTabs({
    html: d.bodyHtml,
    empty: "Kein Text.",
    comments: d.comments,
    post: async (body) => {
      const { comment } = await api<{ comment: Comment }>("/api/comment", { slug, n, body });
      if (shown !== n) return null;
      d.comments.push(comment);
      return comment;
    },
  });
}

/** „Blockiert von“: free-text entries (no #N – they keep the issue blocked for the loop) and the #N links. */
function blockersSection(d: IssueDetail): HTMLElement | null {
  const notes = d.blockedNotes ?? [];
  if (!d.blockedBy.length && !notes.length) return null;
  return h(
    "section",
    { class: "det-warn", "aria-label": "Blockiert von" },
    h(
      "p",
      { class: "det-warn-title" },
      icon(ICON.lock, "sc-ico"),
      "Blockiert von",
      ...d.blockedBy.map((b) => h("button", { class: "link mono", onclick: () => openIssue(issueSlug, b) }, `#${b}`)),
    ),
    ...notes.map((note) => h("p", { class: "det-warn-note" }, note)),
    notes.length
      ? h("p", { class: "det-cap" }, "Einträge ohne #N zählen als offen. Der Agent startet erst, wenn du sie erledigt und entfernt hast.")
      : h("p", { class: "det-cap" }, "Der Agent startet erst, wenn sie geschlossen sind."),
  );
}

/** „vor 5 Min.“ … „vor 3 Wochen“; older ones as a date. The exact time sits in the title. */
export function ago(iso: string, now = Date.now()): string {
  const min = Math.round((now - Date.parse(iso)) / 60_000);
  if (min < 1) return "gerade eben";
  if (min < 60) return `vor ${min} Min.`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.round(hours / 24);
  if (days === 1) return "gestern";
  if (days < 14) return `vor ${days} Tagen`;
  if (days < 60) return `vor ${Math.round(days / 7)} Wochen`;
  return new Date(iso).toLocaleDateString("de-DE");
}

/** A comment that folds: the head shows who, when (relative, exact on hover) and, folded, the first words. */
export function commentEl(c: Comment, open = true): HTMLDetailsElement {
  const body = externalLinks(html("markdown", c.bodyHtml));
  const preview = (body.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 140);
  return h(
    "details",
    { class: "comment", open },
    h(
      "summary",
      {},
      h("b", {}, c.author),
      // fresh ones read best relative („vor 3 Std.“); older ones need the exact day and time to tell apart
      Date.now() - Date.parse(c.createdAt) < 48 * 3600_000
        ? h("span", { class: "muted", title: fmtDate(c.createdAt) }, ` · ${ago(c.createdAt)}`)
        : h("span", { class: "muted", title: ago(c.createdAt) }, ` · ${fmtDate(c.createdAt)}`),
      h("span", { class: "comment-preview muted" }, preview),
    ),
    body,
  ) as HTMLDetailsElement;
}

/** Comments oldest first; only the newest starts open. „Alle auf · Alle zu“ above from two on; `onCount` hears the count. */
export function commentList(all: Comment[], onCount: (n: number) => void): { el: HTMLElement; tools: HTMLElement; add(c: Comment): void } {
  const el = h("div", { class: "comments" }, ...all.map((c, i) => commentEl(c, i === all.length - 1)));
  const setAll = (open: boolean) => {
    for (const d of el.querySelectorAll<HTMLDetailsElement>("details.comment")) d.open = open;
  };
  const tools = h(
    "div",
    { class: "comment-toggles" },
    h("button", { class: "link", onclick: () => setAll(true) }, "Alle auf"),
    " · ",
    h("button", { class: "link", onclick: () => setAll(false) }, "Alle zu"),
  );
  const count = () => {
    tools.hidden = el.children.length < 2;
    onCount(el.children.length);
  };
  count();
  return {
    el,
    tools,
    add(c) {
      el.append(commentEl(c, true));
      count();
    },
  };
}

/** The parts that follow polls. Called by app.ts after every render. */
export function renderLive(): void {
  if (shown === null || !live || !panel) return;
  const n = shown;
  const d = projectView(issueSlug);
  const issue = d.issues.get(n);
  const labels = issue?.labels ?? detail?.labels ?? [];
  const open = (issue?.state ?? detail?.state) !== "closed";
  const story = !!d.project && !!issue?.labels.includes(d.project.labels.story);
  const tr = d.runs.get(n);
  const track = d.trackOf.get(n);
  const lane = track && d.plan.find((m) => m.tracks.includes(track));
  const where = track ? (lane ? trackName(lane, track) : track.server.label) : null;
  const gSig = grillBlockSig(d, n, false);
  if (grillHost && gSig !== grillSig) {
    grillSig = gSig;
    const g = grillBlock(d, n, false);
    fill(grillHost, g ? h("section", { class: "det-card", "aria-label": "Grillen" }, g) : null);
  }
  const board = state.boards.get(d.slug);
  const pulls = (board?.pulls ?? []).filter((p) => p.closes.includes(n));
  const minute = tr && tr.run.status !== "ended" ? Math.floor(Date.now() / 60_000) : 0;
  const sig = JSON.stringify([labels, open, story, tr?.issue, tr?.run.branch, tr?.run.pr, tr?.run.issues.map((i) => i.n), where, board?.labels.length, pulls, issue?.parent, minute]);
  if (sig === liveSig) return;
  liveSig = sig;
  const stateEl = panel.querySelector(".det-state");
  if (stateEl) fill(stateEl, detPill(open ? "offen" : "geschlossen", open ? "green" : "purple"), story ? detPill("Story") : null);
  fill(live, metaBlock(d, n), labelsBlock(d.slug, n, labels), runBlock(n, d, where));
  if (prsHost) fill(prsHost, pulls.length ? detSection("Pull Requests", String(pulls.length), prListEl(pulls)) : null);
}

function metaBlock(d: ProjectView, n: number): HTMLElement {
  const issue = d.issues.get(n);
  const parent = issue?.parent ?? detail?.parent ?? null;
  const jira = issue?.jira ?? detail?.jira ?? null;
  const base = d.project?.jira.baseUrl?.replace(/\/+$/, "");
  return metaLine(
    parent
      ? h("button", { class: "det-link", title: withoutKey(d.stories.get(parent) ?? "", jira), onclick: () => openIssue(d.slug, parent) }, "Story ", h("span", { class: "mono" }, `#${parent}`))
      : null,
    jira ? h("button", { class: "det-link key", title: "Ticket in „Tickets“ öffnen", onclick: () => hooks.openTicket(d.slug, jira) }, jira) : null,
    jira && base ? extLink("JIRA", `${base}/browse/${jira}`, "det-link") : null,
  );
}

function labelsBlock(slug: string, n: number, labels: string[]): HTMLElement {
  const pick = (e: Event) => {
    const free = (state.boards.get(slug)?.labels ?? []).filter((l) => !labels.includes(l.name));
    const body = h("div", { class: "sc-menu" });
    let close = () => {};
    fill(
      body,
      ...free.map((l) =>
        menuRow(ICON.plus, l.name, {
          run: () => {
            close();
            editLabels(slug, n, [l.name], []);
          },
        }),
      ),
      free.length ? null : h("p", { class: "det-cap" }, "Alle Labels des Repos sind schon gesetzt."),
    );
    close = popover(e.currentTarget as Element, body, { title: h("header", { class: "sc-pop-title" }, h("b", {}, "Label hinzufügen"), h("span", { class: "sc-dim" }, `#${n}`)) });
  };
  return h("div", { class: "det-labels" }, ...labels.map((l) => labelChip(l, () => editLabels(slug, n, [], [l]))), addChip(pick));
}

function jumpToLog(server: string, run: string, n: number | null, path: string | null): void {
  state.selection = { server, run, n, path };
  state.grillSel = null;
  hooks.show("runs");
}

const PHASE_TONE: Readonly<Record<string, string>> = { building: "purple", reviewing: "cyan", merged: "green", failed: "red", "no-commits": "red" };

/** In a run: phase, reason, branch with its PR and siblings, the logs. Only planned: where in the Laufplan. */
function runBlock(n: number, d: ProjectView, where: string | null): HTMLElement | null {
  const tr = d.runs.get(n);
  if (!tr) {
    if (!where) return null;
    return h(
      "section",
      { class: "det-card", "aria-label": "Laufplan" },
      h("div", { class: "det-card-title" }, h("b", {}, `Im Laufplan auf ${where}`)),
      h("div", { class: "det-actions" }, h("button", { class: "btn", onclick: () => hooks.show("plan") }, icon(ICON.arrowRight, "sc-ico"), "Im Laufplan zeigen")),
    );
  }
  const i = tr.issue;
  const running = tr.run.status !== "ended";
  // waiting with a free-text blocker: the loop won't pick it, so it doesn't just wait
  const blocked = i.phase === "queued" && !!d.issues.get(n)?.blockedNotes?.length;
  const active = tr.run.flow?.active.find((a) => a.assignment === n);
  const phase = blocked ? detPill("blockiert", "orange") : detPill(`${PHASE_TEXT[i.phase]}${active?.since ? ` · ${since(active.since)}` : ""}`, PHASE_TONE[i.phase] ?? "", i.phase === "building" ? ICON.hammer : i.phase === "reviewing" ? ICON.search : undefined);
  const siblings = tr.run.issues.filter((x) => x.n !== n);
  const branch = tr.run.branch;
  return h(
    "section",
    { class: `det-card${running ? " tone-working" : ""}`, "aria-label": "Im Lauf" },
    h("div", { class: "det-card-title" }, h("b", {}, `${running ? "Im Lauf" : "Lauf"} auf ${serverLabel(tr.server)}`), h("span", { class: "det-cap" }, ` · ${tr.run.project}`), h("span", { class: "sc-grow" }), phase),
    i.reason ? h("p", { class: "error small" }, i.reason) : null,
    branch
      ? h(
          "div",
          { class: "det-row det-branch" },
          h("span", { class: "dot", style: `background:${branchColour(branch)}` }),
          h("span", { class: "mono det-branch-name", title: branch }, branch),
          tr.run.pr && tr.run.slug ? extLink(`PR #${tr.run.pr}`, `https://github.com/${tr.run.slug}/pull/${tr.run.pr}`, "det-link") : null,
        )
      : null,
    siblings.length
      ? h("p", { class: "det-cap det-siblings" }, "Mit auf dem Branch: ", ...siblings.flatMap((s, k) => [k ? " " : "", h("button", { class: "link", onclick: () => openIssue(d.slug, s.n) }, `#${s.n}`)]))
      : null,
    i.logs.length
      ? h(
          "div",
          { class: "det-actions" },
          ...i.logs.map((l) =>
            h("button", { class: "btn", onclick: () => jumpToLog(tr.server, tr.run.id, n, l.path) }, icon(ICON.list, "sc-ico"), `Log ${l.role === "other" ? l.name : l.role}`, l.active ? h("span", { class: "det-live-dot", title: "schreibt gerade" }) : null),
          ),
        )
      : null,
  );
}

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !panel?.classList.contains("open") || document.body.classList.contains("is-dragging")) return;
  // an open menu or dialog closes first
  if (document.querySelector(".overlay, .sc-pop-overlay")) return;
  closeSidebar();
});

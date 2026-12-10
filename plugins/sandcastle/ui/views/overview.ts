/**
 * „Lauf-Übersicht“ (Recto `sandcastle-lauf`): everything about one run in one centred window – a full-height sheet on
 * phones, the same sections stacked –: head (story with „+ N verbunden“, state and time, machine, track and round, the
 * bar of every child of the run, its facts), „Ablauf“ (the flow's stages with time and duration), „Stories des Laufs“
 * (the current story open, the others folded with their bar; each opens to its children), „Gerade“ (the agents at
 * work and the session's last words – or its open question with „Antworten“) and „Log“ (the last lines of its newest
 * logs, errors in red, links into the Läufe view), and the track's actions. Opened from a running, waiting or halted
 * track's story in the Laufplan, the head's „N laufen“ / „N wartet auf dich“ and the Läufe view's run card. It follows
 * every render (the status poll); each part is rebuilt only when what it shows changed, so the scroll and the opened
 * stories stay.
 */
import { resume, setAuto } from "../actions";
import { hasHost, openExternal, openSession, sc } from "../api";
import { type ProjectView, projectView } from "../derive";
import { type ChildInfo, isWorking, roundLine, withoutKey } from "../dock";
import { fill, h, icon, isNarrow } from "../dom";
import { ICON } from "../icons";
import { type LogPart, logLabel, logTail, pickLogFiles } from "../logtail";
import { since } from "../model";
import {
  AFTER_PR,
  agentsAtWork,
  agentsText,
  headChips,
  kidText,
  PR_STATE,
  runStages,
  runState,
  type StoryRow,
  sessionText,
  shownStories,
  STORIES_FIRST,
  storiesOfRun,
  storyRows,
  clockText,
} from "../overview";
import { isInterrupted, type PlanTrack, storyKeyOf } from "../plan";
import { errorText, serverLabel, state } from "../state";
import type { LogFile, Run } from "../types";
import { cleanupConfirm } from "./cleanup";
import { menuRow, popover } from "./menu";
import { layer } from "./modal";
import { kidBar, kidsOf, settingsModal, stopButton, trackActs } from "./plan";
import { showRunLog } from "./runs";
import { projectTag } from "./sidebar";

interface Win {
  close: () => void;
  head: HTMLElement;
  ablauf: HTMLElement;
  stories: HTMLElement;
  now: HTMLElement;
  log: HTMLElement;
  foot: HTMLElement;
}

/** the run shown: its machine and id */
let cur: { server: string; run: string } | null = null;
let win: Win | null = null;
const sigs = new Map<keyof Omit<Win, "close">, string>();
/** stories the user opened or folded (key → open); the others follow the run (the current one open) */
let toggled = new Map<string, boolean>();
let allStories = false;
/** the tails of the run's newest logs: read again when the machine reports a new size, at most every few seconds */
const tails = new Map<string, { size: number; text: string; at: number; loading: boolean; error: string | null }>();
const TAIL_BYTES = 8192;
const TAIL_EVERY = 12_000;
const LOG_LINES = 6;

/** Opens the overview of a run (another one open closes first). */
export function openOverview(server: string, run: string): void {
  win?.close();
  cur = { server, run };
  toggled = new Map();
  allStories = false;
  tails.clear();
  sigs.clear();
  const { el, close } = layer("ov-layer", () => {
    cur = null;
    win = null;
  });
  const part = (cls: string) => h("section", { class: `ov-sec ${cls}` });
  const w: Win = {
    close,
    head: h("header", { class: "ov-head" }),
    ablauf: part("ov-ablauf"),
    stories: part("ov-stories"),
    now: part("ov-now"),
    log: part("ov-log"),
    foot: h("footer", { class: "ov-foot" }),
  };
  win = w;
  el.append(
    h(
      "div",
      { class: "modal ov", role: "dialog", "aria-modal": "true", "aria-label": "Lauf-Übersicht" },
      w.head,
      h("div", { class: "ov-body" }, w.ablauf, h("div", { class: "ov-col" }, w.stories), h("div", { class: "ov-col" }, w.now, w.log)),
      w.foot,
    ),
  );
  renderOverview();
}

/**
 * „N laufen“ / „N wartet auf dich“ in the head: one run opens its overview, several a menu of them. `which`: the
 * chip's runs.
 */
export function openFromChip(anchor: Element, which: "running" | "waiting"): void {
  const live = state.servers.flatMap((s) => (state.statuses.get(s.id)?.runs ?? []).map((run) => ({ server: s.id, run })));
  const target = headChips(live)[which];
  if (!target) return;
  if ("open" in target) {
    openOverview(target.open.server, target.open.run.id);
    return;
  }
  const body = h("div", { class: "sc-menu" });
  const close = popover(
    anchor,
    body,
    isNarrow() ? { title: h("header", { class: "sc-pop-title" }, h("b", {}, which === "waiting" ? "Wartet auf dich" : "Laufende Läufe")) } : {},
  );
  fill(
    body,
    ...target.menu.map(({ server, run }) =>
      menuRow(which === "waiting" ? ICON.message : ICON.play, `${run.project} · ${serverLabel(server)}${run.track ? ` · Spur ${run.track.id}` : ""}`, {
        right: since(run.status === "waiting" ? (run.agent?.at ?? run.startedAt) : run.startedAt),
        run: () => {
          close();
          openOverview(server, run.id);
        },
      }),
    ),
  );
}

// ---- what the window shows

interface View {
  server: string;
  run: Run;
  d: ProjectView;
  /** the run's track on the board; null: a run without one (hand-started, a project the chips hide) */
  t: PlanTrack | null;
  /** the track's state belongs to this run: its live run, or the ended one it halted after */
  own: boolean;
  /** when the track halted without a word after this run (a restart): „unterbrochen“ */
  interrupted: string | null;
  rows: StoryRow[];
  children: number;
  kids: ChildInfo[];
  titles: Map<number, string>;
}

function resolve(server: string, run: Run): View {
  const d = projectView(run.slug ?? "");
  const tracks = d.plan.find((m) => m.server.id === server)?.tracks ?? [];
  const t = tracks.find((x) => x.run?.id === run.id) ?? (run.track ? tracks.find((x) => x.id === run.track?.id) : undefined) ?? null;
  const own = !!t && (t.run?.id === run.id || (!t.run && run.status === "ended" && t.state === "halted"));
  const mine = new Set(run.issues.map((i) => i.n));
  // the track's segment with the run's issues (a halted track: its first one), else the run's issues as stories
  const seg = t?.segments.find((s) => s.stories.some((x) => x.ns.some((n) => mine.has(n))));
  const tickets = state.jiras.get(d.slug)?.tickets ?? [];
  const titleOf = (n: number) => d.issues.get(n)?.title ?? run.issues.find((i) => i.n === n)?.title ?? undefined;
  const stories =
    seg?.stories ??
    storiesOfRun(
      run.issues.map((i) => i.n),
      storyKeyOf({ tickets, issues: d.issues }),
      tickets,
      titleOf,
    );
  // an ended run has no one at work: what it left half done waits
  const settle = (k: ChildInfo): ChildInfo => (run.status === "ended" && isWorking(k) ? { ...k, status: "waiting", since: null } : k);
  const { rows, children } = storyRows(stories.map((s) => ({ key: s.key, title: s.title, kids: kidsOf(d, s, run).map(settle) })));
  const kids = rows.flatMap((r) => r.kids);
  const interrupted = t && own && isInterrupted(t) ? (t.halt?.at ?? null) : null;
  return { server, run, d, t, own, interrupted, rows, children, kids, titles: new Map(kids.map((k) => [k.n, titleOf(k.n) ?? ""])) };
}

export function renderOverview(): void {
  if (!cur || !win) return;
  const status = state.statuses.get(cur.server);
  const run = status?.runs.find((r) => r.id === cur?.run);
  if (!run) {
    // the machine no longer lists the run (a day after its end): nothing left to show
    if (status) win.close();
    return;
  }
  const v = resolve(cur.server, run);
  const minute = Math.floor(Date.now() / 60_000);
  // only what the head shows: a rebuild would take the focus off ✕ or the PR link
  const head = headFacts(v);
  paint(
    "head",
    [
      head,
      run.slug,
      run.project,
      run.branch,
      run.track,
      run.flow?.ticket,
      run.flow?.iteration,
      v.rows.map((r) => [r.key, r.title]),
      v.kids.map((k) => [k.n, k.status]),
      runState(run, v.interrupted).text,
    ],
    () => headEl(v, head),
  );
  paint("ablauf", [run.flow, run.status, run.startedAt, run.endedAt, run.pr, v.interrupted, minute], () => ablaufEl(v));
  paint("stories", [v.rows, [...v.titles], [...toggled], allStories, minute], () => storiesEl(v));
  paint("now", [v.kids, [...v.titles], run.status, run.agent, run.pane, run.flow?.active, hasHost(), minute], () => nowEl(v));
  readTails(v);
  const files = pickLogFiles(logFiles(run));
  paint("log", [files.map((f) => [f.path, tails.get(f.path)?.text, tails.get(f.path)?.error, tails.get(f.path)?.loading])], () => logEl(v, files));
  paint("foot", [run.status, run.pane, v.t?.state, v.t?.auto, v.t?.cleanable, v.own, hasHost(), isNarrow()], () => footEl(v));
}

/** Fills a part again when its signature changed. */
function paint(part: keyof Omit<Win, "close">, sig: unknown, make: () => (Node | null)[]): void {
  if (!win) return;
  const s = JSON.stringify(sig);
  if (sigs.get(part) === s) return;
  sigs.set(part, s);
  fill(win[part], ...make());
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A head fact: caption above its value. */
const fact = (label: string, value: Node | string) =>
  h("div", { class: "ov-fact" }, h("span", { class: "ov-cap" }, label), h("span", { class: "ov-val", title: typeof value === "string" ? value : undefined }, value));

/** The head's facts as texts: the board's PR and the machine's model names come from other polls. */
function headFacts(v: View) {
  const { run } = v;
  const omp = state.machineModels.get(v.server)?.omp;
  const pull = run.pr ? state.boards.get(v.d.slug)?.pulls.find((p) => p.n === run.pr) : undefined;
  return {
    agents: agentsText(run.config, omp),
    session: sessionText(run.config.session ?? null, omp),
    pr: run.pr ? `#${run.pr}${pull ? ` · ${PR_STATE[pull.state]}` : ""} ↗` : null,
    prUrl: run.pr && run.slug ? (pull?.url ?? `https://github.com/${run.slug}/pull/${run.pr}`) : null,
    after: run.config.test ? AFTER_PR[run.config.test] : "–",
  };
}

function headEl(v: View, facts: ReturnType<typeof headFacts>): (Node | null)[] {
  const { run } = v;
  const lead = v.rows[0];
  const key = lead?.key ?? run.flow?.ticket ?? "";
  const title = lead ? withoutKey(lead.title, lead.key) : `${run.project} · ${run.branch || "–"}`;
  const st = runState(run, v.interrupted);
  const merged = v.kids.filter((k) => k.status === "merged").length;
  const { prUrl } = facts;
  const it = run.flow?.iteration;
  return [
    h(
      "div",
      { class: "ov-title-row" },
      run.slug ? projectTag(run.slug) : h("span", { class: "sc-ptag" }, run.project),
      key ? h("span", { class: "sc-key" }, key) : null,
      h("b", { class: "ov-title", title }, title),
      v.rows.length > 1 ? h("span", { class: "sc-dim ov-small" }, `+ ${v.rows.length - 1} verbunden`) : null,
      h("button", { class: "btn ghost sc-modal-x", "aria-label": "Schließen", onclick: () => win?.close() }, icon(ICON.x, "sc-ico")),
    ),
    h(
      "div",
      { class: "ov-state-row" },
      h("span", { class: "ov-state", "data-tone": st.tone }, h("span", { class: "sc-dot", "data-state": st.tone }), st.text),
      h(
        "span",
        { class: "sc-dim ov-small" },
        [serverLabel(v.server), run.track || v.t ? `Spur ${run.track?.id ?? v.t?.id}` : "", it ? `Runde ${it.n}${it.max ? ` von ${it.max}` : ""}` : ""].filter(Boolean).join(" · "),
      ),
      v.kids.length
        ? h("span", { class: "ov-prog" }, kidBar(v.kids, `${merged}/${v.kids.length} gemergt`), h("span", { class: "sc-dim ov-small" }, `${merged}/${v.kids.length} gemergt`))
        : null,
    ),
    h(
      "div",
      { class: "ov-facts" },
      fact("Bau-Agenten", facts.agents),
      fact("Lauf-Sitzung", facts.session),
      fact("Branch", h("span", { class: "ov-mono", title: run.branch }, run.branch || "–")),
      fact(
        "Pull Request",
        prUrl && facts.pr ? h("button", { class: "link ov-pr", onclick: () => openExternal(prUrl) }, facts.pr) : "noch keiner",
      ),
      fact("Nach dem PR", facts.after),
    ),
  ];
}

/** A section's head: „Ablauf“ … „seit 19:57“. */
const secHead = (title: string, note: string) => h("header", { class: "ov-sec-head" }, h("b", {}, title), note ? h("span", { class: "sc-dim ov-small" }, note) : null);

function ablaufEl(v: View): (Node | null)[] {
  const { since: from, rows } = runStages(v.run, !!v.interrupted);
  return [
    secHead("Ablauf", from ? `seit ${clockText(from)}` : ""),
    h(
      "ol",
      { class: "ov-stages" },
      ...rows.map((r) =>
        h(
          "li",
          { class: "ov-stage", "data-state": r.state, "aria-current": r.state === "running" || r.state === "waiting" ? "step" : undefined },
          h("span", { class: "ov-mark", "aria-hidden": "true" }, r.state === "done" ? icon(ICON.check, "sc-ico") : r.state === "failed" ? icon(ICON.x, "sc-ico") : null),
          h("span", { class: "ov-stage-label" }, r.label),
          h("span", { class: "sc-dim ov-small" }, r.text),
        ),
      ),
    ),
  ];
}

/** A story is open as the user left it, else while the run works on it. */
const isOpen = (r: StoryRow) => toggled.get(r.key) ?? r.current;

function storiesEl(v: View): (Node | null)[] {
  const { shown, rest } = shownStories(v.rows, allStories);
  return [
    secHead("Stories des Laufs", `${plural(v.rows.length, "Story", "Stories")} · ${plural(v.children, "Kind", "Kinder")}`),
    h(
      "ul",
      { class: "ov-story-list" },
      ...shown.map((r) => {
        const open = isOpen(r);
        return h(
          "li",
          { class: "ov-story", "data-current": r.current ? "true" : undefined },
          h(
            "button",
            {
              class: "ov-story-row",
              "aria-expanded": String(open),
              onclick: () => {
                toggled.set(r.key, !open);
                sigs.delete("stories");
                renderOverview();
              },
            },
            icon(open ? ICON.chevDown : ICON.chevRight, "sc-ico"),
            h("span", { class: "sc-key" }, r.key),
            h("span", { class: "ov-story-title" }, withoutKey(r.title, r.key)),
            h("span", { class: "ov-story-bar" }, r.total ? kidBar(r.kids, `${r.key}: ${r.merged}/${r.total} gemergt`) : null),
            h("span", { class: "sc-dim ov-small ov-count" }, `${r.merged}/${r.total}`),
          ),
          open
            ? h(
                "ul",
                { class: "ov-kids" },
                ...r.kids.map((k) =>
                  h(
                    "li",
                    {},
                    h("span", { class: "sc-key" }, `#${k.n}`),
                    h("span", { class: "ov-kid-title" }, withoutKey(v.titles.get(k.n) ?? "", r.key)),
                    h(
                      "span",
                      { class: "sc-kid-pill", "data-status": k.status, title: k.reason ?? undefined },
                      k.status === "implementer" || k.status === "review" ? icon(k.status === "implementer" ? ICON.hammer : ICON.search, "sc-ico") : null,
                      kidText(k),
                    ),
                  ),
                ),
                r.kids.length ? null : h("li", { class: "sc-dim" }, "Noch keine Kinder auf GitHub."),
              )
            : null,
        );
      }),
    ),
    rest || (allStories && v.rows.length > STORIES_FIRST)
      ? h(
          "button",
          {
            class: "link ov-more",
            onclick: () => {
              allStories = !allStories;
              sigs.delete("stories");
              renderOverview();
            },
          },
          rest ? `+ ${plural(rest, "weitere Story", "weitere Stories")}` : "weniger zeigen",
        )
      : null,
  ];
}

/** The agent's text with `code` in code type and without bold marks. */
const rich = (text: string) =>
  text
    .replace(/\*\*/g, "")
    .split("`")
    .map((part, i) => (i % 2 ? h("code", {}, part) : part));

function nowEl(v: View): (Node | null)[] {
  const { run } = v;
  const working = agentsAtWork(v.kids);
  const session = run.pane && hasHost() ? () => run.pane && openSession(v.server, run.pane) : null;
  const head = secHead("Gerade", working.length ? plural(working.length, "Agent", "Agenten") : "");
  if (run.status === "waiting")
    return [
      head,
      h(
        "div",
        { class: "ov-ask", role: "status" },
        h("b", {}, "Die Lauf-Sitzung fragt:"),
        h("p", {}, ...(run.agent?.say ? rich(`„${run.agent.say}“`) : ["Der Agent wartet auf deine Antwort – sie steht in der Sitzung."])),
        session
          ? h(
              "div",
              { class: "ov-ask-acts" },
              h("button", { class: "btn primary", onclick: session }, "Antworten"),
              h("button", { class: "btn ghost", onclick: session }, icon(ICON.terminal, "sc-ico"), "Sitzung öffnen"),
            )
          : null,
      ),
    ];
  const quiet = run.status === "ended" ? "Der Lauf ist beendet." : [roundLine(run.flow, false, v.kids).text, run.agent?.doing].filter(Boolean).join(" – ");
  return [
    head,
    h(
      "ul",
      { class: "ov-agents" },
      ...working.map((k) =>
        h(
          "li",
          { "data-status": k.status },
          icon(k.status === "implementer" ? ICON.hammer : ICON.search, "sc-ico"),
          h("b", {}, `#${k.n}`),
          h("span", { class: "ov-agent-title" }, withoutKey(v.titles.get(k.n) ?? "", v.rows.find((r) => r.kids.includes(k))?.key)),
          h("span", { class: "sc-dim ov-small" }, kidText(k)),
        ),
      ),
      working.length ? null : h("li", { class: "sc-dim" }, quiet || "Gerade arbeitet kein Agent."),
      run.status !== "ended" && run.agent?.say ? h("li", { class: "sc-dim ov-small ov-say" }, "Lauf-Sitzung: ", ...rich(`„${run.agent.say}“`)) : null,
    ),
  ];
}

/** Every log file of the run: its own (planner, merger) and its issues'. */
const logFiles = (run: Run): LogFile[] => [...run.logs, ...run.issues.flatMap((i) => i.logs)];

/** Reads the tails of the files the log shows, one at a time: a new one at once, a grown one again after a while. */
function readTails(v: View): void {
  const { server } = v;
  if ([...tails.values()].some((c) => c.loading)) return;
  const f = pickLogFiles(logFiles(v.run)).find((x) => {
    const c = tails.get(x.path);
    return !c || (c.size !== x.size && Date.now() - c.at >= TAIL_EVERY);
  });
  if (!f) return;
  const c = tails.get(f.path);
  const entry = { size: f.size, text: c?.text ?? "", at: Date.now(), loading: true, error: c?.error ?? null };
  tails.set(f.path, entry);
  const shown = cur;
  sc.log(server, f.path, undefined, TAIL_BYTES)
    .then((chunk) => {
      entry.text = chunk.text;
      entry.error = null;
    })
    .catch((err) => {
      entry.error = errorText(err);
    })
    .finally(() => {
      entry.loading = false;
      entry.at = Date.now();
      if (cur === shown) renderOverview();
    });
}

function logEl(v: View, files: readonly LogFile[]): (Node | null)[] {
  const parts: (LogPart & { path: string })[] = files.flatMap((f) => {
    const c = tails.get(f.path);
    return c?.text ? [{ label: logLabel(f), text: c.text, mtime: f.mtime, path: f.path }] : [];
  });
  const { lines } = logTail(parts, LOG_LINES);
  const width = Math.max(0, ...lines.map((l) => l.label.length));
  const failed = files.map((f) => tails.get(f.path)?.error).find(Boolean);
  const newest = files[0]?.path ?? null;
  // „Nur Fehler“ opens the newest file with an error line and counts that file's
  const withErrors = [...parts].sort((a, b) => b.mtime - a.mtime).find((p) => logTail([p], 0).errors > 0);
  const errors = withErrors ? logTail([withErrors], 0).errors : 0;
  const loading = files.some((f) => tails.get(f.path)?.loading) && !lines.length;
  return [
    secHead("Log", "letzte Zeilen"),
    h(
      "pre",
      { class: "ov-tail" },
      ...(lines.length
        ? lines.map((l) => h("span", { class: `ov-ln${l.error ? " err" : ""}`, title: l.text }, `${l.label.padEnd(width)}  ${l.text}`))
        : [h("span", { class: "sc-dim" }, failed ?? (loading ? "Lädt …" : files.length ? "Noch nichts geschrieben." : "Dieser Lauf hat noch kein Log."))]),
    ),
    files.length
      ? h(
          "span",
          { class: "ov-links" },
          h("button", { class: "link", onclick: () => openLog(v, newest, false) }, "Ganzes Log ›"),
          withErrors ? h("button", { class: "link", onclick: () => openLog(v, withErrors.path, true) }, `Nur Fehler (${errors}) ›`) : null,
        )
      : null,
  ];
}

function openLog(v: View, path: string | null, errors: boolean): void {
  win?.close();
  showRunLog(v.server, v.run.id, path, errors);
}

function footEl(v: View): (Node | null)[] {
  const { run, t, server } = v;
  const slug = v.d.slug;
  const live = run.status !== "ended";
  const acts = t && v.own ? trackActs(t) : { note: null, acts: [] };
  const act = (a: (typeof acts.acts)[number]) => {
    if (!t) return;
    if (a.act === "pause") setAuto(slug, server, t.id, false);
    else if (a.act === "go-on") setAuto(slug, server, t.id, true);
    else if (a.act === "resume") resume(slug, server, t.id);
    else if (a.act === "cleanup") {
      win?.close();
      cleanupConfirm(slug, server, t.id, runState(run, v.interrupted).text.split(" · ")[0] ?? "");
    }
  };
  const settings = t ? v.d.plan.find((m) => m.server.id === server) : undefined;
  return [
    live && run.pane && hasHost() ? h("button", { class: "btn", onclick: () => run.pane && openSession(server, run.pane) }, icon(ICON.terminal, "sc-ico"), "Sitzung öffnen") : null,
    t && settings?.state === "ok"
      ? h(
          "button",
          {
            class: "btn",
            // as „Aufräumen“: the modal takes the overview's place, one Escape closes one window
            onclick: () => {
              win?.close();
              settingsModal(slug, server, t.id);
            },
          },
          icon(ICON.sliders, "sc-ico"),
          "Lauf einstellen",
        )
      : null,
    h("span", { class: "sc-grow" }),
    acts.note ? h("span", { class: "sc-dim ov-small" }, acts.note.ico ? icon(acts.note.ico, "sc-ico") : null, ` ${acts.note.text}`) : null,
    ...acts.acts
      .filter((a) => ["pause", "go-on", "resume", "cleanup"].includes(a.act))
      .map((a) => h("button", { class: `btn${a.look === "primary" ? " primary" : ""}`, title: a.title, onclick: () => act(a) }, a.ico ? icon(a.ico, "sc-ico") : null, a.text)),
    t && v.own && live ? stopButton(slug, t) : null,
  ];
}

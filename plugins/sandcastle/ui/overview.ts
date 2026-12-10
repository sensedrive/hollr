/**
 * Pure logic of the „Lauf-Übersicht“ (Recto `sandcastle-lauf`): the run's state and facts, the flow's stages with
 * their times, the stories of the run with their children's counts, the agents at work, which head chip opens what,
 * and which run a halted track's story belongs to. No DOM, no state – tested in overview.test.ts.
 */
import { type ChildInfo, childLabel, isWorking, workGroups } from "./dock";
import { since } from "./model";
import { choiceText, modelName } from "./startmodels";
import { timeline } from "./timeline";
import type { JiraTicket, ModelList, PullState, Run, RunTest } from "./types";

// ---- times

/** „12 s“, „24 Min.“, „3 Std. 48 Min.“, „2 T.“ */
export function durationText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  if (min < 60) return `${min} Min.`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} Std. ${min % 60} Min.` : `${Math.floor(h / 24)} T.`;
}

/** „19:57“ */
export const clockText = (iso: string) => new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });

// ---- the run's state

export type RunTone = "running" | "waiting" | "interrupted" | "halted" | "free" | "ended";

/**
 * „läuft · 3 Std. 55 Min.“, „wartet auf dich · seit 4 Min.“; an ended run: „unterbrochen · vor 3 Std.“ (`interrupted`:
 * when its track halted without a word), „fertig“, „fehlgeschlagen“ or „beendet“ with how long ago.
 */
export function runState(run: Pick<Run, "status" | "startedAt" | "endedAt" | "agent" | "flow">, interrupted: string | null, now = Date.now()): { text: string; tone: RunTone } {
  if (run.status === "waiting") return { text: `wartet auf dich · seit ${since(run.agent?.at ?? run.startedAt, now) || "?"}`, tone: "waiting" };
  if (run.status !== "ended") return { text: `läuft · ${run.startedAt && now - Date.parse(run.startedAt) >= 60_000 ? since(run.startedAt, now) : "jetzt"}`, tone: "running" };
  if (interrupted) return { text: `unterbrochen · vor ${since(interrupted, now)}`, tone: "interrupted" };
  const ago = run.endedAt ? ` · vor ${since(run.endedAt, now)}` : "";
  const outcome = run.flow?.outcome;
  if (outcome === "ok") return { text: `fertig${ago}`, tone: "free" };
  if (outcome === "failed" || outcome === "aborted") return { text: `fehlgeschlagen${ago}`, tone: "halted" };
  return { text: `beendet${ago}`, tone: "ended" };
}

// ---- facts

/** „Nach dem PR“: the ladder as the run was started with it */
export const AFTER_PR: Readonly<Record<RunTest, string>> = {
  none: "kein Testserver",
  note: "Testserver",
  instructions: "Testserver → Testnotiz",
  video: "Testserver → Testnotiz → Video",
};

export const PR_STATE: Readonly<Record<PullState, string>> = { draft: "Entwurf", open: "offen", merged: "gemergt", closed: "geschlossen" };

/** „Claude · Opus 5 · 3 parallel“, „omp · Claude Opus 5.5 · 2 parallel“ (a custom agent: its model's name) */
export function agentsText(c: Pick<Run["config"], "agent" | "agentLabel" | "model" | "parallel">, omp?: ModelList): string {
  const who = c.agent === "custom" && c.model ? `${c.agentLabel?.split(" · ")[0] || "omp"} · ${modelName(c.model, omp)}` : (c.agentLabel ?? c.agent ?? "");
  return [who, c.parallel ? `${c.parallel} parallel` : ""].filter(Boolean).join(" · ") || "–";
}

/** „omp · GPT-6.2 Sol · Thinking low“; omp's own default „omp-Standard“; unknown (a hand-started run, an older hollr) „–“ */
export function sessionText(s: Run["config"]["session"], omp?: ModelList): string {
  if (!s) return "–";
  const text = choiceText({ model: s.model, level: s.level }, omp);
  return s.model ? `omp · ${text}` : text;
}

// ---- Ablauf

export type StageMark = "done" | "running" | "waiting" | "failed" | "skipped" | "todo";

export interface StageRow {
  id: string;
  label: string;
  state: StageMark;
  /** „19:57 · 12 s“, „Runde 2 · 3 Std. 48 Min.“, „—“ */
  text: string;
}

const STAGES = [
  { id: "worktree", label: "Arbeitsordner", station: "start" },
  { id: "sandcastle", label: "Bau", station: "schleife" },
  { id: "checks", label: "Prüfungen", station: "pruefungen" },
  { id: "pr", label: "Pull Request", station: "pr" },
  { id: "deploy", label: "Testserver", station: "testserver" },
  { id: "testplan", label: "Testnotiz", station: "testserver" },
] as const;

const NONE = "—";

/**
 * The run's six stages – Arbeitsordner, Bau, Prüfungen, Pull Request, Testserver, Testnotiz – with their state and
 * their time („19:57 · 12 s“; the running one how long so far in minutes, Bau with its round). From the run's flow; without
 * one, from what the status knows (no times but the run's own). A waiting run waits at its running stage (or the
 * next one); an ended run's unfinished stage is „unterbrochen“ – without a flow, `cut` (its track halted without a
 * word, open issues left) says the loop was. `since`: when the flow (else the run) started.
 */
export function runStages(run: Pick<Run, "flow" | "status" | "startedAt" | "endedAt" | "issues" | "pr">, cut = false, now = Date.now()): { since: string | null; rows: StageRow[] } {
  const flow = run.flow;
  const started = flow?.startedAt ?? run.startedAt;
  const round = flow?.iteration ? `Runde ${flow.iteration.n}` : "";
  // a running stage counts in minutes: the window repaints once a minute
  const hot = (id: string, from: string | null): string => {
    const took = from ? since(from, now) : "";
    return [id === "sandcastle" ? round : from ? clockText(from) : "", took].filter(Boolean).join(" · ") || "läuft";
  };
  let rows: StageRow[];
  if (flow) {
    rows = STAGES.map((st) => {
      const s = flow.stages.find((x) => x.stage === st.id);
      const base = { id: st.id, label: st.label };
      switch (s?.state) {
        case "ok":
          return { ...base, state: "done", text: s.startedAt ? [clockText(s.startedAt), s.endedAt ? durationText(Date.parse(s.endedAt) - Date.parse(s.startedAt)) : ""].filter(Boolean).join(" · ") : "erledigt" };
        case "running":
          return run.status === "ended" ? { ...base, state: "failed", text: "unterbrochen" } : { ...base, state: "running", text: hot(st.id, s.startedAt) };
        case "failed":
          return { ...base, state: "failed", text: s.reason ? `fehlgeschlagen · ${s.reason}` : "fehlgeschlagen" };
        case "skipped":
          return { ...base, state: "skipped", text: "übersprungen" };
        default:
          return { ...base, state: "todo", text: NONE };
      }
    });
  } else {
    const stations = timeline(run as Run);
    rows = STAGES.map((st) => {
      const s = stations.find((x) => x.id === st.station)?.state;
      const base = { id: st.id, label: st.label };
      if (s === "done") return { ...base, state: "done", text: st.id === "worktree" && run.startedAt ? clockText(run.startedAt) : "erledigt" };
      if (s === "current" || s === "waiting") return { ...base, state: "running", text: hot(st.id, st.id === "sandcastle" ? run.startedAt : null) };
      if (s === "failed") return { ...base, state: "failed", text: "fehlgeschlagen" };
      if (s === "skipped") return { ...base, state: "skipped", text: "übersprungen" };
      return { ...base, state: "todo", text: NONE };
    });
    // the status takes an ended loop for a finished one; a cut-off run left issues open
    if (cut) {
      const at = rows.findIndex((r) => r.id === "sandcastle");
      rows = rows.map((r, i) => (i < at ? r : i === at ? { ...r, state: "failed", text: "unterbrochen" } : { ...r, state: "todo", text: NONE }));
    }
  }
  if (run.status === "waiting") {
    const at = rows.findIndex((r) => r.state === "running");
    const i = at >= 0 ? at : rows.findIndex((r) => r.state === "todo");
    const row = rows[i];
    if (row) rows[i] = { ...row, state: "waiting", text: row.state === "running" ? row.text : "wartet auf dich" };
  }
  return { since: started, rows };
}

// ---- stories of the run

export interface StoryInput {
  key: string;
  title: string;
  kids: readonly ChildInfo[];
}

export interface StoryRow extends StoryInput {
  merged: number;
  total: number;
  /** the story the run works on: the first with a child at work, else the first not done */
  current: boolean;
}

/** The run's stories in order with their counts; one of them is the current one. */
export function storyRows(stories: readonly StoryInput[]): { rows: StoryRow[]; children: number } {
  const merged = (s: StoryInput) => s.kids.filter((k) => k.status === "merged").length;
  let at = stories.findIndex((s) => s.kids.some(isWorking));
  if (at < 0) at = stories.findIndex((s) => merged(s) < s.kids.length);
  if (at < 0) at = 0;
  const rows = stories.map((s, i) => ({ ...s, merged: merged(s), total: s.kids.length, current: i === at }));
  return { rows, children: rows.reduce((n, r) => n + r.total, 0) };
}

/** how many stories the list shows before „+ N weitere Stories“ */
export const STORIES_FIRST = 4;

/** The rows the list shows: all, or the first few – the current one always among them. */
export function shownStories<T extends { current: boolean }>(rows: readonly T[], all: boolean): { shown: T[]; rest: number } {
  if (all || rows.length <= STORIES_FIRST) return { shown: [...rows], rest: 0 };
  const at = rows.findIndex((r) => r.current);
  const shown = at >= STORIES_FIRST ? [...rows.slice(0, STORIES_FIRST - 1), rows[at] as T] : rows.slice(0, STORIES_FIRST);
  return { shown, rest: rows.length - shown.length };
}

/** A run's issues as stories – each its ticket (with every child of its family) or parent – in order of first
 *  appearance: for a run the Laufplan has no segment of (hand-started, its track moved on). */
export function storiesOfRun(
  ns: readonly number[],
  keyOf: (n: number) => string,
  tickets: readonly Pick<JiraTicket, "key" | "summary" | "family">[],
  titleOf: (n: number) => string | undefined,
): { key: string; title: string; children: number[] }[] {
  const groups = new Map<string, number[]>();
  for (const n of ns) groups.set(keyOf(n), [...(groups.get(keyOf(n)) ?? []), n]);
  return [...groups].map(([key, list]) => {
    const t = tickets.find((x) => x.key === key);
    return {
      key,
      title: t?.summary ?? (key.startsWith("#") ? titleOf(Number(key.slice(1))) : undefined) ?? titleOf(list[0] ?? 0) ?? key,
      children: [...new Set([...(t?.family.children.map((c) => c.n) ?? []), ...list])],
    };
  });
}

// ---- Gerade

/** The children at work, implementers first, each once. */
export const agentsAtWork = (kids: readonly ChildInfo[]): ChildInfo[] =>
  workGroups(kids).flatMap((g) => g.numbers.map((n) => kids.find((k) => k.n === n && k.status === g.role) as ChildInfo));

/** A child's pill: „baut · 24 Min.“, „prüft · 3 Min.“, „✓ gemergt“, „wartet auf #3605“ … */
export function kidText(k: ChildInfo, now = Date.now()): string {
  if (k.status === "merged") return "✓ gemergt";
  if (!isWorking(k)) return childLabel(k);
  const word = k.status === "implementer" ? "baut" : "prüft";
  return k.since ? `${word} · ${since(k.since, now)}` : word;
}

// ---- opening it

export type ChipTarget<T> = { open: T } | { menu: T[] } | null;

/** One run opens its overview, several a menu of them, none nothing. */
export const chipTarget = <T>(runs: readonly T[]): ChipTarget<T> => (!runs.length ? null : runs.length === 1 ? { open: runs[0] as T } : { menu: [...runs] });

/** The head's chips: „N laufen“ (every live run not waiting – its loop may be through) and „N wartet auf dich“. */
export function headChips<T extends { run: Pick<Run, "status"> }>(live: readonly T[]): { running: ChipTarget<T>; waiting: ChipTarget<T> } {
  const on = live.filter((x) => x.run.status !== "ended");
  return { running: chipTarget(on.filter((x) => x.run.status !== "waiting")), waiting: chipTarget(on.filter((x) => x.run.status === "waiting")) };
}

/** The ended run a halted track's story was left by: the track's newest ended run that had one of its issues. */
export function endedRunOf(runs: readonly Run[], slug: string, track: string, ns: readonly number[]): Run | null {
  const end = (r: Run) => Date.parse(r.endedAt ?? r.startedAt ?? "") || 0;
  return (
    runs
      .filter((r) => r.status === "ended" && r.slug === slug && (r.track?.id ?? "1") === track && r.issues.some((i) => ns.includes(i.n)))
      .sort((a, b) => end(b) - end(a))[0] ?? null
  );
}

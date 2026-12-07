/**
 * Versionen „Einrichten & Aktualisieren“ (Recto `sandcastle-versionen-2`, `-3`): per cell its next step with its
 * button, the plan strip in the head, the plan sheet (choose, one „Ausführen“, progress, failures with their log
 * while the rest goes on), the migrate preview. Every step runs on its machine as a detached job (gate `sandcastle`
 * upkeep ops and setup-clone, gate `tools` for lul-workr itself), so closing the view stops none; the plan's queued steps
 * start from here, and a confirmed plan is kept in the prefs and goes on when the view is back.
 * Nothing starts without the user's click.
 */
import { openExternal, sc, upkeepPulls } from "../api";
import { fill, h, icon } from "../dom";
import { ICON } from "../icons";
import { errorText, hooks, prefGet, prefSet, state } from "../state";
import type { Server, ToolState } from "../types";
import {
  buildPlan,
  type CellStep,
  cellStep,
  GROUPS,
  type JobKind,
  jobOutcome,
  lastLine,
  type MigratePreview,
  type MigratePullState,
  migratorOf,
  type PlanStep,
  planParts,
  progress,
  type RunState,
  type RunStep,
  startable,
  tilde,
  type UpkeepJob,
  type UpkeepMachine,
  type UpkeepProject,
} from "../upkeep";

/** what versions.ts lends: the lul-workr update of a machine and its tool state */
export interface Lender {
  update: (s: Server) => Promise<ToolState | undefined>;
  tool: (id: string) => ToolState | undefined;
}
let lend: Lender = { update: async () => undefined, tool: () => undefined };
export const lendUpdate = (l: Lender) => {
  lend = l;
};

// ── facts from the machines ──────────────────────────────────────────────────────────────────────

const answers = new Map<string, { projects: Map<string, UpkeepProject> } | { error: string }>();
const pulls = new Map<string, MigratePullState>();
let lastState = 0;
let lastPulls = 0;
let askedFor = "";
let pullsFor = "";
/** steps started from a cell (not the plan) and still followed */
const following = new Set<string>();
const asking = new Set<string>();

const busy = () =>
  following.size > 0 ||
  (run?.steps.some((r) => r.state === "running" || r.state === "todo") ?? false) ||
  [...answers.values()].some(
    (a) =>
      "projects" in a &&
      [...a.projects.values()].some((p) => Object.values(p.jobs).some((j) => j?.running)),
  );

/**
 * Each minute while shown, every 3 s while a step runs, at once for new rows; the forked projects' PRs each minute,
 * at once for new ones and when a migration finished.
 */
export function loadUpkeep(rows: { slug: string; mode: string | null }[], force = false): void {
  const now = Date.now();
  const slugs = rows.map((r) => r.slug);
  const forked = rows.filter((r) => r.mode === "forked").map((r) => r.slug);
  if (force || slugs.join() !== askedFor || now - lastState >= (busy() ? 3000 : 60_000)) {
    askedFor = slugs.join();
    lastState = now;
    for (const s of state.servers) if (s.online) loadMachine(s, slugs);
  }
  if (forked.length && (force || forked.join() !== pullsFor || now - lastPulls >= 60_000)) {
    pullsFor = forked.join();
    lastPulls = now;
    loadPulls(forked);
  }
}

async function loadMachine(s: Server, slugs: string[]): Promise<void> {
  if (asking.has(s.id)) return;
  asking.add(s.id);
  try {
    const list = await sc.upkeepState(s.id, slugs);
    const before = answers.get(s.id);
    answers.set(s.id, { projects: new Map(list.map((p) => [p.slug.toLowerCase(), p])) });
    // a clone or pull that finished changes the machine's project list (its scan): ask it anew
    if (
      before &&
      "projects" in before &&
      list.some((p) => finishedNow(before.projects.get(p.slug.toLowerCase()), p))
    ) {
      hooks.reloadProjects(s.id, true);
      if (
        list.some(
          (p) =>
            p.jobs.migrate &&
            !p.jobs.migrate.running &&
            before.projects.get(p.slug.toLowerCase())?.jobs.migrate?.running,
        )
      )
        lastPulls = 0;
    }
  } catch (err) {
    answers.set(s.id, {
      error: /Unbekannte Operation/.test(errorText(err))
        ? `Hollr auf ${s.label} zu alt für die Schritte`
        : errorText(err),
    });
  } finally {
    asking.delete(s.id);
  }
  advance();
  hooks.render();
}

const finishedNow = (a: UpkeepProject | undefined, b: UpkeepProject) =>
  (["clone", "pull", "migrate", "image"] as const).some(
    (k) => a?.jobs[k]?.running && !b.jobs[k]?.running,
  );

async function loadPulls(slugs: string[]): Promise<void> {
  try {
    const got = await upkeepPulls(slugs);
    for (const [slug, pr] of Object.entries(got)) pulls.set(slug.toLowerCase(), pr);
  } catch (err) {
    for (const slug of slugs) pulls.set(slug.toLowerCase(), { error: errorText(err) });
  }
  hooks.render();
}

// ── the model the view renders ───────────────────────────────────────────────────────────────────

export interface UpkeepView {
  machines: UpkeepMachine[];
  steps: Map<string, Map<string, CellStep>>;
  plan: PlanStep[];
  parts: string[];
  waiting: number;
}

let current: UpkeepView | null = null;
let rowNames: { slug: string; name: string }[] = [];
let latest: string | undefined;

/**
 * The steps of every cell and the plan, from the lanes versions.ts computed: `installed`/`behind` per machine,
 * `needsUpdate` = the machines whose lane offers „Aktualisieren“/„Installieren“.
 */
export function upkeepView(
  rows: { slug: string; name: string; mode: string | null }[],
  lanes: {
    server: Server;
    installed: string | null | undefined;
    behind: boolean;
    updating: boolean;
  }[],
  needsUpdate: Set<string>,
  newest: string | undefined,
): UpkeepView {
  rowNames = rows;
  latest = newest;
  const machines: UpkeepMachine[] = lanes.map((l) => {
    const a = answers.get(l.server.id);
    return {
      server: l.server,
      installed: l.installed,
      behind: l.behind,
      projects: a && "projects" in a ? a.projects : null,
      error: a && "error" in a ? a.error : undefined,
    };
  });
  const steps = new Map<string, Map<string, CellStep>>();
  let waiting = 0;
  for (const r of rows) {
    const k = r.slug.toLowerCase();
    const migrator = migratorOf(r.slug, machines);
    const pr = pulls.get(k);
    if (pr && !("error" in pr) && (pr.state === "open" || pr.state === "draft")) waiting++;
    for (const [i, m] of machines.entries()) {
      const map = steps.get(m.server.id) ?? new Map<string, CellStep>();
      map.set(k, cellStep(r.slug, m, migrator, pr, lanes[i]?.updating ?? false));
      steps.set(m.server.id, map);
    }
  }
  const plan = buildPlan({ machines, rows, steps, needsUpdate, latest: newest });
  current = { machines, steps, plan, parts: planParts(plan, waiting), waiting };
  return current;
}

export const migratePull = (slug: string) => pulls.get(slug.toLowerCase());

// ── starting steps ───────────────────────────────────────────────────────────────────────────────

const STEP_LABEL: Record<PlanStep["kind"], string> = {
  update: "Aktualisieren",
  migrate: "Umstellen",
  clone: "Einrichten",
  pull: "Pull",
  image: "Image bauen",
};

async function start(step: PlanStep): Promise<void> {
  const s = state.servers.find((x) => x.id === step.server);
  if (!s) throw new Error("Rechner unbekannt");
  const slug = step.slug ?? "";
  switch (step.kind) {
    case "update":
      if (!(await lend.update(s))) throw new Error("Aktualisierung nicht gestartet");
      return;
    case "clone":
      await sc.setupClone(s.id, slug);
      break;
    case "migrate":
      await sc.upkeepMigrate(s.id, slug);
      break;
    case "pull":
      await sc.upkeepPull(s.id, slug);
      break;
    case "image":
      await sc.upkeepImage(s.id, slug);
      break;
  }
  lastState = 0;
}

/** One cell's button: the step starts at once (the click is the confirmation), its cell follows the job. */
export async function startOne(step: PlanStep): Promise<void> {
  following.add(step.id);
  startErrors.delete(step.id);
  hooks.render();
  try {
    await start(step);
    const s = state.servers.find((x) => x.id === step.server);
    // „startet …“ until the machine reports the job itself
    if (s)
      await loadMachine(
        s,
        rowNames.map((r) => r.slug),
      );
  } catch (err) {
    // a step the machine refused stays on its cell with the reason and „Erneut“
    startErrors.set(step.id, errorText(err));
  } finally {
    following.delete(step.id);
    hooks.render();
  }
}

/** steps a machine refused to start (dirty checkout, gh missing …): id → its answer */
const startErrors = new Map<string, string>();

/** What the cells show beyond the machines' answers – part of the view's change signature. */
export const startedSig = () => JSON.stringify([[...following], [...startErrors]]);

export const isStarting = (id: string) => following.has(id);

/** The plan step of one cell (the same ids the plan uses). */
export function stepOf(server: string, slug: string, step: CellStep): PlanStep | undefined {
  const s = step.kind === "failed" ? step.retry : step;
  const id =
    s.kind === "migrate"
      ? `migrate:${slug.toLowerCase()}`
      : ["clone", "pull", "image"].includes(s.kind)
        ? `${s.kind}:${server}:${slug.toLowerCase()}`
        : null;
  return current?.plan.find((p) => p.id === id);
}

// ── the plan run ─────────────────────────────────────────────────────────────────────────────────

interface Run {
  at: number;
  steps: RunStep[];
}

const RUN_PREF = "versionsRun";
let run: Run | null = prefGet<Run>(RUN_PREF);
const starting = new Set<string>();

const saveRun = () => prefSet(RUN_PREF, run);

/** Takes the chosen steps and starts what may start; the rest follows as steps finish. */
function execute(plan: PlanStep[], chosen: Set<string>): void {
  run = {
    at: Date.now(),
    steps: plan.map((step) => ({ step, state: chosen.has(step.id) ? "todo" : "off" })),
  };
  saveRun();
  advance();
}

function jobOf(step: PlanStep): UpkeepJob | undefined {
  const a = answers.get(step.server);
  if (!a || !("projects" in a) || !step.slug) return undefined;
  return a.projects.get(step.slug.toLowerCase())?.jobs[step.kind as JobKind];
}

/** Brings each running step up to its job, then starts what `startable` allows. */
function advance(): void {
  if (!run) return;
  let changed = false;
  for (const r of run.steps) {
    if (r.state !== "running" || !r.startedAt || starting.has(r.step.id)) continue;
    if (r.step.kind === "update") {
      const t = lend.tool(r.step.server);
      if (!t) continue;
      if (t.running) {
        const note = lastLine(t.log) || "läuft …";
        if (note !== r.note) changed = true;
        r.note = note;
        continue;
      }
      Object.assign(
        r,
        t.exit
          ? {
              state: "failed",
              note: `Exit ${t.exit}${lastLine(t.log) ? ` · ${lastLine(t.log)}` : ""}`,
              log: t.log ?? "",
            }
          : { state: "done", note: `lul-workr ${t.version ?? ""} · doctor ✓` },
      );
      changed = true;
      continue;
    }
    const out = jobOutcome(jobOf(r.step), r.startedAt);
    if (!out) continue;
    const pr =
      r.step.kind === "migrate" && out.state === "done"
        ? out.note.match(/\/pull\/(\d+)/)?.[1]
        : undefined;
    if (pr) out.note = `PR #${pr} offen`;
    if (out.state !== r.state || out.note !== r.note) changed = true;
    Object.assign(r, out);
  }
  const { start: next, blocked } = startable(run.steps);
  for (const r of blocked) {
    r.state = "blocked";
    r.note = "übersprungen – der Schritt davor ist fehlgeschlagen";
    changed = true;
  }
  for (const r of next) {
    r.state = "running";
    r.startedAt = Date.now();
    r.note = "startet …";
    changed = true;
    starting.add(r.step.id);
    start(r.step)
      .catch((err) =>
        Object.assign(r, { state: "failed", note: errorText(err), log: errorText(err) }),
      )
      .finally(() => {
        starting.delete(r.step.id);
        saveRun();
        hooks.render();
      });
  }
  if (changed) {
    saveRun();
    renderSheet();
  }
}

/** The tools answer of a machine came (its update may have finished). */
export const toolsChanged = () => advance();

function endRun(): void {
  run = null;
  saveRun();
  closeSheet();
  hooks.render();
}

function retry(r: RunStep): void {
  if (!run) return;
  r.state = "todo";
  r.note = undefined;
  r.log = undefined;
  // what was skipped because of it gets its chance again
  for (const x of run.steps) if (x.state === "blocked") x.state = "todo";
  saveRun();
  advance();
  renderSheet();
}

// ── plan strip (head) ────────────────────────────────────────────────────────────────────────────

export function planStrip(v: UpkeepView): HTMLElement | null {
  if (run) {
    const p = progress(run.steps);
    const tone = p.failed ? "fail" : p.finished ? "done" : "run";
    const parts = [
      `${p.done} von ${p.total} fertig`,
      ...(p.running ? [`${p.running} laufen`] : []),
      ...(p.failed ? [`${p.failed} fehlgeschlagen`] : []),
    ];
    return strip(
      p.finished ? (p.failed ? "Plan fertig – mit Fehlern" : "Plan fertig") : "Plan läuft",
      parts,
      "Plan zeigen",
      tone,
    );
  }
  if (!v.parts.length) return null;
  const groups = new Set(v.plan.map((s) => s.kind)).size;
  const lead = !v.plan.length
    ? "Warten auf den Merge"
    : `${groups} ${groups === 1 ? "Schritt" : "Schritte"} bis alles aktuell`;
  return strip(lead, v.parts, v.plan.length ? "Plan ansehen" : null, "plan");
}

function strip(lead: string, parts: string[], button: string | null, tone: string): HTMLElement {
  return h(
    "div",
    { class: "vm-plan", "data-tone": tone, role: "region", "aria-label": "Plan" },
    h("b", { class: "vm-plan-lead" }, lead),
    h(
      "span",
      { class: "vm-plan-parts" },
      ...parts.map((t, i) =>
        h("span", { class: "vm-plan-part" }, h("span", { class: "vm-plan-n" }, i + 1), t),
      ),
    ),
    button
      ? h(
          "button",
          { class: "btn primary small vm-plan-btn", onclick: () => openSheet() },
          icon(ICON.arrowRight, "vm-ic"),
          button,
        )
      : null,
  );
}

// ── plan sheet ───────────────────────────────────────────────────────────────────────────────────

let sheetEl: HTMLElement | null = null;
let chosen = new Set<string>();
let chosenPlan: PlanStep[] = [];

/** An overlay that closes on a click beside its content and on Escape. */
function layer(cls: string, onClose?: () => void): { el: HTMLElement; close: () => void } {
  const close = () => {
    el.remove();
    document.removeEventListener("keydown", onKey);
    onClose?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
  };
  const el = h("div", {
    class: `overlay ${cls}`.trim(),
    onclick: (e: Event) => e.target === el && close(),
  });
  document.addEventListener("keydown", onKey);
  document.body.append(el);
  return { el, close };
}

export function openSheet(): void {
  if (!run) {
    chosenPlan = current?.plan ?? [];
    chosen = new Set(chosenPlan.map((s) => s.id));
  }
  closeSheet();
  const l = layer("vm-sheet-overlay", () => {
    sheetEl = null;
    closeSheetFn = null;
  });
  sheetEl = l.el;
  closeSheetFn = l.close;
  renderSheet();
}

let closeSheetFn: (() => void) | null = null;
const closeSheet = () => closeSheetFn?.();

const closeButton = () =>
  h(
    "button",
    { class: "btn ghost vm-x", "aria-label": "Schließen", onclick: closeSheet },
    icon(ICON.x, "vm-ic"),
  );

function check(on: boolean | "mixed", label: string, toggle: () => void): HTMLElement {
  return h(
    "button",
    {
      class: "vm-check",
      role: "checkbox",
      "aria-checked": String(on),
      "aria-label": label,
      onclick: toggle,
    },
    on === "mixed" ? icon(ICON.minus, "vm-ic") : on ? icon(ICON.check, "vm-ic") : null,
  );
}

const RUN_ICON: Record<RunState, [string, string]> = {
  todo: [ICON.clock, "wait"],
  running: [ICON.refresh, "run"],
  done: [ICON.check, "done"],
  failed: [ICON.x, "fail"],
  blocked: [ICON.minus, "fail"],
  off: [ICON.minus, "off"],
};

function stepRow(step: PlanStep, r?: RunStep): HTMLElement {
  const state = r?.state;
  const [ic, tone] = RUN_ICON[state ?? "todo"];
  const lead = r
    ? h(
        "span",
        { class: "vm-step-ic", "data-tone": tone },
        icon(ic, `vm-ic${state === "running" ? " vm-spin" : ""}`),
      )
    : check(chosen.has(step.id), step.title, () => {
        chosen.has(step.id) ? chosen.delete(step.id) : chosen.add(step.id);
        renderSheet();
      });
  const note = r ? (state === "todo" ? "wartet" : (r.note ?? "")) : step.detail;
  const preview =
    !r && step.kind === "migrate" && step.slug
      ? h("button", { class: "btn ghost small", onclick: () => openPreview(step) }, "Vorschau")
      : null;
  const failed = state === "failed" || state === "blocked";
  return h(
    "li",
    { class: "vm-step", "data-state": state ?? (chosen.has(step.id) ? "on" : "off") },
    h(
      "span",
      { class: "vm-step-row" },
      lead,
      h(
        "span",
        { class: "vm-step-text" },
        h("span", { class: "vm-step-title" }, step.title),
        note ? h("span", { class: "vm-step-note", title: note }, note) : null,
      ),
      preview,
    ),
    failed && r?.log
      ? h("pre", { class: "vm-step-log" }, r.log.trim().split("\n").slice(-12).join("\n"))
      : null,
    state === "failed" && r
      ? h(
          "span",
          { class: "vm-step-actions" },
          h(
            "button",
            { class: "btn small", onclick: () => retry(r) },
            icon(ICON.refresh, "vm-ic"),
            "Erneut versuchen",
          ),
        )
      : null,
  );
}

function renderSheet(): void {
  if (!sheetEl) return;
  const steps = run
    ? run.steps.filter((r) => r.state !== "off")
    : chosenPlan.map((step) => ({ step }) as { step: PlanStep; state?: undefined });
  const groups = GROUPS.map((g) => {
    const list = steps.filter((x) => x.step.kind === g.kind);
    if (!list.length) return null;
    const on = list.filter((x) => chosen.has(x.step.id)).length;
    const all: boolean | "mixed" = on === list.length ? true : on ? "mixed" : false;
    return h(
      "section",
      { class: "vm-group" },
      h(
        "header",
        { class: "vm-group-head" },
        run
          ? null
          : check(all, g.title, () => {
              for (const x of list) all === true ? chosen.delete(x.step.id) : chosen.add(x.step.id);
              renderSheet();
            }),
        h(
          "span",
          { class: "vm-group-text" },
          h("span", {}, h("b", {}, g.title), " ", h("span", { class: "vm-count" }, list.length)),
          h("span", { class: "vm-step-note" }, g.sub),
        ),
      ),
      h(
        "ul",
        { class: "vm-steps" },
        ...list.map((x) => stepRow(x.step, "state" in x && x.state ? (x as RunStep) : undefined)),
      ),
    );
  });
  const p = run ? progress(run.steps) : null;
  const pct = p?.total ? Math.round((p.done / p.total) * 100) : 0;
  const title = run
    ? p?.finished
      ? p.failed
        ? `Plan fertig · ${p.failed} Fehler`
        : "Plan fertig"
      : p?.failed
        ? `Plan läuft · ${p.failed} Fehler`
        : "Plan läuft"
    : `Plan: alles auf ${latest ?? "die neueste Version"}`;
  const sub = run
    ? `Gestartet ${new Date(run.at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} · ${p?.total} Schritte`
    : "Schritte eines Rechners laufen nacheinander (höchstens 2 gleichzeitig), verschiedene Rechner parallel.";
  const foot = run
    ? [
        h(
          "span",
          { class: "vm-sheet-note" },
          p?.finished
            ? "Fertig. Fehlgeschlagene Schritte bleiben hier, bis du den Plan schließt."
            : "Läuft auf den Rechnern weiter, auch wenn du die Ansicht schließt.",
        ),
        p?.finished
          ? h("button", { class: "btn small", onclick: endRun }, "Plan schließen")
          : h("button", { class: "btn small", onclick: closeSheet }, "Schließen"),
      ]
    : [
        h(
          "span",
          { class: "vm-sheet-note" },
          `${chosen.size} von ${chosenPlan.length} Schritten gewählt · kein Ordner wird gelöscht`,
        ),
        h("button", { class: "btn ghost small", onclick: closeSheet }, "Abbrechen"),
        h(
          "button",
          {
            class: "btn primary small",
            disabled: !chosen.size,
            onclick: () => {
              // confirmed: the sheet closes, the cells and the plan strip show what runs
              execute(chosenPlan, chosen);
              closeSheet();
              hooks.render();
            },
          },
          icon(ICON.play, "vm-ic"),
          `${chosen.size} ${chosen.size === 1 ? "Schritt" : "Schritte"} ausführen`,
        ),
      ];
  fill(
    sheetEl,
    h(
      "aside",
      { class: "vm-sheet", role: "dialog", "aria-modal": "true", "aria-label": title },
      h(
        "header",
        { class: "vm-sheet-head" },
        h(
          "span",
          { class: "vm-sheet-title" },
          h("b", {}, title),
          h("span", { class: "vm-step-note" }, sub),
        ),
        closeButton(),
      ),
      p
        ? h(
            "div",
            { class: "vm-progress" },
            h(
              "span",
              {},
              h("b", {}, `${p.done} von ${p.total} fertig`),
              ` ${p.running} laufen`,
              p.failed ? h("span", { class: "vm-fail" }, ` · ${p.failed} fehlgeschlagen`) : null,
            ),
            h(
              "span",
              {
                class: "vm-meter",
                role: "progressbar",
                "aria-valuenow": pct,
                "aria-valuemin": 0,
                "aria-valuemax": 100,
              },
              h("span", { style: `width: ${pct}%` }),
            ),
          )
        : null,
      h(
        "div",
        { class: "vm-sheet-body" },
        ...(groups.some(Boolean) ? groups : [h("p", { class: "vm-step-note" }, "Nichts zu tun.")]),
      ),
      h("footer", { class: "vm-sheet-foot" }, ...foot),
    ),
  );
}

// ── migrate preview ──────────────────────────────────────────────────────────────────────────────

export async function openPreview(step: PlanStep): Promise<void> {
  const s = state.servers.find((x) => x.id === step.server);
  if (!s || !step.slug) return;
  const { el: overlay, close } = layer("vm-preview-overlay");
  const body = h(
    "div",
    { class: "vm-preview-body" },
    h(
      "p",
      { class: "vm-step-note vm-preview-wait" },
      icon(ICON.refresh, "vm-ic vm-spin"),
      ` lul-workr project migrate auf ${s.label} …`,
    ),
  );
  const dialog = h(
    "div",
    {
      class: "vm-preview",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": `${step.title} umstellen – Vorschau`,
    },
    h(
      "header",
      { class: "vm-sheet-head" },
      h(
        "span",
        { class: "vm-sheet-title" },
        h("b", {}, `${step.title} aufs Bundle umstellen · Vorschau`),
        h(
          "span",
          { class: "vm-step-note" },
          `lul-workr project migrate auf ${s.label} · noch nichts geschrieben`,
        ),
      ),
      h(
        "button",
        { class: "btn ghost vm-x", "aria-label": "Schließen", onclick: () => close() },
        icon(ICON.x, "vm-ic"),
      ),
    ),
    body,
  );
  overlay.append(dialog);
  let pv: MigratePreview;
  try {
    pv = await sc.upkeepPreview(s.id, step.slug);
  } catch (err) {
    fill(body, h("p", { class: "vm-preview-error" }, icon(ICON.x, "vm-ic"), ` ${errorText(err)}`));
    return;
  }
  const sub = dialog.querySelector(".vm-sheet-title .vm-step-note");
  if (sub)
    sub.textContent = `lul-workr project migrate auf ${s.label} · Stand ${pv.base.branch ?? "?"} @ ${pv.base.sha}${pv.base.dirty ? " mit lokalen Änderungen" : ""} · noch nichts geschrieben`;
  let selected = pv.files.find((f) => f.diff)?.path ?? "";
  const diffEl = h("section", { class: "vm-diff" });
  const listEl = h("ul", { class: "vm-files" });
  const MARK = { add: "+", change: "~", remove: "−" } as const;
  const show = () => {
    const f = pv.files.find((x) => x.path === selected);
    fill(
      listEl,
      ...pv.files.map((x) =>
        h(
          "li",
          {},
          h(
            "button",
            {
              class: "vm-file",
              "data-kind": x.kind,
              "aria-current": x.path === selected ? "true" : undefined,
              disabled: !x.diff,
              onclick: () => {
                selected = x.path;
                show();
              },
            },
            h("span", { class: "vm-file-mark" }, MARK[x.kind]),
            h("span", { class: "vm-file-path" }, x.path),
            h(
              "span",
              { class: "vm-step-note" },
              x.kind === "remove"
                ? "entfällt"
                : x.kind === "add"
                  ? "neu"
                  : `+${x.added} −${x.removed}`,
            ),
          ),
        ),
      ),
    );
    fill(
      diffEl,
      h(
        "div",
        { class: "vm-diff-head" },
        h("b", {}, f?.path ?? ""),
        f
          ? h(
              "span",
              { class: "vm-step-note" },
              `+${f.added} −${f.removed}${f.whitespace ? " · Leerraum ignoriert" : ""}`,
            )
          : null,
      ),
      h(
        "pre",
        { class: "vm-diff-body" },
        ...(f?.diff ?? "").split("\n").map((l) =>
          h(
            "span",
            {
              "data-line": l.startsWith("@@") ? "@" : l[0] === "+" ? "+" : l[0] === "-" ? "-" : " ",
            },
            `${l}\n`,
          ),
        ),
      ),
      pv.mapped.length
        ? h("p", { class: "vm-mapped" }, h("b", {}, "Abgebildet: "), pv.mapped.join(" · "))
        : null,
    );
  };
  show();
  const counts = (k: string) => pv.files.filter((f) => f.kind === k).length;
  fill(
    body,
    h(
      "div",
      { class: "vm-preview-main" },
      h(
        "aside",
        { class: "vm-preview-side" },
        h(
          "span",
          { class: "vm-step-note" },
          `${pv.files.length} Dateien · ${counts("change")} geändert, ${counts("add")} neu, ${counts("remove")} entfallen`,
        ),
        listEl,
        pv.unmapped.length
          ? h(
              "section",
              { class: "vm-manual" },
              h("b", {}, icon(ICON.alert, "vm-ic"), "Von Hand prüfen (im PR)"),
              h("ul", {}, ...pv.unmapped.map((t) => h("li", {}, t))),
            )
          : null,
      ),
      diffEl,
    ),
    h(
      "footer",
      { class: "vm-sheet-foot" },
      h(
        "span",
        { class: "vm-sheet-note" },
        `Auf ${s.label}: eigener Arbeitsordner, Branch ${pv.branch} von origin/${pv.base.defaultBranch}, Commit, Push, PR gegen ${pv.base.defaultBranch}. ${pv.base.defaultBranch} bleibt unberührt – die anderen Rechner warten auf den PR und holen ihn nach dem Merge mit „Pull“.`,
      ),
      h("button", { class: "btn ghost small", onclick: () => close() }, "Abbrechen"),
      h(
        "button",
        {
          class: "btn primary small",
          onclick: () => {
            close();
            startOne(step);
          },
        },
        icon(ICON.gitMerge, "vm-ic"),
        "Branch anlegen & PR öffnen",
      ),
    ),
  );
}

// ── a cell ───────────────────────────────────────────────────────────────────────────────────────

const RUNNING: Record<JobKind | "update", string> = {
  clone: "klont …",
  migrate: "stellt um …",
  pull: "zieht …",
  image: "baut Image …",
  update: "wartet aufs Update",
};
const FAILED: Record<JobKind, string> = {
  clone: "Einrichten fehlgeschlagen",
  migrate: "Umstellen fehlgeschlagen",
  pull: "Pull fehlgeschlagen",
  image: "Image fehlgeschlagen",
};

function logModal(title: string, log: string, retryStep: PlanStep | undefined): void {
  const { el: overlay, close } = layer("");
  overlay.append(
    h(
      "div",
      { class: "modal vm-log-modal", role: "dialog", "aria-modal": "true", "aria-label": title },
      h(
        "header",
        { class: "vm-sheet-head" },
        h("b", {}, title),
        h(
          "button",
          { class: "btn ghost vm-x", "aria-label": "Schließen", onclick: () => close() },
          icon(ICON.x, "vm-ic"),
        ),
      ),
      h("pre", { class: "vm-step-log" }, log.trim() || "(kein Log)"),
      retryStep
        ? h(
            "div",
            { class: "btn-row end" },
            h(
              "button",
              {
                class: "btn small",
                onclick: () => {
                  close();
                  startOne(retryStep);
                },
              },
              icon(ICON.refresh, "vm-ic"),
              "Erneut versuchen",
            ),
          )
        : null,
    ),
  );
}

function findingsModal(name: string, path: string, problems: string[]): void {
  const { el: overlay, close } = layer("");
  overlay.append(
    h(
      "div",
      {
        class: "modal vm-log-modal",
        role: "dialog",
        "aria-modal": "true",
        "aria-label": `${name}: Befunde`,
      },
      h(
        "header",
        { class: "vm-sheet-head" },
        h("b", {}, `${name}: lul-workr project check`),
        h(
          "button",
          { class: "btn ghost vm-x", "aria-label": "Schließen", onclick: () => close() },
          icon(ICON.x, "vm-ic"),
        ),
      ),
      h("ul", { class: "vm-findings" }, ...problems.map((p) => h("li", {}, p))),
      h("p", { class: "vm-step-note" }, "Prüfen und beheben auf dem Rechner:"),
      h(
        "pre",
        { class: "vm-step-log" },
        `lul-workr project check --dir ${tilde(path)}${problems.some((p) => /Dockerfile|Prompt|configVersion|engine/.test(p)) ? `\nlul-workr project migrate --out /tmp/vorschlag --dir ${tilde(path)}` : ""}`,
      ),
    ),
  );
}

function small(
  label: string,
  ic: string,
  onclick: () => void,
  variant = "",
  disabled = false,
): HTMLElement {
  return h(
    "button",
    { class: `btn small vm-step-btn ${variant}`.trim(), onclick, disabled },
    icon(ic, "vm-ic"),
    label,
  );
}

const pill = (s: string, text: string, ic: string | null, title?: string) =>
  h("span", { class: "vm-pill", "data-state": s, title }, ic ? icon(ic, "vm-ic") : null, text);

/**
 * The cell's next step: its pill, its button, a dim second line. null: the old pill alone (offline, a machine
 * without the upkeep ops, ohne Bereich, nothing to do – versions.ts draws those).
 */
export function stepCell(
  name: string,
  server: Server,
  slug: string,
  step: CellStep,
  path: string | undefined,
): HTMLElement | null {
  const plan = stepOf(server.id, slug, step);
  const starting = plan ? isStarting(plan.id) : false;
  const go = () => plan && startOne(plan);
  const parts = (main: HTMLElement, button: HTMLElement | null, sub?: string, subTitle?: string) =>
    h(
      "div",
      { class: "vm-step-cell" },
      h("span", { class: "vm-step-line" }, main, button),
      sub ? h("span", { class: "vm-step-sub", title: subTitle ?? sub }, sub) : null,
    );
  // the click is confirmed: the cell says so at once, until the machine's job reports itself
  const refused = plan ? startErrors.get(plan.id) : undefined;
  if (refused && plan && !starting)
    return parts(
      pill("fail", `${STEP_LABEL[plan.kind]} nicht gestartet`, ICON.x, refused),
      small("Erneut", ICON.refresh, go),
      refused,
    );
  if (starting && plan)
    return parts(
      pill("running", "startet …", ICON.refresh),
      null,
      `${STEP_LABEL[plan.kind]} auf ${server.label}`,
    );
  switch (step.kind) {
    case "clone":
      return parts(
        pill("absent", "nicht ausgecheckt", null),
        small("Einrichten", ICON.arrowDown, go, "", starting || !plan),
        `→ ${tilde(step.path)}`,
        `git clone nach ${step.path}, dann project check`,
      );
    case "migrate":
      return parts(
        pill("forked", "abgezweigt", ICON.gitFork),
        plan ? small("Umstellen", ICON.arrowRight, () => openPreview(plan), "", starting) : null,
        "ein PR für alle Rechner",
      );
    case "migrate-elsewhere":
      return parts(pill("forked", "abgezweigt", ICON.gitFork), null, `Umstellen über ${step.on}`);
    case "wait-pr":
      return parts(
        h(
          "button",
          {
            class: "vm-pill vm-pill-link",
            "data-state": "pr",
            title: step.pr.url,
            onclick: () => openExternal(step.pr.url),
          },
          icon(ICON.gitMerge, "vm-ic"),
          `wartet auf PR #${step.pr.number}`,
        ),
        null,
        step.pr.state === "draft"
          ? "Entwurf · auf GitHub freigeben und mergen, danach hier Pull"
          : "auf GitHub mergen · danach hier Pull",
        "Der PR stellt das Projekt für alle Rechner um. Nach dem Merge zeigt jede Zelle „Pull“ (git pull --ff-only).",
      );
    case "pull":
      return parts(
        pill("forked", "abgezweigt", ICON.gitFork),
        small("Pull", ICON.arrowDown, go, "", starting || !plan),
        `PR #${step.pr.number} gemergt · git pull --ff-only`,
      );
    case "pull-blocked":
      return parts(
        pill("forked", "abgezweigt", ICON.gitFork),
        null,
        `PR #${step.pr.number} gemergt · ${step.reason}`,
        "Pull nur auf einem sauberen Checkout des Hauptbranchs – auf dem Rechner selbst lösen",
      );
    case "image":
      return parts(
        pill("warn", "Image fehlt", ICON.alert, step.reason),
        small("Image bauen", ICON.wrench, go, "", starting || !plan),
        step.reason,
      );
    case "fix":
      return parts(
        pill(
          "warn",
          step.problems.length === 1 ? "1 Problem" : `${step.problems.length} Probleme`,
          ICON.alert,
        ),
        small("Befunde", ICON.list, () => findingsModal(name, path ?? "", step.problems), "ghost"),
        step.problems[0],
      );
    case "running":
      return parts(
        pill("running", step.on ? `stellt um auf ${step.on} …` : RUNNING[step.job], ICON.refresh),
        null,
        step.line || "startet …",
      );
    case "failed":
      // the failure stays on the cell: its pill opens the whole output, the button retries
      return parts(
        h(
          "button",
          {
            class: "vm-pill vm-pill-link",
            "data-state": "fail",
            title: "Ausgabe zeigen",
            onclick: () =>
              logModal(`${name}: ${FAILED[step.job]} (Exit ${step.exit})`, step.log, plan),
          },
          icon(ICON.x, "vm-ic"),
          FAILED[step.job],
        ),
        plan ? small("Erneut", ICON.refresh, go) : null,
        `Exit ${step.exit}${lastLine(step.log) ? ` · ${lastLine(step.log)}` : ""}`,
        step.log,
      );
    case "update":
      return step.reason === "newer"
        ? null
        : parts(
            pill(
              "unmet",
              step.reason === "missing" ? "lul-workr fehlt" : "Bereich nicht erfüllt",
              ICON.x,
            ),
            null,
            "kommt mit dem Rechner-Update",
          );
    default:
      return null;
  }
}

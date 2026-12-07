/**
 * Versionen (Recto `sandcastle-versionen`, `-2`, `-3`): per machine a lane like the Laufplan's – its lul-workr, what it
 * needs (aktuell / Update / Update nötig / läuft / fehlgeschlagen / keine Antwort / offline) and its one action
 * („Aktualisieren“ = gate `tools` `run lul-workr` on that machine, like the Werkzeuge screen) – and per project its
 * next step with its button (views/upkeep.ts: Einrichten, Umstellen, Pull, Image bauen …), beside a column of the
 * projects with their range or migration PR. The head carries the plan to all current („Plan ansehen“), or at a
 * glance which machine needs what. Narrow: one card per machine, its projects as rows.
 * Rebuilt only when what it shows changed; the legend is folded („Zustände erklärt“).
 */
import { tools } from "../api";
import { fill, h, icon } from "../dom";
import { ICON } from "../icons";
import { errorText, hooks, state, toast } from "../state";
import type { Project, Server, ToolState } from "../types";
import type { CellStep } from "../upkeep";
import { lendUpdate, loadUpkeep, migratePull, planStrip, startedSig, stepCell, toolsChanged, upkeepView } from "./upkeep";
import {
  type AttentionKind,
  attention,
  type CellState,
  cellLabel,
  cellState,
  type MachineState,
  type MachineVersions,
  machineState,
  newer,
  rangeMeaning,
  summary,
  type VersionRow,
  versionRows,
} from "../versions";

const CELL_ICON: Record<CellState, string | null> = {
  ok: ICON.check,
  update: ICON.arrowUp,
  unmet: ICON.x,
  forked: ICON.gitFork,
  none: ICON.minus,
  absent: null,
  offline: ICON.wifiOff,
  unknown: ICON.circleHelp,
};

/** attention kind → the pill look it borrows, and its icon */
const ATTENTION: Record<Exclude<AttentionKind, "ok">, [string, string]> = {
  unmet: ["unmet", ICON.x],
  failed: ["unmet", ICON.circleX],
  running: ["running", ICON.refresh],
  update: ["update", ICON.arrowUp],
  missing: ["unknown", ICON.arrowDown],
  silent: ["unknown", ICON.circleHelp],
  offline: ["offline", ICON.wifiOff],
};

const MACHINE_LABEL: Record<MachineState, string> = {
  current: "aktuell",
  update: "Update",
  needed: "Update nötig",
  missing: "nicht installiert",
  running: "läuft …",
  failed: "Fehler",
  silent: "keine Antwort",
  offline: "offline",
  unknown: "…",
};

const LEGEND: [CellState, string, string][] = [
  ["ok", "Version", "die installierte Version; sie erfüllt den Bereich des Projekts (^1.1 = ab 1.1.0, unter 2.0.0)"],
  ["update", "Update", "erfüllt den Bereich, eine neuere Version ist da"],
  ["unmet", "nicht erfüllt", "Bereich nicht erfüllt – Rechner aktualisieren"],
  ["forked", "abgezweigt", "eigene Schleife, noch nicht auf dem Bundle"],
  ["none", "ohne Bereich", "kein lulWorkr in .lul-workr.json"],
  ["absent", "nicht ausgecheckt", "Projekt liegt nicht auf dem Rechner"],
  ["unknown", "unbekannt", "Hollr dort zu alt oder keine Antwort"],
  ["offline", "offline", "Rechner offline"],
];

/** server id → lul-workr in its gate `tools`, or why that didn't answer */
const toolStates = new Map<string, ToolState | { error: string }>();
/** machines whose update runs (started here or seen running) and is still waited for */
const updating = new Set<string>();
let lastTools = 0;

let root: HTMLElement | null = null;
let headEl: HTMLElement;
let gridEl: HTMLElement;
let legendEl: HTMLElement;
let planEl: HTMLElement;
let statusEl: HTMLElement;
let sig = "";

export function versionsView(): HTMLElement {
  if (root) return root;
  lendUpdate({ update, tool });
  headEl = h("header", { class: "vm-head" });
  planEl = h("div", { class: "vm-plan-host" });
  gridEl = h("div", { class: "vm-grid" });
  statusEl = h("span", { class: "sr", role: "status" });
  // kept across re-renders: an open legend stays open
  legendEl = h(
    "details",
    { class: "vm-legend" },
    h("summary", { class: "vm-legend-toggle" }, icon(ICON.chevRight, "vm-ic vm-chev"), "Zustände erklärt"),
    h(
      "ul",
      { class: "vm-legend-list", "aria-label": "Zustände" },
      ...LEGEND.map(([s, label, text]) => h("li", {}, pill(s, label), h("span", { class: "vm-legend-text" }, text))),
    ),
  );
  root = h(
    "div",
    { class: "vm-page" },
    headEl,
    planEl,
    gridEl,
    statusEl,
  );
  return root;
}

const tool = (id: string) => {
  const t = toolStates.get(id);
  return t && "name" in t ? t : undefined;
};

function machineOf(s: Server): MachineVersions {
  const t = tool(s.id);
  return {
    server: s,
    // the tools answer is the fresher one (asked right after an update); status caches the version for minutes
    installed: t ? (t.version ?? null) : state.statuses.get(s.id)?.machine.lulWorkr,
    latest: t?.latest,
    error: s.online ? (state.statusErrors.get(s.id) ?? null) : null,
  };
}

function machines(): MachineVersions[] {
  return [...state.servers]
    .sort((a, b) => Number(b.online) - Number(a.online) || Number(b.self) - Number(a.self) || a.label.localeCompare(b.label, "de"))
    .map(machineOf);
}

/**
 * Asks the online machines' gate `tools`: each minute while shown, every 3 s while an update runs, and at once for
 * a machine not asked yet.
 */
export function loadVersionTools(force = false): void {
  const now = Date.now();
  const due = force || now - lastTools >= (updating.size ? 3000 : 60_000);
  if (due) lastTools = now;
  for (const s of state.servers) if (s.online && (due || !toolStates.has(s.id))) loadTools(s);
  loadUpkeep(versionRows(state.machineProjects), force);
}

const asking = new Set<string>();

async function loadTools(s: Server): Promise<void> {
  if (asking.has(s.id)) return;
  asking.add(s.id);
  try {
    const t = (await tools.list(s.id)).find((x) => x.name === "lul-workr");
    if (!t) throw new Error("Werkzeug lul-workr unbekannt (Hollr zu alt)");
    toolStates.set(s.id, t);
    // an update started elsewhere (Werkzeuge, another device) is followed like one started here
    if (t.running) updating.add(s.id);
    else if (updating.has(s.id)) finished(s, t);
    toolsChanged();
  } catch (err) {
    toolStates.set(s.id, { error: errorText(err) });
  } finally {
    asking.delete(s.id);
  }
  hooks.render();
}

const lastLine = (log?: string) => log?.trim().split("\n").pop() ?? "";

function finished(s: Server, t: ToolState): void {
  updating.delete(s.id);
  if (t.exit) {
    const last = lastLine(t.log);
    toast(`lul-workr auf ${s.label}: Aktualisierung fehlgeschlagen (Exit ${t.exit})${last ? ` – ${last}` : ""}`);
  } else toast(`lul-workr auf ${s.label} ist jetzt ${t.version ?? "aktualisiert"}.`, "info");
  statusEl.textContent = "";
  // the ranges are checked against the installed version: the machine's projects and status anew
  hooks.reloadProjects(s.id);
  hooks.reloadStatus();
}

/** Starts the machine's lul-workr update; undefined = not started (the toast says why). */
async function update(s: Server): Promise<ToolState | undefined> {
  updating.add(s.id);
  statusEl.textContent = `Aktualisierung von lul-workr auf ${s.label} läuft …`;
  hooks.render();
  try {
    const t = (await tools.updateLulWorkr(s.id)).find((x) => x.name === "lul-workr");
    if (t) toolStates.set(s.id, t);
    lastTools = Date.now();
    return t;
  } catch (err) {
    updating.delete(s.id);
    statusEl.textContent = "";
    toast(`lul-workr auf ${s.label}: ${errorText(err)}`);
    return undefined;
  } finally {
    hooks.render();
  }
}

function pill(s: string, text: string, ic: string | null = CELL_ICON[s as CellState] ?? null, title?: string): HTMLElement {
  return h("span", { class: "vm-pill", "data-state": s, title }, ic ? icon(ic, "vm-ic") : null, text);
}

interface Lane {
  m: MachineVersions;
  state: MachineState;
  cells: CellState[];
}

/** `stepsError`: why the machine offers no steps at all (an older Hollr without the upkeep ops, no answer) */
function laneHead(l: Lane, stepsError?: string): HTMLElement {
  const s = l.m.server;
  const host = state.statuses.get(s.id)?.machine.host;
  // why the newest release is unknown (gh missing, an older Hollr without gate `tools` for plugins …)
  const asked = toolStates.get(s.id);
  const unknownLatest = asked && "error" in asked ? `Neueste Version unbekannt: ${asked.error}` : tool(s.id)?.latestError;
  const { installed, latest } = l.m;
  const version =
    l.state === "offline" || (l.state === "silent" && !installed)
      ? [h("span", {}, "Version unbekannt")]
      : installed === null
        ? [h("span", {}, "lul-workr fehlt")]
        : installed === undefined
          ? [h("span", {}, "lul-workr …")]
          : [
              h("span", {}, "lul-workr"),
              h("b", { class: "vm-num" }, installed),
              newer(latest, installed) ? h("span", { class: "vm-new" }, icon(ICON.arrowRight, "vm-ic"), latest) : null,
            ];
  return h(
    "header",
    { class: "vm-lane-head" },
    h(
      "span",
      { class: "vm-lane-row" },
      h("span", { class: "vm-dot", "aria-hidden": "true" }),
      h("b", { class: "vm-lane-name", title: host && host !== s.label ? `${s.label} · ${host}` : host }, s.label),
      h("span", { class: "vm-lane-state" }, MACHINE_LABEL[l.state]),
    ),
    h("span", { class: "vm-version", title: unknownLatest }, ...version),
    stepsError ? h("span", { class: "vm-step-sub vm-lane-note", title: stepsError }, `Keine Schritte: ${stepsError}`) : null,
  );
}

function laneFoot(l: Lane): HTMLElement | null {
  const s = l.m.server;
  const t = tool(s.id);
  const label = `lul-workr auf ${s.label} aktualisieren`;
  const latest = l.m.latest;
  switch (l.state) {
    case "offline":
      return null;
    case "silent":
      return h("footer", { class: "vm-lane-foot" }, h("button", { class: "btn small vm-wide", onclick: () => hooks.refresh() }, icon(ICON.refresh, "vm-ic"), "Erneut abfragen"));
    case "running":
      return h(
        "footer",
        { class: "vm-lane-foot" },
        h(
          "div",
          { class: "vm-run" },
          h("span", { class: "vm-run-title" }, icon(ICON.refresh, "vm-ic vm-spin"), latest ? `Aktualisiert auf ${latest} …` : "Aktualisiert …"),
          h("span", { class: "vm-bar", role: "progressbar", "aria-label": `Aktualisierung auf ${s.label} läuft` }),
          h("span", { class: "vm-log" }, lastLine(t?.log) || "startet …"),
        ),
      );
    case "failed":
      return h(
        "footer",
        { class: "vm-lane-foot" },
        h(
          "div",
          { class: "vm-run" },
          h("span", { class: "vm-fail-title" }, icon(ICON.x, "vm-ic"), `Fehlgeschlagen · Exit ${t?.exit}`),
          lastLine(t?.log) ? h("span", { class: "vm-log wrap", title: t?.log }, lastLine(t?.log)) : null,
          h("button", { class: "btn small vm-wide", "aria-label": label, onclick: () => update(s) }, icon(ICON.refresh, "vm-ic"), "Erneut versuchen"),
        ),
      );
    case "update":
    case "needed":
    case "missing":
      return h(
        "footer",
        { class: "vm-lane-foot" },
        h(
          "button",
          { class: "btn primary small vm-wide", "aria-label": label, onclick: () => update(s) },
          icon(l.state === "missing" ? ICON.arrowDown : ICON.arrowUp, "vm-ic"),
          l.state === "missing" ? "Installieren" : "Aktualisieren",
        ),
      );
    default:
      return h(
        "footer",
        { class: "vm-lane-foot" },
        h("button", { class: "btn ghost small", "aria-label": label, onclick: () => update(s) }, icon(ICON.refresh, "vm-ic"), "Aktualisieren"),
      );
  }
}

/** `why`: the project's own reason there is no step to offer (it didn't answer, its PR state is loading) */
function cell(r: VersionRow, l: Lane, i: number, p: Project | undefined, step: CellStep | undefined, why: string | null): HTMLElement {
  const s = l.cells[i] ?? "unknown";
  const next = step ? stepCell(r.name, l.m.server, r.slug, step, p?.root) : null;
  if (next && step) return h("div", { class: "vm-cell", "data-state": s, "data-step": step.kind }, h("span", { class: "vm-cell-name" }, r.name), next);
  const range = p?.lulWorkr?.required ?? "";
  const meaning = range ? rangeMeaning(range) : null;
  const title =
    s === "forked"
      ? "Eigene Schleife – umstellen mit lul-workr project migrate"
      : s === "unknown"
        ? (l.m.error ?? "Hollr auf diesem Rechner kennt den lulWorkr-Bereich nicht (zu alt)")
        : (s === "ok" || s === "update" || s === "unmet") && range
          ? `Installiert: lul-workr ${l.m.installed ?? "keins"} · das Projekt verlangt ${range}${meaning ? ` (${meaning})` : ""}`
          : undefined;
  const badge = pill(s, cellLabel(s, p, l.m), CELL_ICON[s], title);
  return h(
    "div",
    { class: "vm-cell", "data-state": s, "data-step": why ? "unknown" : undefined },
    h("span", { class: "vm-cell-name" }, r.name),
    why
      ? h("div", { class: "vm-step-cell" }, h("span", { class: "vm-step-line" }, badge), h("span", { class: "vm-step-sub", title: why }, why))
      : badge,
  );
}

/** „PR #57 offen“ once the migration PR exists, „PR #57 gemergt · Pull ausstehend“ until every checkout pulled it. */
function forkedHint(slug: string): string {
  const pr = migratePull(slug);
  if (!pr || "error" in pr || pr.state === "closed") return "abgezweigt · noch kein PR";
  return pr.state === "merged" ? `PR #${pr.number} gemergt · Pull ausstehend` : `PR #${pr.number} offen`;
}

function projectRow(r: VersionRow): HTMLElement {
  const meaning = r.range ? rangeMeaning(r.range) : null;
  return h(
    "div",
    { class: "vm-prow" },
    h("b", { class: "vm-prow-name" }, r.name),
    r.mode === "forked"
      ? h("span", { class: "vm-prow-hint" }, forkedHint(r.slug))
      : r.mode === "bundle"
        ? h(
            "span",
            { class: "vm-prow-hint", title: meaning ? `lul-workr ${meaning}` : undefined },
            "Bundle · verlangt ",
            h("code", {}, r.range ?? ""),
          )
        : r.mode === "none"
          ? h("span", { class: "vm-prow-hint" }, "ohne Schleife, ohne Bereich")
          : null,
  );
}

export function renderVersions(): void {
  if (!root) return;
  const ms = machines();
  const rows = versionRows(state.machineProjects);
  const projectOn = (server: string, slug: string) => state.machineProjects.get(server)?.find((p) => p.slug === slug && !p.error);
  const lanes: Lane[] = ms.map((m) => {
    const cells = rows.map((r) => cellState(projectOn(m.server.id, r.slug), m));
    const t = tool(m.server.id);
    return { m, cells, state: machineState(m, cells, updating.has(m.server.id) || !!t?.running, t?.exit) };
  });
  const loading = !rows.length && ms.some((m) => m.server.online && !state.machineProjects.has(m.server.id) && !m.error);
  const latest = ms.reduce<string | undefined>((a, m) => (newer(m.latest, a) || !a ? (m.latest ?? a) : a), undefined);
  const up = upkeepView(
    rows,
    lanes.map((l) => ({ server: l.m.server, installed: l.m.installed, behind: newer(l.m.latest, l.m.installed), updating: l.state === "running" })),
    new Set(lanes.filter((l) => l.state === "update" || l.state === "needed" || l.state === "missing").map((l) => l.m.server.id)),
    latest,
  );
  const strip = loading ? null : planStrip(up);
  const next = JSON.stringify([
    lanes.map((l) => [l.m, l.state, l.cells, toolStates.get(l.m.server.id), state.statuses.get(l.m.server.id)?.machine.host]),
    rows,
    loading,
    [...up.steps].map(([id, m]) => [id, [...m]]),
    rows.map((r) => forkedHint(r.slug)),
    strip?.textContent,
    startedSig(),
  ]);
  if (next === sig) return;
  sig = next;

  // the plan strip replaces the at-a-glance pills; without a plan they say what is left (offline, all current)
  const items = loading || strip ? [] : attention(rows, lanes.map((l) => ({ label: l.m.server.label, state: l.state, cells: l.cells })));
  fill(planEl, strip);
  fill(
    headEl,
    h(
      "div",
      { class: "vm-title" },
      h("span", { class: "vm-title-row" }, h("h2", { class: "vm-heading" }, "lul-workr-Versionen"), latest ? h("span", { class: "vm-latest" }, `neueste ${latest}`) : null),
      h("p", { class: "vm-summary" }, loading ? "Frage die Rechner nach ihrer lul-workr-Version …" : `${summary(rows)} · nichts startet ohne deinen Klick`),
    ),
    items.length
      ? h(
          "ul",
          { class: "vm-attention", "aria-label": "Auf einen Blick" },
          ...items.map((a) =>
            h(
              "li",
              {},
              a.kind === "ok"
                ? h("span", { class: "vm-allgood" }, icon(ICON.check, "vm-ic"), a.text)
                : pill(ATTENTION[a.kind][0], a.text, ATTENTION[a.kind][1]),
            ),
          ),
        )
      : null,
  );

  if (loading) {
    fill(
      gridEl,
      h(
        "div",
        { class: "vm-skeleton", "aria-busy": "true" },
        h("span", { class: "sr", role: "status" }, "Versionen werden von den Rechnern geladen …"),
        ...Array.from({ length: 6 }, () =>
          h(
            "div",
            { class: "vm-skeleton-row", style: `--vm-lanes: ${Math.max(ms.length, 1)}` },
            h("span", { class: "vm-sk wide" }),
            ...ms.map(() => h("span", { class: "vm-sk" })),
          ),
        ),
      ),
    );
    return;
  }
  if (!rows.length) {
    fill(
      gridEl,
      h(
        "div",
        { class: "vm-empty" },
        h("p", { class: "vm-empty-title" }, "Noch kein Projekt mit .lul-workr.json"),
        h("p", { class: "vm-empty-text" }, "Auf keinem Rechner ist ein lul-workr-Projekt ausgecheckt."),
      ),
    );
    return;
  }
  gridEl.style.setProperty("--vm-rows", String(rows.length));
  gridEl.style.setProperty("--vm-lanes", String(lanes.length));
  fill(
    gridEl,
    h(
      "section",
      { class: "vm-projects", "aria-label": "Projekte" },
      h(
        "header",
        { class: "vm-col-head" },
        h("span", { class: "vm-lane-row" }, h("b", { class: "vm-lane-name" }, "Projekte"), h("span", { class: "vm-count" }, rows.length)),
        h("span", { class: "vm-col-sub" }, "Umstellen = ein PR für alle Rechner"),
      ),
      ...rows.map(projectRow),
    ),
    ...lanes.map((l) => {
      const blank = l.state === "offline" || l.state === "silent";
      const um = up.machines.find((m) => m.server.id === l.m.server.id);
      const steps = up.steps.get(l.m.server.id);
      return h(
        "section",
        { class: "vm-lane", "data-state": l.state, "aria-label": `Rechner ${l.m.server.label}` },
        laneHead(l, blank ? undefined : um?.error),
        ...(blank
          ? [
              h(
                "p",
                { class: "vm-note" },
                l.state === "offline" ? "Offline – der Stand kommt, sobald der Rechner wieder da ist." : `${l.m.error} – die Spalte zeigt keinen Stand.`,
              ),
            ]
          : rows.map((r, i) => {
              const step = steps?.get(r.slug.toLowerCase());
              // a machine-wide reason shows once in the head; a project's own reason under its cell
              const why = step?.kind === "unknown" && um?.projects ? step.reason : null;
              return cell(r, l, i, projectOn(l.m.server.id, r.slug), step, why);
            })),
        laneFoot(l),
      );
    }),
    legendEl,
  );
}

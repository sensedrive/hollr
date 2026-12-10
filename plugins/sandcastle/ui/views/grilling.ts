/**
 * Grill pieces shared by the ticket details, ticket cards and Läufe: the „Grillen“ block (start or live state), card
 * badges and the steps of one grill. What a grill shows is `grillView` (artifacts, then Ablauf-Log, else „Stand
 * unbekannt“).
 */
import { hasHost, openSession } from "../api";
import type { ProjectView } from "../derive";
import { fill, fmtDate, h, icon } from "../dom";
import { advisorOptions, GRILL_STATUS_TEXT, GRILL_STEP_COUNT, GRILL_STEP_LABELS, type GrillView, grillView, isLiveGrill, modeText } from "../grill";
import { isStarting, startGrill } from "../grillqueue";
import { ICON } from "../icons";
import { since } from "../model";
import { advisorStart, NO_ADVISOR } from "../startmodels";
import { hooks, laneServers, prefGet, reloadMachineModels, serverLabel, state } from "../state";
import type { Family, Grill, MachineModels, Server } from "../types";
import { type ModelPick, modelPart, newModelPick } from "./modelpick";
import type { CardGrill } from "./ticketcard";
import { type StepRow, stepList, waitBanner } from "./runparts";

const CUSTOM = "__custom__";

/** Choices of the start block, kept across rebuilds (polls) and tickets; `models`: the pick for this one start. */
const form = { server: null as string | null, advisor: null as string | null, models: newModelPick() as ModelPick };
/** machines asked for their models since the start form opened */
const asked = new Set<string>();
/** repaints what the start form on screen shows of its machine (models, the advisor's default) */
let repaint = () => {};

/** A ticket's details open: its start form asks the machines anew and starts without a pick. */
export function grillFormOpened(): void {
  asked.clear();
  form.models = newModelPick();
}

/** The chosen machine's models, once per open form – not with every poll; an older hollr answers none. */
function askModels(server: string): void {
  if (asked.has(server)) return;
  asked.add(server);
  reloadMachineModels(server).then(() => repaint());
}

function defaultServer(list: Server[]): string | null {
  const online = list.filter((s) => s.online);
  const want = form.server ?? prefGet<string>("grillServer");
  return online.find((s) => s.id === want)?.id ?? online[0]?.id ?? null;
}

const advisorChoices = (d: Pick<ProjectView, "project">) => advisorOptions(d.project?.agents ?? [], prefGet<string[]>("grillAdvisors") ?? []);

/** The 7-step bar: done/skipped green, current blue (orange when it waits for the human), rest grey; unknown hollow. */
export function grillBar(v: GrillView): HTMLElement {
  const cls = { done: "merged", skipped: "merged", active: "building", waiting: "waiting", todo: "queued", unknown: "empty" } as const;
  return h("span", { class: "segbar grill-bar", role: "img", "aria-label": v.text }, ...v.steps.map((s) => h("span", { class: `seg ${cls[s]}` })));
}

/** The status pill; a grill nobody can say anything about reads „Stand unbekannt“ unless it waits for the human. */
export const grillPill = (v: GrillView) =>
  v.source === "unknown" && v.status !== "waiting" ? h("span", { class: "gpill unknown" }, "Stand unbekannt") : h("span", { class: `gpill ${v.status}` }, GRILL_STATUS_TEXT[v.status]);

/** The pause reason of a waiting grill, as its own line. */
export const grillReason = (v: GrillView) => (v.status === "waiting" && v.reason ? h("p", { class: "grill-hint grill-reason" }, v.reason) : null);

/** The grill issue's family when the grill belongs to the project `d` shows (other projects: no artifacts known there). */
export function familyOf(d: Pick<ProjectView, "slug" | "families">, g: Pick<Grill, "slug" | "n">): Family | undefined {
  return g.slug === d.slug && g.n !== null ? d.families.get(g.n) : undefined;
}

function sessionButton(server: string, g: Grill, primary: boolean, small = false): HTMLElement {
  const can = !!g.pane && hasHost() && isLiveGrill(g);
  return h(
    "button",
    {
      class: `btn${primary ? " primary" : ""}${small ? " small" : ""}`,
      disabled: !can,
      title: can ? undefined : !g.pane ? "Keine Sitzung gefunden" : !hasHost() ? "Nur in Hollr" : "Die Sitzung ist beendet",
      onclick: () => g.pane && openSession(server, g.pane),
    },
    "Sitzung öffnen",
  );
}

// ---- card badge and menu

/**
 * Card badge of grill issue n. `artifactsOnly`: a ticket finished by its artifacts shows „gegrillt ✓“ even when no
 * machine knows its grill.
 */
export function cardGrill(d: ProjectView, n: number, artifactsOnly = false): CardGrill | undefined {
  if (isStarting(d.slug, n)) return { badge: "startet …", tone: "running", where: "Grill startet …" };
  const tg = d.grills.get(n);
  if (!tg && !artifactsOnly) return undefined;
  const v = grillView(tg?.grill ?? null, d.families.get(n));
  if (!v?.badge) return undefined;
  const where = tg ? `${modeText(tg.grill.mode)} auf ${serverLabel(tg.server)}` : "";
  return { badge: v.badge, tone: v.tone, where, reason: v.status === "waiting" ? v.reason : null };
}

// ---- details panel block (Recto sandcastle-details: the grill state inside the „Nächster Schritt“ card)

/** What the block shows; the panel rebuilds it only when this changes (choices live in `form`). `startable`: offer the start part. */
export function grillBlockSig(d: ProjectView, n: number, startable: boolean): string {
  const tg = d.grills.get(n);
  // a live grill shows „seit 12 Min.“: once a minute is enough (the start form never ticks, a half-typed advisor stays)
  const tick = tg && isLiveGrill(tg.grill) ? Math.floor(Date.now() / 60_000) : 0;
  const known = state.servers.filter((s) => state.machineProjects.has(s.id)).map((s) => s.id);
  return JSON.stringify([startable, tg, d.families.get(n), isStarting(d.slug, n), laneServers(d.slug).map((s) => [s.id, s.online]), known, advisorChoices(d), hasHost(), tick]);
}

/**
 * The grill part of a details card: a live (or finished) grill with its progress and session, or – `startable` and
 * nothing live – the start form (machine, „Grillen“ / „Auto-Grillen“, advisor). null: nothing to show.
 */
export function grillBlock(d: ProjectView, n: number, startable: boolean): HTMLElement | null {
  const tg = d.grills.get(n);
  const live = tg && isLiveGrill(tg.grill) ? tg : null;
  if (!startable && !tg) return null;
  const el = h("div", { class: "grill-part", role: "group", "aria-label": "Grillen" });
  const view = tg ? grillView(tg.grill, d.families.get(n)) : null;
  if (tg && view && (live || !startable || view.status === "done")) {
    el.append(...grillFacts(tg.server, tg.grill, view));
    return el;
  }
  if (tg && view) el.append(h("p", { class: "grill-hint" }, `Letzter Grill auf ${serverLabel(tg.server)}: ${GRILL_STATUS_TEXT[view.status]} · ${view.text}`));
  el.append(...startPart(d, n));
  return el;
}

/** The grill's steps in „Läufe“. */
function showSteps(server: string, id: string): void {
  state.selection = null;
  state.grillSel = { server, id };
  hooks.show("runs");
}

function grillFacts(server: string, g: Grill, v: GrillView): HTMLElement[] {
  const waiting = v.status === "waiting";
  const live = isLiveGrill(g);
  const hint = (text: string) => h("p", { class: "grill-hint" }, text);
  const out: (HTMLElement | null)[] = [
    h("div", { class: "det-card-title" }, h("b", {}, `${modeText(g.mode)} auf ${serverLabel(server)}`), h("span", { class: "sc-grow" }), grillPill(v)),
    grillBar(v),
    h(
      "div",
      { class: "det-row" },
      h("span", { class: "grill-step" }, v.text),
      h("span", { class: "sc-grow" }),
      live && g.startedAt ? h("span", { class: "det-cap", title: fmtDate(g.startedAt) }, `seit ${since(g.startedAt)}`) : null,
    ),
    waiting ? h("p", { class: "det-say" }, icon(ICON.message, "sc-ico"), h("span", {}, v.reason ?? "Der Agent wartet im Hollr-Chat auf deine Antwort.")) : null,
    v.source === "artifacts" ? hint("Aus GitHub – gilt auch ohne Sitzung, auf jedem Rechner.") : null,
    v.source === "unknown" && !waiting ? hint(`Die Sitzung schreibt kein Ablauf-Log.${v.steps[1] === "done" ? " Aus GitHub: Grill-Issue geschlossen." : ""}`) : null,
    v.status === "idle" && v.source === "log" ? hint("Die Sitzung arbeitet gerade nicht – in der Sitzung nachsehen.") : null,
    // finished by its artifacts: nothing left to do in the session
    v.source === "artifacts"
      ? null
      : h(
          "div",
          { class: "det-actions" },
          sessionButton(server, g, waiting),
          h("button", { class: "btn ghost", onclick: () => showSteps(server, g.id) }, icon(ICON.list, "sc-ico"), "Schritte in Läufe"),
        ),
  ];
  return out.filter((x): x is HTMLElement => !!x);
}

/**
 * The machines to grill on: those with the project checked out; below them, quiet, every paired machine that lacks
 * it („<Rechner>: <projekt> nicht ausgecheckt“, Recto sandcastle-alle-tickets „Ticket-Details“).
 */
function machineChooser(list: Server[], missing: Server[], project: string, chosen: string | null, onPick: (id: string) => void): HTMLElement {
  return h(
    "fieldset",
    { class: "grill-field" },
    h("legend", { class: "det-cap" }, "Rechner", missing.length ? h("span", { class: "grill-only" }, ` · nur wo ${project} ausgecheckt ist`) : null),
    h(
      "div",
      { class: "grill-segments" },
      ...list.map((s) => {
        const radio = h("input", { type: "radio", name: "grill-machine", value: s.id, checked: s.id === chosen, disabled: !s.online });
        radio.addEventListener("change", () => onPick(s.id));
        return h("label", { class: "grill-segment" }, radio, h("span", {}, s.online ? s.label : `${s.label} · offline`));
      }),
    ),
    ...missing.map((s) => h("span", { class: "grill-missing" }, h("span", { class: "grill-missing-dot", "aria-hidden": "true" }), `${s.label}: ${project} nicht ausgecheckt`)),
  );
}

const ADVISOR_HINT = "Gegenprüfung durch ein zweites Modell – nur beim Auto-Grillen.";

/**
 * Advisor select (the machine's own advisor and „ohne“ – or only „ohne“ where it has none –, project models, recent
 * ones, „Anderes Modell …“ with a field) bound to `form`.
 */
function advisorField(id: string, m: MachineModels | null, d: Pick<ProjectView, "project">): HTMLElement {
  const choices = advisorChoices(d);
  const start = advisorStart(prefGet<string>("grillAdvisor"), m);
  form.advisor ??= start.value;
  // „ohne“ as a choice of its own exists only next to a machine's advisor; elsewhere it is the first choice
  if (form.advisor === NO_ADVISOR && !m?.settings.advisor) form.advisor = "";
  const current = form.advisor;
  const known = [...start.head, ...choices].some((c) => c.value === current);
  const select = h(
    "select",
    { id, title: ADVISOR_HINT },
    ...start.head.map((c) => h("option", { value: c.value }, c.label)),
    ...choices.map((c) => h("option", { value: c.value }, c.label)),
    h("option", { value: CUSTOM }, "Anderes Modell …"),
  );
  select.value = known ? current : CUSTOM;
  const custom = h("input", { type: "text", placeholder: "Modell-ID, z. B. openai/gpt-5", "aria-label": "Advisor-Modell", value: known ? "" : current });
  custom.hidden = select.value !== CUSTOM;
  select.addEventListener("change", () => {
    custom.hidden = select.value !== CUSTOM;
    form.advisor = select.value === CUSTOM ? custom.value.trim() : select.value;
    if (!custom.hidden) custom.focus();
  });
  custom.addEventListener("input", () => {
    form.advisor = custom.value.trim();
  });
  return h("div", { class: `grill-adv${m?.settings.advisor ? " machine" : ""}` }, h("label", { for: id, title: ADVISOR_HINT }, "Advisor:"), select, custom);
}

const GRILL_ROWS = [
  { role: "grill", label: "Grillen" },
  { role: "autoGrill", label: "Auto-Grillen" },
] as const;

function startPart(d: ProjectView, n: number): HTMLElement[] {
  const list = laneServers(d.slug);
  // paired machines whose project list is known and lacks this one (an unknown list says nothing)
  const missing = state.servers.filter((s) => state.machineProjects.has(s.id) && !list.includes(s));
  const project = d.project?.name ?? d.slug;
  form.server = defaultServer(list);
  const starting = isStarting(d.slug, n);
  const none = !form.server;
  const start = async (mode: "interactive" | "auto") => {
    if (!form.server) return;
    // the pick was for this start
    if (await startGrill(d.slug, form.server, n, mode, form.advisor ?? "", form.models.pick)) form.models = newModelPick();
  };
  const machine = () => (form.server ? (state.machineModels.get(form.server) ?? null) : null);
  const models = h("fieldset", { class: "grill-field" });
  let advisor = advisorField("grill-advisor", machine(), d);
  const paintModels = () => {
    const m = machine();
    models.hidden = !m;
    fill(
      models,
      ...(m ? [h("legend", { class: "det-cap" }, "Modell"), modelPart(m, [...GRILL_ROWS], form.models, "grill-model", "Gilt für diesen einen Start. Ohne Angabe bleibt es bei der Vorgabe.")] : []),
    );
  };
  const paint = () => {
    paintModels();
    const next = advisorField("grill-advisor", machine(), d);
    advisor.replaceWith(next);
    advisor = next;
  };
  repaint = paint;
  if (form.server) askModels(form.server);
  paintModels();
  return [
    list.length
      ? machineChooser(list, missing, project, form.server, (id) => {
          form.server = id;
          askModels(id);
          paint();
        })
      : h("p", { class: "grill-hint" }, `Kein gekoppelter Rechner hat ${project} ausgecheckt.`),
    models,
    h(
      "div",
      { class: "det-actions" },
      h(
        "button",
        { class: "btn primary", disabled: none || starting, title: "Du beantwortest die Fragen im Hollr-Chat.", onclick: () => start("interactive") },
        icon(ICON.flame, "sc-ico"),
        starting ? "startet …" : "Grillen",
      ),
      h("button", { class: "btn", disabled: none || starting, title: "Entscheidet ohne Rückfrage – nächster Mensch erst bei der Abnahme.", onclick: () => start("auto") }, "Auto-Grillen"),
      h("span", { class: "sc-grow" }),
      advisor,
    ),
    h("p", { class: "grill-hint" }, "Grillen: du beantwortest die Fragen im Hollr-Chat. Auto-Grillen entscheidet ohne Rückfrage – der nächste Mensch erst bei der Abnahme."),
  ];
}

// ---- Läufe: one grill (Recto sandcastle-laeufe „Läufe · Grill“)

const STEP_STATE: Record<GrillView["steps"][number], StepRow["state"]> = { done: "done", skipped: "skipped", active: "current", waiting: "waiting", todo: "todo", unknown: "unknown" };
const STEP_STATE_TEXT = { done: "erledigt", skipped: "übersprungen", active: "läuft", waiting: "wartet auf dich", todo: "", unknown: "ohne Angabe" } as const;

const SOURCE_TEXT: Record<GrillView["source"], string> = {
  artifacts: "Aus GitHub: Story und Kinder angelegt",
  log: "Aus dem Ablauf-Log",
  unknown: "Kein Ablauf-Log – Stand unbekannt",
};

/** Right side of „Läufe“ for a selected grill: head, the waiting banner, the 7 steps and what the ticket has. */
export function grillLog(el: HTMLElement, server: string, g: Grill | undefined, family: Family | undefined, onBack: () => void): void {
  const v = g ? grillView(g, family) : null;
  const back = h("div", { class: "rn-mobilebar" }, h("button", { class: "btn ghost rn-btn", onclick: onBack }, icon(ICON.chevLeft, "rn-ico"), "Läufe"), h("span", { class: "sc-dim" }, serverLabel(server)));
  if (!g || !v) {
    fill(el, back, h("p", { class: "rn-gone" }, "Grill nicht mehr da."));
    return;
  }
  const issue = g.slug && g.n !== null ? state.boards.get(g.slug)?.issues.find((i) => i.number === g.n) : undefined;
  const waiting = v.status === "waiting";
  const pane = g.pane;
  const answer = pane && hasHost() && isLiveGrill(g) ? () => openSession(server, pane) : null;
  const stepOf = (n: number) => g.steps?.find((x) => x.n === n);
  const rows: StepRow[] = v.steps.map((s, i) => {
    const paused = s === "active" && v.status === "idle";
    return {
      label: stepOf(i + 1)?.label ?? GRILL_STEP_LABELS[i] ?? "",
      state: paused ? "todo" : STEP_STATE[s],
      stateText: paused ? "pausiert" : STEP_STATE_TEXT[s],
      detail: (s === "waiting" ? v.reason : null) ?? (v.source === "log" ? (stepOf(i + 1)?.reason ?? null) : null),
    };
  });
  const fact = (label: string, value: string) => [h("dt", {}, label), h("dd", {}, value)];
  fill(
    el,
    back,
    h(
      "header",
      { class: "rn-head" },
      h(
        "div",
        { class: "rn-head-row" },
        h("span", { class: "sc-key" }, [g.key, g.n !== null ? `#${g.n}` : null].filter(Boolean).join(" · ")),
        grillPill(v),
        h("span", { class: "sc-grow" }),
        waiting ? null : sessionButton(server, g, false),
      ),
      h("h2", { class: "rn-title" }, issue?.title ?? g.project ?? "Grill"),
      h("p", { class: "rn-meta" }, [`${modeText(g.mode)} auf ${serverLabel(server)}`, g.startedAt ? `gestartet ${fmtDate(g.startedAt)}` : "", v.text].filter(Boolean).join(" · ")),
    ),
    waiting ? waitBanner("Der Grill wartet auf dich", `Antworte in der Sitzung auf ${serverLabel(server)} – danach geht es weiter.`, v.reason, answer) : null,
    h(
      "div",
      { class: "rn-ablauf" },
      h(
        "div",
        { class: "rn-grid" },
        stepList(`Die ${GRILL_STEP_COUNT} Schritte des Grills`, rows),
        h(
          "section",
          { class: "rn-facts", "aria-label": "Zum Ticket" },
          h("h3", { class: "rn-cap" }, "Zum Ticket"),
          h(
            "dl",
            {},
            ...fact("Art", modeText(g.mode)),
            ...(g.n !== null ? fact("Grill-Issue", `#${g.n}${issue ? ` · ${issue.state === "closed" ? "geschlossen" : "offen"}` : ""}`) : []),
            ...fact("Story", family?.story ? `#${family.story.n} · ${family.children.length} ${family.children.length === 1 ? "Kind" : "Kinder"}` : "noch keine"),
            ...fact("Projekt", g.project ?? "–"),
          ),
          h("p", { class: "rn-hint" }, [SOURCE_TEXT[v.source], serverLabel(server), g.updatedAt ? `zuletzt vor ${since(g.updatedAt)}` : ""].filter(Boolean).join(" · ")),
        ),
      ),
    ),
  );
}

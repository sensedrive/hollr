/**
 * Ticket details in the shared side panel (Recto `sandcastle-details*`, a sheet on phones): key, title, one meta line
 * (JIRA status as a pill that opens the transitions, assignee, epic), label chips, then ONE „Nächster Schritt“ card
 * that follows the ticket's stage – grill it (start or live grill), plan it („Einplanen auf ▾“), where the Laufplan
 * has it, its run, what got built – a drift banner only when JIRA and GitHub disagree, the GitHub family and pull
 * requests as compact lists, and „Beschreibung · Kommentare“ as tabs. Text and comments load once per opening; the
 * live parts follow every poll and rebuild only when what they show changed.
 */
import { applyTicketDrift, editTicketLabels, planStory, removeFromPlan, transitionTicket } from "../actions";
import { api, openSession, sc } from "../api";
import { type ProjectView, projectView } from "../derive";
import { fill, fmtDate, h, icon } from "../dom";
import { isLiveGrill } from "../grill";
import { ICON } from "../icons";
import { PHASE_TEXT } from "../model";
import { allTracks, storyPlaces, type TrackState, trackLabel, trackName } from "../plan";
import { errorText, hooks, laneServers, serverLabel, state } from "../state";
import { actionable, applyHint, buildLine, driftText, INFO_KINDS, initials, jiraLabel, liveState, memberPhase, openChildren, ticketFacets, typeIcon } from "../tickets";
import type { BranchCheckout, Comment, FamilyMember, JiraIssueDetail, JiraTicket, PullRequest, Server } from "../types";
import { grillBlock, grillBlockSig, grillFormOpened } from "./grilling";
import { menuRow, popover } from "./menu";
import {
  addChip,
  claimPanel,
  detPill,
  detSection,
  headRow,
  labelChip,
  memberRow,
  metaLine,
  prListEl,
  projectTag,
  resetTextTab,
  sheetHandle,
  textTabs,
} from "./sidebar";

let shown: string | null = null;
/** the shown ticket's project */
let ticketSlug = "";
let detail: JiraIssueDetail | null = null;
let panel: HTMLElement | null = null;
let headHost: HTMLElement | null = null;
let driftHost: HTMLElement | null = null;
let stageHost: HTMLElement | null = null;
let liveHost: HTMLElement | null = null;
let headSig = "";
let driftSig = "";
let stageSig = "";
let liveSig = "";
/** the card's last notice („Eingeplant am Ende von …“), the open label field, all children shown – kept across polls */
let notice = "";
let labelOpen = false;
let allKids = false;

const release = () => {
  shown = null;
  detail = null;
  headHost = driftHost = stageHost = liveHost = null;
  notice = "";
  labelOpen = false;
  allKids = false;
  panel?.classList.remove("det");
};

const ticketOf = (key: string): JiraTicket | undefined =>
  state.jiras.get(ticketSlug)?.tickets.find((t) => t.key === key) ?? (detail?.ticket.key === key ? detail.ticket : undefined);

export async function openTicketSide(slug: string, key: string): Promise<void> {
  if (!key) return;
  panel = claimPanel(release);
  panel.classList.add("det");
  if (shown !== key || ticketSlug !== slug) {
    notice = "";
    labelOpen = false;
    allKids = false;
    resetTextTab();
    grillFormOpened();
  }
  shown = key;
  ticketSlug = slug;
  detail = null;
  render(key);
  await loadDetail(key);
}

async function loadDetail(key: string): Promise<void> {
  const slug = ticketSlug;
  try {
    const d = await api<JiraIssueDetail>(`/api/jira/issue?slug=${encodeURIComponent(slug)}&key=${encodeURIComponent(key)}`);
    if (shown !== key || slug !== ticketSlug) return;
    detail = d;
    render(key);
  } catch (err) {
    if (shown !== key || !panel) return;
    const body = panel.querySelector(".det-static");
    if (body) fill(body, h("p", { class: "error" }, errorText(err)));
  }
}

function render(key: string): void {
  if (!panel) return;
  const t = ticketOf(key);
  headHost = h("div", { class: "det-top" });
  driftHost = h("div", { class: "det-live" });
  stageHost = h("div", { class: "det-live" });
  liveHost = h("div", { class: "det-live" });
  headSig = driftSig = stageSig = liveSig = "";
  fill(
    panel,
    sheetHandle(),
    // the project tag, then the issue type (Recto sandcastle-alle-tickets „Ticket-Details“)
    headRow(`${t ? `${typeIcon(t.type)} ` : ""}${key}`, h("span", { class: "det-tags" }, projectTag(ticketSlug), t?.type ? h("span", { class: "det-cap" }, t.type) : null), t?.url ? { text: "JIRA", url: t.url } : null),
    h(
      "div",
      { class: "det-body" },
      h("h2", { class: "det-title" }, t?.summary ?? key),
      headHost,
      driftHost,
      stageHost,
      liveHost,
      h("div", { class: "det-static" }, detail ? staticPart(key, detail) : h("p", { class: "det-cap" }, "Beschreibung und Kommentare laden …")),
    ),
  );
  renderTicketLive();
}

function staticPart(key: string, d: JiraIssueDetail): HTMLElement {
  const slug = ticketSlug;
  return textTabs({
    html: d.description.trim() ? d.descriptionHtml : "",
    empty: "Keine Beschreibung.",
    comments: d.comments,
    post: async (body) => {
      const { comment } = await api<{ comment: Comment }>("/api/jira/comment", { slug, key, body });
      if (shown !== key) return null;
      d.comments.push(comment);
      return comment;
    },
  });
}

/** The parts that follow polls. Called by app.ts after every render. */
export function renderTicketLive(): void {
  if (shown === null || !panel || !headHost || !driftHost || !stageHost || !liveHost) return;
  const key = shown;
  const t = ticketOf(key);
  if (!t) return;
  const d = projectView(ticketSlug);
  const fetchedAt = state.jiras.get(ticketSlug)?.fetchedAt;
  const title = panel.querySelector(".det-title");
  if (title) title.textContent = t.summary;

  const hSig = JSON.stringify([t.status, t.category, t.assignee, t.epic, t.labels, facetLabels().length, labelOpen]);
  if (hSig !== headSig) {
    headSig = hSig;
    fill(headHost, metaLine(statusButton(t), person(t), epic(t)), labelsRow(t));
    if (labelOpen) headHost.querySelector("input")?.focus();
  }

  const act = actionable(t);
  const dSig = JSON.stringify([t.drift, t.derived, t.released, fetchedAt]);
  if (dSig !== driftSig) {
    driftSig = dSig;
    fill(driftHost, act.length ? driftBanner(t) : null);
  }

  const st = stageOf(t, d);
  const sSig = st.kind === "grill" ? `grill:${grillBlockSig(d, st.n, st.startable)}` : JSON.stringify([st, notice]);
  if (sSig !== stageSig) {
    stageSig = sSig;
    fill(stageHost, stageCard(t, d, st));
  }

  const fam = [t.family.grill, t.family.story, ...t.family.children].filter((m): m is FamilyMember => !!m).map((m) => [m.n, m.state, d.runs.get(m.n)?.issue.phase, d.trackOf.get(m.n)?.server.id]);
  const lSig = JSON.stringify([t.family, t.prs, t.inMain, t.released, fam, allKids, act.length ? "" : [t.drift, fetchedAt]]);
  if (lSig === liveSig) return;
  liveSig = lSig;
  const prs = t.prs.length ? detSection("Pull Requests", String(t.prs.length), prListEl(t.prs, (p) => (p.state === "open" || p.state === "draft" ? checkoutButton(p) : null))) : null;
  fill(liveHost, githubPart(t, d), prs, act.length ? null : quietDrift(t));
}

// ---- head: status, assignee, epic, labels

function statusButton(t: JiraTicket): HTMLElement {
  return h(
    "button",
    { class: "det-status", "data-cat": t.category, "aria-haspopup": "menu", title: "Zustand in JIRA wechseln", onclick: (e: Event) => statusMenu(t, e.currentTarget as Element) },
    h("span", { class: "det-status-dot" }),
    t.status,
    icon(ICON.chevDown, "sc-ico"),
  );
}

function statusMenu(t: JiraTicket, anchor: Element): void {
  const body = h("div", { class: "sc-menu" });
  let close = () => {};
  const expected = t.drift.find((x) => x.kind === "state-behind")?.expected;
  const list = detail?.ticket.key === t.key ? detail.transitions.filter((x) => x.to !== t.status) : null;
  const go = async (to: string) => {
    close();
    if (await transitionTicket(ticketSlug, t.key, to)) await loadDetail(t.key);
  };
  fill(
    body,
    ...(list === null
      ? [h("p", { class: "det-cap det-pad" }, "Übergänge laden …")]
      : list.length
        ? list.map((x) => menuRow(ICON.arrowRight, x.to, { right: x.to === expected ? "von Sandcastle erwartet" : x.name !== x.to ? x.name : "", run: () => go(x.to) }))
        : [h("p", { class: "det-cap det-pad" }, "Von hier aus erlaubt JIRA keinen Wechsel.")]),
  );
  close = popover(anchor, body, { title: h("header", { class: "sc-pop-title" }, h("b", {}, "Zustand in JIRA wechseln"), h("span", { class: "sc-dim" }, t.key)) });
}

function person(t: JiraTicket): HTMLElement {
  const a = t.assignee;
  if (!a) return h("span", { class: "det-cap" }, "niemand zugewiesen");
  return h(
    "span",
    { class: "det-person", title: "Bearbeiter" },
    a.avatarUrl ? h("img", { class: "det-avatar", src: a.avatarUrl, alt: "" }) : h("span", { class: "det-avatar" }, initials(a.name)),
    a.name,
  );
}

const epic = (t: JiraTicket) => (t.epic ? h("span", { class: "det-epic", title: "Epic" }, `⚡ ${t.epic.summary || t.epic.key} `, h("span", { class: "det-cap" }, t.epic.key)) : null);

/** Labels any ticket of the project uses: the choices of „+ Label“. */
const facetLabels = () => {
  const jira = state.jiras.get(ticketSlug);
  return jira ? [...ticketFacets(jira.tickets).labels.keys()].sort((a, b) => a.localeCompare(b, "de")) : [];
};

function labelsRow(t: JiraTicket): HTMLElement {
  const chips = t.labels.map((l) => labelChip(l, () => editTicketLabels(ticketSlug, t.key, [], [l])));
  const toggle = (open: boolean) => {
    labelOpen = open;
    renderTicketLive();
  };
  if (!labelOpen) return h("div", { class: "det-labels" }, ...chips, addChip(() => toggle(true)));
  const listId = "jira-labels";
  const input = h("input", { class: "det-label-input", type: "text", list: listId, placeholder: "Label in JIRA …", "aria-label": "Label hinzufügen", autocapitalize: "off" });
  const add = () => {
    const name = jiraLabel(input.value);
    if (!name) return toggle(false);
    if (!t.labels.includes(name)) editTicketLabels(ticketSlug, t.key, [name], []);
    toggle(false);
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      add();
    } else if (e.key === "Escape") {
      e.stopPropagation();
      toggle(false);
    }
  });
  // picking from the list commits at once
  input.addEventListener("change", () => {
    if (facetLabels().includes(input.value)) add();
  });
  input.addEventListener("blur", () => {
    if (!input.value.trim()) toggle(false);
  });
  return h(
    "div",
    { class: "det-labels" },
    ...chips,
    input,
    h("datalist", { id: listId }, ...facetLabels().filter((l) => !t.labels.includes(l)).map((l) => h("option", { value: l }))),
  );
}

// ---- the „Nächster Schritt“ card

interface TrackChoice {
  server: string;
  track: string;
  name: string;
  state: TrackState;
  status: string;
  disabled: boolean;
}

interface Place {
  server: string;
  track: string;
  name: string;
  pos: number;
}

type Stage =
  | { kind: "grill"; n: number; startable: boolean }
  | { kind: "nogrill" }
  | { kind: "ready"; tracks: TrackChoice[] }
  | { kind: "planned"; place: Place }
  | { kind: "running"; place: Place | null; machine: string; waiting: boolean; round: number | null; doing: string | null }
  | { kind: "built" };

/** Where the ticket is: a live grill first, then the Laufplan and runs, then what is left to build, else the grill. */
function stageOf(t: JiraTicket, d: ProjectView): Stage {
  const f = t.family;
  const g = f.grill;
  const tg = g ? d.grills.get(g.n) : undefined;
  // an open grill ticket without a story can be grilled whatever the JIRA status – not only in „Zu grillen“
  const startable = !!g && g.state === "open" && !f.story;
  if (g && tg && isLiveGrill(tg.grill)) return { kind: "grill", n: g.n, startable };
  const nameOf = (server: string, track: string) => {
    const m = d.plan.find((x) => x.server.id === server);
    const tr = m?.tracks.find((x) => x.id === track);
    return m && tr ? trackName(m, tr) : serverLabel(server);
  };
  const p = storyPlaces(d.plan).get(t.key);
  const place = p ? { server: p.track.server.id, track: p.track.id, name: nameOf(p.track.server.id, p.track.id), pos: p.pos } : null;
  const run = f.children.map((c) => d.runs.get(c.n)).find((tr) => tr && tr.run.status !== "ended");
  if (run || p?.started)
    return {
      kind: "running",
      place,
      machine: place?.name ?? (run ? serverLabel(run.server) : ""),
      waiting: run?.run.status === "waiting",
      round: run?.run.flow?.iteration?.n ?? null,
      doing: run?.run.agent?.doing ?? null,
    };
  if (place) return { kind: "planned", place };
  if (openChildren(t).length)
    return {
      kind: "ready",
      tracks: allTracks(d.plan).map((tr) => {
        const m = d.plan.find((x) => x.server.id === tr.server.id);
        const waiting = tr.segments.filter((s) => !s.started).length;
        return {
          server: tr.server.id,
          track: tr.id,
          name: nameOf(tr.server.id, tr.id),
          state: tr.state,
          status: tr.state === "free" ? "frei – startet sofort" : `${trackLabel(tr)}${waiting ? ` · ${waiting} wartend` : ""}`,
          disabled: tr.state === "setup" || !!m?.old,
        };
      }),
    };
  if (f.story) return { kind: "built" };
  if (g) return { kind: "grill", n: g.n, startable };
  return { kind: "nogrill" };
}

const STEPS = ["Grillen", "Einplanen", "Bauen", "Fertig"];

/** Grillen → Einplanen → Bauen → Fertig, like the Story-Details' round steps. */
function stepper(at: number, done = false): HTMLElement {
  return h(
    "ol",
    { class: "sc-steps det-steps", "aria-label": "Stand des Tickets" },
    ...STEPS.map((s, i) => {
      const st = done || i < at ? "done" : i === at ? "active" : "todo";
      return h("li", { "data-state": st, "aria-current": st === "active" ? "step" : undefined }, h("span", { class: "sc-step-dot" }, st === "done" ? icon(ICON.check, "sc-ico") : null), s);
    }),
  );
}

function kidBar(t: JiraTicket, d: ProjectView): HTMLElement {
  const segs = buildLine({ story: null, children: t.family.children.map((c) => ({ n: c.n, seg: memberPhase(c, d.runs.get(c.n)?.issue.phase) })) }).segs;
  return h("span", { class: "segbar", role: "img", "aria-label": "Fortschritt der Kinder" }, ...segs.map((s) => h("span", { class: `seg ${s}` })));
}

const merged = (t: JiraTicket) => `${t.family.children.filter((c) => c.state === "closed").length}/${t.family.children.length} gemergt`;

function stageCard(t: JiraTicket, d: ProjectView, st: Stage): HTMLElement {
  const say = (text: string) => {
    notice = text;
    renderTicketLive();
  };
  const note = h("p", { class: "det-cap det-notice", role: "status" }, notice);
  const card = (at: number, tone: string, ...body: (HTMLElement | null)[]) =>
    h("section", { class: `det-card${tone ? ` tone-${tone}` : ""}`, "aria-label": "Nächster Schritt" }, stepper(at, at > 3), ...body, note);
  const title = (text: HTMLElement | string, right?: HTMLElement | null) => h("div", { class: "det-card-title" }, h("b", {}, text), h("span", { class: "sc-grow" }), right ?? null);
  const showPlan = h("button", { class: "btn", onclick: () => hooks.show("plan") }, icon(ICON.arrowRight, "sc-ico"), "Im Laufplan zeigen");
  switch (st.kind) {
    case "grill": {
      const part = grillBlock(d, st.n, st.startable);
      const tg = d.grills.get(st.n);
      const live = tg && isLiveGrill(tg.grill) ? tg.grill.status : null;
      return card(
        0,
        live === "waiting" ? "waiting" : live === "running" ? "working" : "",
        st.startable && !live ? h("p", { class: "grill-hint" }, "Erst grillen – ohne Story und Kinder gibt es nichts zu bauen.") : null,
        part ?? h("p", { class: "grill-hint" }, `Grill-Issue #${st.n} ist geschlossen – auf GitHub gibt es keine Story.`),
      );
    }
    case "nogrill":
      return card(0, "", h("p", { class: "grill-hint" }, "Noch nichts auf GitHub – erst grillen. Ohne Grill-Issue kann hier kein Grill starten."));
    case "ready": {
      const f = t.family;
      const open = openChildren(t).length;
      const kids = f.children.length;
      const text = f.story ? `Gegrillt · Story #${f.story.n} ${open === kids ? `mit ${kids === 1 ? "1 Kind" : `${kids} Kindern`}` : `· ${open} von ${kids} Kindern offen`}` : `${open} offene Kinder`;
      const btn = h("button", { class: "btn primary", "aria-haspopup": "menu", onclick: (e: Event) => planMenu(t, st.tracks, e.currentTarget as Element, say) }, "Einplanen auf", icon(ICON.chevDown, "sc-ico"));
      return card(
        1,
        "",
        title(h("span", { class: "det-ok" }, icon(ICON.check, "sc-ico"), text)),
        h("div", { class: "det-actions" }, btn, h("span", { class: "det-cap" }, "ans Ende der Spur · frei = startet sofort")),
      );
    }
    case "planned": {
      const q = st.place;
      return card(
        1,
        "",
        title(`Eingeplant · Nr. ${q.pos} auf ${q.name}`, h("span", { class: "det-cap" }, merged(t))),
        kidBar(t, d),
        h(
          "div",
          { class: "det-actions" },
          showPlan,
          h("span", { class: "sc-grow" }),
          h("button", { class: "btn ghost", onclick: async () => (await removeFromPlan(d.slug, q.server, q.track, t.key)) && say("Das Ticket ist nicht mehr im Plan.") }, icon(ICON.x, "sc-ico"), "Aus dem Plan nehmen"),
        ),
      );
    }
    case "running":
      return card(
        2,
        st.waiting ? "waiting" : "working",
        title(
          h("span", {}, `${st.waiting ? "Wartet auf dich" : "Läuft"} auf ${st.machine}`, st.round ? h("span", { class: "det-cap" }, ` · Runde ${st.round}`) : null),
          h("span", { class: "det-cap" }, merged(t)),
        ),
        kidBar(t, d),
        st.doing ? h("p", { class: "sc-now" }, icon(ICON.terminal, "sc-ico"), h("span", {}, h("b", {}, "Gerade: "), st.doing)) : null,
        st.place ? h("div", { class: "det-actions" }, showPlan) : null,
      );
    case "built": {
      const stand = liveState(t);
      const kids = t.family.children.length;
      return card(
        stand?.kind === "live" ? 4 : 3,
        "done",
        title(kids ? `Gebaut · ${merged(t)}` : `Story #${t.family.story?.n} ohne Kinder`, stand ? h("span", { class: `live-hint live-${stand.kind}`, title: stand.tip }, stand.label) : null),
        h("p", { class: "grill-hint" }, stand ? `Stand: ${stand.stand}` : "Nichts mehr zu bauen."),
      );
    }
  }
}

function planMenu(t: JiraTicket, tracks: TrackChoice[], anchor: Element, say: (text: string) => void): void {
  const body = h("div", { class: "sc-menu" });
  let close = () => {};
  fill(
    body,
    ...tracks.map((m) =>
      h(
        "button",
        {
          class: "sc-menu-row",
          disabled: m.disabled,
          onclick: async () => {
            close();
            if (await planStory(ticketSlug, t.key, m.server, m.track)) say(`Eingeplant am Ende von ${m.name}.`);
          },
        },
        h("span", { class: "det-dot", "data-state": m.state }),
        h("span", { class: "sc-grow" }, m.name),
        h("span", { class: "sc-dim" }, m.status),
      ),
    ),
    tracks.length ? null : h("p", { class: "det-cap det-pad" }, "Kein Rechner hat dieses Projekt ausgecheckt."),
  );
  close = popover(anchor, body, { title: h("header", { class: "sc-pop-title" }, h("b", {}, "Einplanen am Ende von …"), h("span", { class: "sc-dim" }, t.key)) });
}

// ---- drift

const checked = () => {
  const at = state.jiras.get(ticketSlug)?.fetchedAt;
  return at ? `geprüft ${fmtDate(at)}` : "";
};

function driftBanner(t: JiraTicket): HTMLElement {
  const act = actionable(t);
  const info = t.drift.filter((x) => INFO_KINDS[x.kind]);
  const apply = h("button", { class: "btn primary", title: applyHint(t) }, "Angleichen");
  apply.addEventListener("click", async () => {
    apply.disabled = true;
    await applyTicketDrift(ticketSlug, t.key);
    if (shown === t.key) await loadDetail(t.key);
    apply.disabled = false;
  });
  return h(
    "section",
    { class: "det-warn", "aria-label": "Abgleich" },
    h("p", { class: "det-warn-title" }, icon(ICON.alert, "sc-ico"), "JIRA und GitHub weichen ab"),
    h("ul", { class: "drift-list" }, ...act.map((x) => h("li", {}, driftText(x, t.derived, t.released)))),
    info.length ? h("ul", { class: "drift-list info" }, ...info.map((x) => h("li", {}, driftText(x, t.derived, t.released)))) : null,
    h("div", { class: "det-actions" }, apply, h("span", { class: "det-cap" }, [applyHint(t), checked()].filter(Boolean).join(" · "))),
  );
}

/** No actionable drift: one quiet line (and the notes that need nothing). */
function quietDrift(t: JiraTicket): HTMLElement {
  const info = t.drift.filter((x) => INFO_KINDS[x.kind]);
  if (!info.length)
    return h("div", { class: "det-quiet" }, h("p", { class: "ok" }, icon(ICON.check, "sc-ico"), h("span", {}, ["JIRA und GitHub stimmen überein", checked()].filter(Boolean).join(" · "))));
  return h("div", { class: "det-quiet" }, ...info.map((x) => h("p", {}, icon(ICON.info, "sc-ico"), h("span", {}, driftText(x, t.derived, t.released)))), checked() ? h("p", {}, checked()) : null);
}

// ---- GitHub family

const RANK: Readonly<Record<string, number>> = { building: 0, reviewing: 0, failed: 1, "no-commits": 1, planned: 2, queued: 2, merged: 3 };
const KID_TONE: Readonly<Record<string, string>> = { building: "purple", reviewing: "cyan", merged: "green", failed: "red", "no-commits": "red" };
/** a story with more children shows this many and „+ N weitere gemergt“ */
const KIDS_SHOWN = 6;

function githubPart(t: JiraTicket, d: ProjectView): HTMLElement {
  const f = t.family;
  const closed = (m: FamilyMember, role: string) =>
    memberRow(d.slug, m.n, m.title, m.state === "closed" ? detPill("geschlossen", "purple") : detPill("offen", "green"), { role, dim: m.state === "closed" });
  const kids = f.children
    .map((m) => {
      const tr = d.runs.get(m.n);
      const phase = tr?.issue.phase;
      const lane = d.trackOf.get(m.n)?.server.id;
      const where = tr && tr.run.status !== "ended" ? serverLabel(tr.server) : lane ? serverLabel(lane) : "";
      const seg = memberPhase(m, phase);
      const text = m.state === "closed" ? "✓ gemergt" : phase ? PHASE_TEXT[phase] : lane ? "wartet" : "offen";
      const ico = phase === "building" ? ICON.hammer : phase === "reviewing" ? ICON.search : undefined;
      const pill = detPill(where && m.state !== "closed" ? `${text} · ${where}` : text, KID_TONE[seg] ?? "", ico);
      return { seg, row: memberRow(d.slug, m.n, m.title, pill, { dim: seg === "merged", live: seg === "building" || seg === "reviewing" }) };
    })
    .sort((a, b) => (RANK[a.seg] ?? 2) - (RANK[b.seg] ?? 2));
  const hidden = allKids || kids.length <= KIDS_SHOWN ? 0 : kids.length - Math.max(KIDS_SHOWN, kids.filter((k) => k.seg !== "merged").length);
  // the run itself stands in the card above
  const line = buildLine({ story: null, children: kids.map((k, i) => ({ n: i, seg: k.seg })) });
  const stand = liveState(t);
  const note = [f.children.length ? line.text : f.story ? "" : "noch keine Story", stand?.label].filter(Boolean).join(" · ");
  const empty = !f.story && !f.children.length && !f.grill;
  const sec = detSection(
    "Auf GitHub",
    note,
    empty ? h("p", { class: "det-cap det-pad" }, "Noch nichts auf GitHub – erst grillen.") : null,
    f.grill ? closed(f.grill, "Grill") : null,
    f.story ? closed(f.story, "Story") : null,
    ...kids.slice(0, kids.length - hidden).map((k) => k.row),
    hidden
      ? h(
          "button",
          {
            class: "det-more",
            onclick: () => {
              allKids = true;
              renderTicketLive();
            },
          },
          `+ ${hidden} weitere gemergt`,
        )
      : null,
  );
  // the repo after the caption: which of the projects' GitHub this is
  sec.querySelector(".det-sec-head > span")?.after(h("span", { class: "det-repo" }, d.slug));
  return sec;
}

// ---- „Auschecken“: an open PR's branch as a worktree space on a machine (Recto „Ticket-Details · Auschecken“)

/** A machine of the menu and what its gate said about the branch. */
interface CheckoutMachine {
  server: Server;
  /** its checkouts with the branch; null while asking (or when asking failed) */
  found: BranchCheckout[] | null;
  /** its hollr predates the checkout ops */
  old: boolean;
  busy: boolean;
  error: string;
}

function checkoutButton(p: PullRequest): HTMLElement {
  return h(
    "button",
    {
      class: "btn small pr-co",
      "aria-haspopup": "menu",
      title: "Branch als Worktree auf einem Rechner öffnen",
      // anchored at the branch line below: the menu leaves the PR's row in sight
      onclick: (e: Event) => {
        const btn = e.currentTarget as Element;
        checkoutMenu(p, btn.closest(".pr-row")?.querySelector(".pr-meta") ?? btn);
      },
    },
    icon(ICON.gitFork, "sc-ico"),
    "Auschecken",
  );
}

/**
 * The machines with this project: each is asked at once whether it has the branch („Öffnen · schon ausgecheckt“) or
 * not („Auschecken“). A choice opens or makes the worktree space and jumps into it; errors stay in the row.
 */
function checkoutMenu(p: PullRequest, anchor: Element): void {
  const slug = ticketSlug;
  const key = shown;
  const body = h("div", { class: "sc-menu" });
  let close = () => {};
  // offline ones last: they can only be shown
  const machines: CheckoutMachine[] = laneServers(slug)
    .sort((a, b) => Number(b.online) - Number(a.online))
    .map((server) => ({ server, found: null, old: false, busy: false, error: "" }));
  const choose = async (m: CheckoutMachine) => {
    m.busy = true;
    m.error = "";
    draw();
    try {
      const r = await sc.branchCheckout(m.server.id, slug, p.branch);
      close();
      if (r.note && shown === key) {
        notice = `${m.server.label}: ${r.note}`;
        renderTicketLive();
      }
      openSession(m.server.id, r.pane);
    } catch (err) {
      // an older hollr: „Unbekannte Operation“
      if (errorText(err).includes("Unbekannte Operation")) m.old = true;
      else m.error = errorText(err);
    } finally {
      m.busy = false;
      draw();
    }
  };
  const row = (m: CheckoutMachine) => {
    const { server, found } = m;
    const there = !!found?.length;
    const [act, hint, disabled] = !server.online
      ? ["offline", "", true]
      : m.old
        ? ["hollr aktualisieren", "", true]
        : m.busy
          ? [there ? "öffnet …" : "checkt aus …", "", true]
          : found === null && !m.error
            ? ["prüft …", "", true]
            : [there ? "Öffnen" : "Auschecken", there ? "schon ausgecheckt" : "", false];
    return h(
      "div",
      { class: "co-item" },
      h(
        "button",
        {
          class: "sc-menu-row co-row",
          disabled,
          title: m.old ? `hollr auf ${server.label} aktualisieren – diese Version kann nicht auschecken.` : "",
          onclick: () => choose(m),
        },
        h("span", { class: "det-dot", "data-state": server.online ? "free" : "" }),
        h("span", { class: "sc-grow co-name" }, h("span", {}, server.label), hint ? h("span", { class: "det-cap" }, hint) : null),
        h("span", { class: disabled ? "sc-dim" : "co-act" }, act),
      ),
      m.error ? h("p", { class: "co-err", role: "alert" }, m.error) : null,
    );
  };
  const draw = () =>
    fill(
      body,
      ...machines.map(row),
      machines.length
        ? h("p", { class: "det-cap co-foot" }, "Neu: Worktree vom Stand auf origin, .env kopiert, Installation startet im Space.")
        : h("p", { class: "det-cap det-pad" }, "Kein Rechner hat dieses Projekt ausgecheckt."),
    );
  draw();
  close = popover(anchor, body, {
    title: h("header", { class: "sc-pop-title co-title" }, h("b", {}, "Auschecken auf …"), h("span", { class: "sc-dim mono", title: p.branch }, p.branch)),
  });
  for (const m of machines) {
    if (!m.server.online) continue;
    sc.branchCheckouts(m.server.id, slug, p.branch).then(
      (found) => {
        m.found = found;
        draw();
      },
      (err) => {
        if (errorText(err).includes("Unbekannte Operation")) m.old = true;
        else m.error = errorText(err);
        draw();
      },
    );
  }
}

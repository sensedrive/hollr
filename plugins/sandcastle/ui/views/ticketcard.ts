/**
 * Ticket cards of the „Tickets“ view (JIRA), drawn like the Laufplan's story cards (Recto sandcastle-tickets
 * „Kartenzustände“): a coloured head while something works or waits, key line, title, labels, the children bar,
 * a foot with progress, PR and how far the work is (live, in main), the place in the Laufplan and the drift boxes.
 * Cached per project and ticket key and rebuilt only when what they show changes; clicks go through the view via
 * `data-card` (`cardId`: the project and the key – JIRA keys of two projects may meet).
 */
import { h, icon } from "../dom";
import type { GrillView } from "../grill";
import { ICON } from "../icons";
import { type BuildLine, driftText, INFO_KINDS, initials, type LiveKind, liveState, typeIcon } from "../tickets";
import type { DriftItem, JiraTicket } from "../types";
import { grillBar } from "./grilling";
import { projectTag } from "./sidebar";

/** A card's `data-card`: the ticket's project and key. */
export const cardId = (slug: string, key: string) => `${slug}\u0001${key}`;

export function cardOf(id: string): { slug: string; key: string } {
  const at = id.indexOf("\u0001");
  return { slug: id.slice(0, at), key: id.slice(at + 1) };
}

/** A ticket's grill on its card: badge (`gegrillt ✓`, `gegrillt 4/7`, `wartet auf dich`, …), tone, where ("" = no line) and why it waits. */
export interface CardGrill {
  badge: string | null;
  tone: "waiting" | "running" | "done" | "queued" | "unknown";
  where: string;
  reason?: string | null;
}

/** The coloured first line: what works or waits on the ticket right now. */
export interface CardHead {
  tone: "work" | "wait" | "bad";
  icon: string;
  label: string;
  /** machine, time or step on the right */
  right: string;
}

export interface TicketCardInfo {
  /** the ticket's project (its tag after the key) */
  slug: string;
  t: JiraTicket;
  /** the children bar (`segs`) and the main PR */
  build: BuildLine;
  head?: CardHead;
  /** a live grill: its 7 steps replace the children bar */
  grill?: GrillView;
  /** what a waiting run or grill asks */
  note?: string | null;
  /** left part of the foot: „4/7 gemergt · workr“, „Schritt 3/7 · Spec/ADR-PR“ */
  foot: string;
  /** the role of the live run: „🔨 #446“, „🔍 Review“ */
  role?: { text: string; review: boolean };
  /** finished grill (artifacts or log) */
  grilled: boolean;
  /** its number in a Laufplan track */
  place?: { pos: number; text: string; started: boolean };
  /** locked: a child is being built */
  busy: boolean;
}

/** Lines a card shows per drift box; the rest is counted (the details list all). */
const MAX_LINES = 2;

const ROCKET =
  '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>';
const PULL = '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><path d="M6 9v12"/>';

/** How far the work is: live (rocket), in main / partly / not (merge). */
const LIVE_ICON: Record<LiveKind, string> = { live: ROCKET, partlive: ROCKET, main: ICON.gitMerge, partial: ICON.gitMerge, "not-main": ICON.gitMerge };

const cache = new Map<string, { sig: string; el: HTMLElement }>();

export function ticketCardEl(c: TicketCardInfo): HTMLElement {
  const t = c.t;
  const sig = JSON.stringify([t.summary, t.status, t.category, t.type, t.labels, t.assignee?.name, t.epic, t.drift, t.derived, t.inMain, t.released, t.prs, { ...c, t: null }]);
  const id = cardId(c.slug, t.key);
  const hit = cache.get(id);
  if (hit?.sig === sig) return hit.el;
  const el = build(c);
  cache.set(id, { sig, el });
  return el;
}

/** „⚠ JIRA hinkt …“ in orange (to apply) or „ℹ …“ in grey (only informs); null without items. */
function driftBox(items: DriftItem[], t: JiraTicket, info: boolean): HTMLElement | null {
  if (!items.length) return null;
  const more = items.length - MAX_LINES;
  return h(
    "div",
    { class: `tc-box ${info ? "tc-info" : "tc-drift"}` },
    icon(info ? ICON.info : ICON.alert, "tc-ico"),
    h(
      "span",
      {},
      ...items.slice(0, MAX_LINES).map((d) => h("span", { class: "tc-line" }, driftText(d, t.derived, t.released))),
      more > 0 ? h("span", { class: "tc-line tc-more" }, `+ ${more} weitere`) : null,
    ),
  );
}

function build(c: TicketCardInfo): HTMLElement {
  const t = c.t;
  const act = t.drift.filter((d) => !INFO_KINDS[d.kind]);
  const info = t.drift.filter((d) => INFO_KINDS[d.kind]);
  const live = liveState(t);
  const kids = t.family.children.length;
  const tone = c.head?.tone ?? (act.length ? "drift" : undefined);
  const pr = c.build.pr;
  const pills = [
    c.role ? h("span", { class: `tc-pill tc-role${c.role.review ? " review" : ""}` }, c.role.text) : null,
    // a PR is a link („#3550 gemergt“); the view opens `data-url` in the system browser instead of the card
    pr
      ? h(
          "a",
          { class: `tc-pill tc-pr pr-${pr.state}${pr.text.includes("CI ✗") ? " ci-failure" : ""}`, href: pr.url, "data-url": pr.url, title: "Pull Request auf GitHub öffnen" },
          icon(PULL, "tc-ico"),
          pr.text.replace(/^PR /, ""),
        )
      : null,
    live ? h("span", { class: `tc-pill tc-live live-${live.kind}`, title: live.tip }, icon(LIVE_ICON[live.kind], "tc-ico"), live.label) : null,
  ].filter((x): x is HTMLElement => !!x);
  return h(
    "article",
    {
      class: `card tc${c.busy ? " locked" : ""}${t.category === "done" ? " is-done" : ""}`,
      "data-card": cardId(c.slug, t.key),
      "data-tone": tone,
      tabindex: 0,
    },
    icon(ICON.grip, "tc-grip"),
    h(
      "div",
      { class: "tc-body" },
      c.head
        ? h("div", { class: "tc-head" }, icon(c.head.icon, "tc-ico"), h("b", {}, c.head.label), c.head.right ? h("span", { class: "tc-right" }, c.head.right) : null)
        : null,
      h(
        "div",
        { class: "tc-key" },
        h("span", { class: "tc-type", title: t.type, "aria-label": t.type }, typeIcon(t.type)),
        h("span", { class: "tc-keytext" }, t.key),
        Object.assign(projectTag(c.slug), { className: "sc-ptag tc-ptag" }),
        h("span", { class: "tc-grow" }),
        c.grilled ? h("span", { class: "tc-grilled", title: "gegrillt" }, icon(ICON.check, "tc-ico")) : null,
        t.assignee ? h("span", { class: "avatar", title: t.assignee.name }, initials(t.assignee.name)) : null,
      ),
      h("div", { class: "tc-title" }, t.summary),
      // the children count under the title (Recto sandcastle-alle-tickets: the key line carries the project tag)
      t.labels.length || t.epic || (kids && !c.head)
        ? h(
            "div",
            { class: "tc-labels" },
            ...t.labels.map((l) => h("span", { class: "tc-label" }, l)),
            t.epic ? h("span", { class: "tc-label epic", title: t.epic.key }, `Epic ${t.epic.summary || t.epic.key}`) : null,
            kids && !c.head ? h("span", { class: "tc-kids" }, `${kids} ${kids === 1 ? "Kind" : "Kinder"}`) : null,
          )
        : null,
      c.grill
        ? grillBar(c.grill)
        : c.build.segs.length
          ? h("span", { class: "segbar", role: "img", "aria-label": c.foot || "Fortschritt" }, ...c.build.segs.map((s) => h("span", { class: `seg ${s}` })))
          : null,
      c.note ? h("div", { class: "tc-box tc-note" }, icon(ICON.message, "tc-ico"), h("span", {}, c.note)) : null,
      c.foot || pills.length ? h("div", { class: "tc-foot" }, h("span", { class: "tc-foot-text" }, c.foot), ...pills) : null,
      c.place
        ? h(
            "div",
            { class: `tc-place${c.place.started ? " started" : ""}`, title: "Im Laufplan" },
            h("span", { class: "tc-num" }, c.place.pos),
            c.place.text,
          )
        : null,
      driftBox(act, t, false),
      driftBox(info, t, true),
    ),
  );
}

export const clearTicketCards = () => cache.clear();

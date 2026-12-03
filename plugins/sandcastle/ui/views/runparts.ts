/**
 * Pieces of the „Läufe und Logs“ detail shared by a run and a grill (Recto `sandcastle-laeufe`): the step timeline
 * (marker on a line, label, state, detail) and the „wartet auf dich“ banner with its „Antworten“.
 */
import { h, icon } from "../dom";
import { ICON } from "../icons";

export type StepState = "done" | "current" | "waiting" | "failed" | "skipped" | "todo" | "unknown";

export interface StepRow {
  label: string;
  state: StepState;
  /** right of the label: „erledigt“, „läuft“, „wartet auf dich“ … (empty for steps still to come) */
  stateText: string;
  /** a line under the label: what the step does now, why it failed */
  detail?: string | null;
  /** more under the label (the loop's progress bar) */
  extra?: Node | null;
}

const MARK: Partial<Record<StepState, string>> = { done: ICON.check, current: ICON.loader, waiting: ICON.hourglass, failed: ICON.x };

/** The steps as a vertical timeline; the current or waiting step is highlighted and marked for screen readers. */
export function stepList(title: string, rows: readonly StepRow[]): HTMLElement {
  return h(
    "section",
    { class: "rn-steps", "aria-label": title },
    h("h3", { class: "rn-cap" }, title),
    h(
      "ol",
      { class: "rn-step-list" },
      ...rows.map((s, i) => {
        const mark = MARK[s.state];
        return h(
          "li",
          { class: "rn-step", "data-state": s.state, "aria-current": s.state === "current" || s.state === "waiting" ? "step" : undefined },
          h("span", { class: "rn-step-mark", "aria-hidden": "true" }, mark ? icon(mark, "rn-ico") : s.state === "skipped" ? "–" : String(i + 1)),
          h(
            "span",
            { class: "rn-step-body" },
            h("span", { class: "rn-step-row" }, h("span", { class: "rn-step-label" }, s.label), h("span", { class: "rn-step-state" }, s.stateText)),
            s.detail ? h("span", { class: "rn-step-detail" }, s.detail) : null,
            s.extra ?? null,
          ),
        );
      }),
    ),
  );
}

/** „… wartet auf deine Antwort“: what waits, the agent's question, and „Antworten“ (opens the session) when it can. */
export function waitBanner(title: string, text: string, question: string | null, answer: (() => void) | null): HTMLElement {
  return h(
    "section",
    { class: "rn-banner", role: "status" },
    h(
      "div",
      { class: "rn-banner-row" },
      h("span", { class: "rn-banner-icon", "aria-hidden": "true" }, icon(ICON.bell, "rn-ico")),
      h("span", { class: "rn-banner-text" }, h("b", {}, title), h("span", {}, text)),
      answer ? h("button", { class: "btn primary rn-btn", onclick: answer }, icon(ICON.terminal, "rn-ico"), "Antworten") : null,
    ),
    question ? h("p", { class: "rn-question" }, icon(ICON.message, "rn-ico"), h("span", {}, question)) : null,
  );
}

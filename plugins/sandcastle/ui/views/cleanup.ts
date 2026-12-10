/**
 * „Aufräumen“ of an ended track run (Recto `sandcastle-alle-2` „Lauf aufräumen · Nachfrage“ and „· Zustände“): the
 * confirm that lists what the run left behind (gate `track-cleanup-check`), each step a checkbox, a step that would
 * lose work only with „Trotzdem verwerfen“; it closes at once and the machine works in the background. The lane shows
 * the job: „Räumt auf · 3 von 5“ with its step, or „Aufräumen hängt bei …“ with „Nochmal“, „Log“, „Verwerfen“.
 */
import { cleanUpTrack, dismissCleanup, retryCleanup } from "../actions";
import { sc } from "../api";
import { projectView } from "../derive";
import { fill, h, icon } from "../dom";
import { ICON } from "../icons";
import { cleanupNote, cleanupRequest, type PlanTrack } from "../plan";
import { errorText, projects, serverLabel, toast } from "../state";
import type { CleanupCheck, CleanupStepId, TrackCleanup } from "../types";
import { layer, logModal } from "./modal";

/** The confirm for the track's ended run; `state` names how it ended until the machine says it. */
export function cleanupConfirm(slug: string, server: string, track: string, state: string): void {
  const t = projectView(slug)
    .plan.find((m) => m.server.id === server)
    ?.tracks.find((x) => x.id === track);
  if (!t) return;
  const name = projects().find((p) => p.slug === slug)?.name ?? slug;
  const where = `${name} · Spur ${t.index} auf ${serverLabel(server)}`;
  const { el: overlay, close } = layer("");
  let check: CleanupCheck | null = null;
  let failed: string | null = null;
  const chosen = new Set<CleanupStepId>();
  const forced = new Set<CleanupStepId>();

  const go = h("button", { class: "btn sc-danger-fill", type: "button" }, icon(ICON.trash, "sc-ico"), "Aufräumen");
  go.addEventListener("click", () => {
    if (!check) return;
    const req = cleanupRequest(check.steps, chosen, forced);
    if (!req.steps.length) return;
    close();
    cleanUpTrack(slug, server, track, req.steps, req.force);
  });
  const sync = () => {
    go.toggleAttribute("disabled", !check || !cleanupRequest(check.steps, chosen, forced).steps.length);
  };
  const box = (on: boolean, set: (v: boolean) => void, label: string) => {
    const el = h("input", { type: "checkbox", checked: on, "aria-label": label });
    el.addEventListener("change", () => {
      set(el.checked);
      sync();
    });
    return el;
  };
  const toggle = (s: Set<CleanupStepId>, id: CleanupStepId) => (v: boolean) => (v ? s.add(id) : s.delete(id));

  const body = (): HTMLElement => {
    if (failed) return h("p", { class: "sc-clean-msg error" }, failed);
    if (!check) return h("p", { class: "sc-clean-msg sc-dim" }, "Prüft, was der Lauf angelegt hat …");
    if (!check.steps.length) return h("p", { class: "sc-clean-msg sc-dim" }, "Der Lauf hat nichts hinterlassen, das noch weg müsste.");
    return h(
      "ul",
      { class: "sc-clean-steps" },
      ...check.steps.map((s) =>
        h(
          "li",
          { class: "sc-clean-step" },
          box(chosen.has(s.id), toggle(chosen, s.id), s.title),
          h(
            "span",
            { class: "sc-clean-text" },
            h("b", {}, s.title),
            h("span", { class: "sc-cap" }, s.detail),
            s.loss
              ? h(
                  "span",
                  { class: "sc-clean-loss" },
                  h("span", {}, s.loss),
                  h("label", {}, box(forced.has(s.id), toggle(forced, s.id), `${s.title}: trotzdem verwerfen`), "Trotzdem verwerfen – sonst bleibt dieser Schritt aus"),
                )
              : null,
          ),
        ),
      ),
    );
  };
  const paint = () => {
    const reason = check?.endReason ?? state;
    fill(
      overlay,
      h(
        "div",
        { class: "modal sc-modal sc-clean", role: "dialog", "aria-modal": "true", "aria-label": `Lauf aufräumen · ${name} · Spur ${t.index}` },
        h(
          "header",
          { class: "sc-modal-head" },
          h("div", {}, h("h2", {}, "Lauf aufräumen"), h("span", { class: "sc-modal-sub" }, `${where} · ${reason.toLowerCase()}. Was der Lauf angelegt hat und jetzt weg soll:`)),
        ),
        h("div", { class: "sc-modal-body" }, body()),
        check?.steps.length
          ? h("p", { class: "sc-clean-note" }, "Läuft im Hintergrund – du kannst weiterarbeiten. Den Fortschritt zeigt die Spur; was schiefgeht, bleibt dort mit „Nochmal“ stehen.")
          : null,
        h("footer", { class: "sc-modal-foot" }, h("span", { class: "sc-grow" }), h("button", { class: "btn", type: "button", onclick: () => close() }, "Abbrechen"), go),
      ),
    );
    sync();
  };
  paint();
  sc.trackCleanupCheck(server, slug, track)
    .then((c) => {
      check = c;
      for (const s of c.steps) chosen.add(s.id);
    })
    .catch((err) => {
      failed = `${serverLabel(server)}: ${errorText(err)}`;
    })
    .finally(paint);
}

/** The job in the lane, where the track's note would be. */
export function cleanupBox(c: TrackCleanup): HTMLElement {
  const n = cleanupNote(c);
  return h(
    "div",
    { class: "sc-clean-box", "data-tone": n.tone },
    h("b", {}, n.head),
    h("span", { class: "sc-cap", title: n.text }, n.text),
    h("span", { class: "sc-clean-bar", role: "img", "aria-label": `${n.done} von ${n.of} Schritten erledigt` }, ...Array.from({ length: n.of }, (_, i) => h("span", { class: i < n.done ? "on" : "" }))),
  );
}

/** The lane's foot while the job lives: it works in the background, or failed and can go again, show its log, go. */
export function cleanupFoot(slug: string, t: Pick<PlanTrack, "server" | "id" | "index">, c: TrackCleanup): HTMLElement {
  if (c.phase !== "failed") return h("footer", { class: "sc-foot" }, h("span", { class: "sc-dim" }, "läuft im Hintergrund"));
  const server = t.server.id;
  const showLog = async () => {
    if (!c.log) {
      logModal(`Spur ${t.index}: Aufräumen fehlgeschlagen`, c.error ?? "", () => retryCleanup(slug, server, t.id));
      return;
    }
    try {
      const chunk = await sc.log(server, c.log);
      logModal(`Spur ${t.index}: Aufräumen fehlgeschlagen`, chunk.text, () => retryCleanup(slug, server, t.id));
    } catch (err) {
      toast(`${serverLabel(server)}: ${errorText(err)}`);
    }
  };
  return h(
    "footer",
    { class: "sc-foot" },
    h("button", { class: "btn small primary", type: "button", onclick: () => retryCleanup(slug, server, t.id) }, "Nochmal"),
    h("button", { class: "btn small", type: "button", onclick: showLog }, "Log"),
    h("button", { class: "btn small ghost", type: "button", onclick: () => dismissCleanup(slug, server, t.id) }, "Verwerfen"),
  );
}

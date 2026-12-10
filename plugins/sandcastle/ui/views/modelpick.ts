/**
 * The „Modell“ part of a start form (Recto sandcastle-details-3, sandcastle-neu-4): per session the model and
 * thinking level it starts with on the machine – marked „Vorgabe dieses Rechners“ when that is the machine's setting –
 * and, behind „Für diesen Start ändern“, a pick for this one start: a model search over omp's list and a level.
 */
import { fill, h } from "../dom";
import { choiceMark, choiceText, noPick, type SessionRole, startChoice } from "../startmodels";
import type { MachineModels, StartOverride } from "../types";

/** A form's pick, kept by the form across its repaints. */
export interface ModelPick {
  pick: StartOverride;
  /** the pick's fields are shown */
  open: boolean;
}

export const newModelPick = (): ModelPick => ({ pick: noPick(), open: false });

/**
 * `rows`: the sessions the form can start (a label only where there are several). `id` keeps the fields' ids apart,
 * `hint` says how long the pick holds.
 */
export function modelPart(m: MachineModels, rows: { role: SessionRole; label?: string }[], st: ModelPick, id: string, hint: string): HTMLElement {
  const lines = h("div", { class: `mdl-lines${rows.some((r) => r.label) ? " labelled" : ""}` });
  const fields = h("div", { class: "mdl-fields" });
  const paintLines = () =>
    fill(
      lines,
      ...rows.flatMap((r) => {
        const c = startChoice(m, r.role, st.pick);
        const mark = choiceMark(c);
        return [
          r.label ? h("span", { class: "mdl-role" }, r.label) : null,
          h("span", { class: "mdl-val" }, h("span", {}, choiceText(c, m.omp, m.auto)), mark ? h("span", { class: `mdl-mark${c.source === "start" ? " start" : ""}` }, mark) : null),
        ];
      }),
    );
  const paintFields = () => {
    if (!st.open) {
      fill(
        fields,
        h(
          "button",
          {
            class: "link small",
            type: "button",
            onclick: () => {
              st.open = true;
              paintFields();
              fields.querySelector("input")?.focus();
            },
          },
          "Für diesen Start ändern ›",
        ),
      );
      return;
    }
    const listId = `${id}-models`;
    const model = h("input", {
      type: "text",
      list: listId,
      value: st.pick.model,
      placeholder: "Modell suchen …",
      "aria-label": "Modell für diesen Start",
      autocomplete: "off",
      autocapitalize: "off",
      spellcheck: "false",
    });
    model.addEventListener("input", () => {
      st.pick.model = model.value.trim();
      paintLines();
    });
    // the machine answered without omp's list: the model is typed without suggestions, the levels are not known
    const levels = m.omp?.levels ?? [];
    const level = h("select", { "aria-label": "Thinking für diesen Start" }, h("option", { value: "" }, "Thinking: Standard"), ...levels.map((l) => h("option", { value: l }, `Thinking: ${l}`)));
    level.value = st.pick.effort;
    level.addEventListener("change", () => {
      st.pick.effort = level.value;
      paintLines();
    });
    fill(
      fields,
      h("div", { class: "mdl-pick" }, model, levels.length ? level : null, h("datalist", { id: listId }, ...(m.omp?.models ?? []).map((x) => h("option", { value: x.id }, `${x.name} · ${x.group}`)))),
      h("p", { class: "mdl-hint" }, hint),
      h(
        "button",
        {
          class: "link small",
          type: "button",
          onclick: () => {
            st.pick = noPick();
            st.open = false;
            paintLines();
            paintFields();
          },
        },
        "Zurück zur Vorgabe",
      ),
    );
  };
  paintLines();
  paintFields();
  return h("div", { class: "mdl" }, lines, fields);
}

/** Centred modals: the overlay every dialog sits in, and the one that shows a step's whole output. */
import { h, icon } from "../dom";
import { ICON } from "../icons";

/** An overlay that closes on a click beside its content and on Escape. */
export function layer(cls: string, onClose?: () => void): { el: HTMLElement; close: () => void } {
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

/** A failed step's output; `retry` adds „Erneut versuchen“, which closes the modal first. */
export function logModal(title: string, log: string, retry?: () => void): void {
  const { el: overlay, close } = layer("");
  overlay.append(
    h(
      "div",
      { class: "modal vm-log-modal", role: "dialog", "aria-modal": "true", "aria-label": title },
      h("header", { class: "vm-sheet-head" }, h("b", {}, title), h("button", { class: "btn ghost vm-x", "aria-label": "Schließen", onclick: () => close() }, icon(ICON.x, "vm-ic"))),
      h("pre", { class: "vm-step-log" }, log.trim() || "(kein Log)"),
      retry
        ? h(
            "div",
            { class: "btn-row end" },
            h(
              "button",
              {
                class: "btn small",
                onclick: () => {
                  close();
                  retry();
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

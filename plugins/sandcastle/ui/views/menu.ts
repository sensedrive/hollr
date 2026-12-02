/** A small action sheet (long press on a card): bottom sheet on phones, centred box elsewhere. */
import { h, isNarrow } from "../dom";

export interface MenuItem {
  label: string;
  disabled: boolean;
  run: () => unknown;
}

export function showMenu(title: string, items: MenuItem[]): void {
  const close = () => {
    overlay.remove();
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
  };
  const overlay = h(
    "div",
    { class: "overlay sheet", onclick: (e: Event) => e.target === overlay && close() },
    h(
      "div",
      { class: "menu", role: "menu" },
      h("div", { class: "menu-title" }, title),
      ...items.map((it) =>
        h(
          "button",
          {
            class: "menu-item",
            role: "menuitem",
            disabled: it.disabled,
            onclick: () => {
              close();
              it.run();
            },
          },
          it.label,
        ),
      ),
      h("button", { class: "menu-item cancel", onclick: close }, "Abbrechen"),
    ),
  );
  document.addEventListener("keydown", onKey);
  document.body.append(overlay);
}

/** Touch: long press opens the card's menu (narrow screens). Desktop: right click. Cards carry `data-card`. */
export function longPress(el: HTMLElement, menu: (id: string) => void): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  el.addEventListener(
    "touchstart",
    (e) => {
      if (!isNarrow()) return;
      const card = (e.target as Element).closest<HTMLElement>("[data-card]");
      const t = e.touches[0];
      if (!card || !t) return;
      const sx = t.clientX;
      const sy = t.clientY;
      const cancel = () => {
        clearTimeout(timer);
        el.removeEventListener("touchmove", onMove);
        el.removeEventListener("touchend", cancel);
      };
      const onMove = (ev: TouchEvent) => {
        const p = ev.touches[0];
        if (p && Math.hypot(p.clientX - sx, p.clientY - sy) > 8) cancel();
      };
      timer = setTimeout(() => {
        cancel();
        navigator.vibrate?.(10);
        // the click that ends the press must not open the details too
        const swallow = (ev: Event) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        window.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 600);
        menu(card.dataset.card ?? "");
      }, 450);
      el.addEventListener("touchmove", onMove, { passive: true });
      el.addEventListener("touchend", cancel);
    },
    { passive: true },
  );
  el.addEventListener("contextmenu", (e) => {
    const card = (e.target as Element).closest<HTMLElement>("[data-card]");
    if (!card) return;
    e.preventDefault();
    menu(card.dataset.card ?? "");
  });
}


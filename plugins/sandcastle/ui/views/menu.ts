/** Menus: the long press / right click on a card, and the anchored popover (a bottom sheet on phones) with its rows. */
import { h, icon, isNarrow } from "../dom";
import { ICON } from "../icons";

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

/** A popover next to `anchor` (desktop) or a bottom sheet (phone); closes on outside click and Escape. */
export function popover(anchor: Element | null, content: HTMLElement, opts: { title?: HTMLElement; sheet?: boolean } = {}): () => void {
  const sheet = isNarrow() || !anchor;
  const box = h("div", { class: `sc-pop${sheet ? " sheet" : ""}`, role: "dialog" }, sheet ? h("span", { class: "sc-handle" }) : null, opts.title ?? null, content);
  const overlay = h("div", { class: `sc-pop-overlay${sheet ? " dim" : ""}` }, box);
  let resized: ResizeObserver | undefined;
  const close = () => {
    overlay.remove();
    resized?.disconnect();
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
  };
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
  document.addEventListener("keydown", onKey);
  document.body.append(overlay);
  if (!sheet && anchor) {
    const r = anchor.getBoundingClientRect();
    box.style.left = `${Math.max(8, Math.min(window.innerWidth - box.offsetWidth - 8, r.right - 20))}px`;
    const place = () => {
      box.style.top = `${Math.max(8, Math.min(window.innerHeight - box.offsetHeight - 8, r.top))}px`;
    };
    place();
    // content that grows while open (the settings' model fields, their command) moves the box up instead of off screen
    resized = new ResizeObserver(place);
    resized.observe(box);
  }
  return close;
}

export function menuRow(ico: string, label: string, opts: { right?: string; danger?: boolean; disabled?: boolean; run?: () => void; chevron?: boolean } = {}): HTMLElement {
  return h(
    "button",
    { class: `sc-menu-row${opts.danger ? " danger" : ""}`, disabled: opts.disabled, onclick: opts.run },
    icon(ico, "sc-ico"),
    h("span", { class: "sc-grow" }, label),
    opts.right ? h("span", { class: "sc-dim" }, opts.right) : null,
    opts.chevron ? icon(ICON.chevRight, "sc-ico") : null,
  );
}

/**
 * Drag cards between drop targets and reorder them inside ordered targets (the per-machine Sandcastle lanes) –
 * mouse (pointer events, 5 px threshold) and touch (long press 350 ms, moving 8 px before that scrolls instead).
 * Cards carry `data-card="<n>"`, targets `data-column="<key>"`, a target's card list `data-list`.
 * A drop calls `onDrop(id, key, before)` with the card ids (`data-card`); `before` is the drop position in ordered
 * targets (null = end / unordered). `accepts` narrows the targets of a card (others neither light up nor take it);
 * `onStart`/`onEnd` frame a drag (the Laufplan fades what does not take the card). A touch long press let go without
 * moving calls `onHold(id)` instead (the card's menu). Esc or letting go outside a target cancels; the click after a
 * drag is swallowed (cf. desktop/src/lib/sortable.ts).
 */

export interface DragOptions {
  canDrag(id: string): boolean;
  onDrop(id: string, to: string, before: string | null): void;
  /** targets whose order matters (a drop shows a position line there) */
  ordered(key: string): boolean;
  /** what scrolls near the screen edges (sideways) and near its own top and bottom (default: root) */
  scroller?: HTMLElement;
  /** text on the position line („wird Nr. 2“) */
  lineLabel?(key: string, before: string | null): string;
  /** touch: long press released in place */
  onHold?(id: string): void;
  /** whether target `key` takes card `id` (default: every target) */
  accepts?(id: string, key: string): boolean;
  /** a drag began (the clone hangs under the pointer) */
  onStart?(id: string): void;
  /** the drag is over (dropped or cancelled), before `onDrop` */
  onEnd?(): void;
}

interface Active {
  id: string;
  card: HTMLElement;
  clone: HTMLElement;
  from: string;
  dx: number;
  dy: number;
  x: number;
  y: number;
  target: HTMLElement | null;
  before: string | null;
  frame: number;
}

let active: Active | null = null;

/** A drag is in progress (polling waits, the board doesn't re-render under the finger). */
export const dragging = () => active !== null;

const EDGE = 40;

export function enableDrag(root: HTMLElement, opts: DragOptions): () => void {
  const line = document.createElement("div");
  line.className = "drop-line";

  const columnOf = (el: Element | null) => el?.closest<HTMLElement>("[data-column]") ?? null;

  /** `touch`: the card hangs smaller below the finger, so what it is held over (a phone's track card) stays visible */
  function start(card: HTMLElement, x: number, y: number, touch = false) {
    const from = columnOf(card)?.dataset.column;
    if (!from) return;
    const rect = card.getBoundingClientRect();
    const clone = card.cloneNode(true) as HTMLElement;
    clone.classList.add("drag-clone");
    clone.style.width = `${touch ? Math.min(rect.width, 260) : rect.width}px`;
    document.body.append(clone);
    card.classList.add("drag-source");
    document.body.classList.add("is-dragging");
    const dx = touch ? Math.min(x - rect.left, 40) : x - rect.left;
    const dy = touch ? -18 : y - rect.top;
    active = { id: card.dataset.card ?? "", card, clone, from, dx, dy, x, y, target: null, before: null, frame: 0 };
    opts.onStart?.(active.id);
    move(x, y);
    active.frame = requestAnimationFrame(autoscroll);
  }

  function move(x: number, y: number) {
    if (!active) return;
    active.x = x;
    active.y = y;
    active.clone.style.transform = `translate(${x - active.dx}px, ${y - active.dy}px)`;
    const under = document.elementFromPoint(x, y);
    const over = under && root.contains(under) ? columnOf(under) : null;
    const key = over?.dataset.column;
    // the column it came from always takes it back (a reorder); others only when they accept it
    const col = over && key && (key === active.from || (opts.accepts?.(active.id, key) ?? true)) ? over : null;
    if (col !== active.target) {
      active.target?.classList.remove("drop-target");
      col?.classList.add("drop-target");
      active.target = col;
    }
    active.before = null;
    line.remove();
    if (col?.dataset.column && opts.ordered(col.dataset.column)) {
      const list = col.querySelector<HTMLElement>("[data-list]") ?? col;
      const cards = [...list.querySelectorAll<HTMLElement>("[data-card]")].filter((c) => c !== active?.card);
      const next = cards.find((c) => {
        const r = c.getBoundingClientRect();
        return r.top + r.height / 2 > y;
      });
      active.before = next?.dataset.card ?? null;
      line.dataset.label = opts.lineLabel?.(col.dataset.column, active.before) ?? "";
      // cards can sit deeper than the list (a track's numbered rows, linked groups): the line goes before the row
      let row: HTMLElement | null = next ?? null;
      while (row && row.parentElement !== list) row = row.parentElement;
      list.insertBefore(line, row);
    }
  }

  /** Scrolls the column list and the board when the finger is near an edge. */
  function autoscroll() {
    if (!active) return;
    const { x, y } = active;
    const list = active.target?.querySelector<HTMLElement>("[data-list]");
    if (list) {
      const r = list.getBoundingClientRect();
      if (y < r.top + EDGE) list.scrollTop -= 10;
      else if (y > r.bottom - EDGE) list.scrollTop += 10;
    }
    const side = opts.scroller ?? root;
    if (x < EDGE) side.scrollLeft -= 12;
    else if (x > window.innerWidth - EDGE) side.scrollLeft += 12;
    const box = side.getBoundingClientRect();
    if (box.height && y < box.top + EDGE) side.scrollTop -= 10;
    else if (box.height && y > box.bottom - EDGE) side.scrollTop += 10;
    if (y < EDGE) window.scrollBy(0, -10);
    else if (y > window.innerHeight - EDGE) window.scrollBy(0, 10);
    active.frame = requestAnimationFrame(autoscroll);
  }

  function end(drop: boolean) {
    const a = active;
    if (!a) return;
    active = null;
    cancelAnimationFrame(a.frame);
    a.clone.remove();
    line.remove();
    a.card.classList.remove("drag-source");
    a.target?.classList.remove("drop-target");
    document.body.classList.remove("is-dragging");
    opts.onEnd?.();
    // the click that follows the release must not open the card
    const swallow = (e: Event) => {
      e.stopPropagation();
      e.preventDefault();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 400);
    const to = a.target?.dataset.column;
    if (!drop || !to) return;
    if (to !== a.from) opts.onDrop(a.id, to, opts.ordered(to) ? a.before : null);
    else if (opts.ordered(to)) {
      // dropped where it already was: nothing to do
      let next = a.card.nextElementSibling as HTMLElement | null;
      while (next && !next.dataset.card) next = next.nextElementSibling as HTMLElement | null;
      const current = next?.dataset.card ?? null;
      if (current !== a.before) opts.onDrop(a.id, to, a.before);
    }
  }

  // ---- mouse / pen
  function onPointerDown(e: PointerEvent) {
    if (e.pointerType === "touch" || e.button !== 0) return;
    const card = (e.target as Element).closest<HTMLElement>("[data-card]");
    if (!card || !root.contains(card) || !opts.canDrag(card.dataset.card ?? "")) return;
    // the press must not start a text selection that the drag would then drag across the board (the click follows)
    e.preventDefault();
    const sx = e.clientX;
    const sy = e.clientY;
    // once cancelled (Esc) the gesture stays dead until the button goes up
    let started = false;
    const onMove = (ev: PointerEvent) => {
      if (!started && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 5) {
        started = true;
        start(card, ev.clientX, ev.clientY);
      } else if (started) move(ev.clientX, ev.clientY);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      end(true);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  // ---- touch: long press, then the page must not scroll
  function onTouchStart(e: TouchEvent) {
    const t = e.touches[0];
    if (e.touches.length !== 1 || !t) return;
    const card = (e.target as Element).closest<HTMLElement>("[data-card]");
    if (!card || !root.contains(card) || !opts.canDrag(card.dataset.card ?? "")) return;
    const sx = t.clientX;
    const sy = t.clientY;
    let lx = sx;
    let ly = sy;
    const timer = setTimeout(() => {
      navigator.vibrate?.(10);
      start(card, lx, ly, true);
    }, 350);
    const onMove = (ev: TouchEvent) => {
      const p = ev.touches[0];
      if (!p) return;
      lx = p.clientX;
      ly = p.clientY;
      if (active) {
        ev.preventDefault();
        move(lx, ly);
      } else if (Math.hypot(lx - sx, ly - sy) > 8) cleanup();
    };
    const onEnd = (ev: TouchEvent) => {
      cleanup();
      if (active) {
        ev.preventDefault();
        const held = !!opts.onHold && Math.hypot(lx - sx, ly - sy) < 8;
        const id = active.id;
        end(ev.type === "touchend" && !held);
        if (held && ev.type === "touchend") opts.onHold?.(id);
      }
    };
    function cleanup() {
      clearTimeout(timer);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    }
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape" && active) end(false);
  }

  root.addEventListener("pointerdown", onPointerDown);
  root.addEventListener("touchstart", onTouchStart, { passive: true });
  window.addEventListener("keydown", onKey);
  return () => {
    root.removeEventListener("pointerdown", onPointerDown);
    root.removeEventListener("touchstart", onTouchStart);
    window.removeEventListener("keydown", onKey);
    end(false);
  };
}

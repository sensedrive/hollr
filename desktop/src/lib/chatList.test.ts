import { describe, expect, test } from "bun:test";
import { chatItems, dayGroup, fold, groupChats, ownTitle, togglePin, type ChatGroup, type ChatItem } from "./chatList";
import { applyChanges, emptyShared, normalize } from "./sharedState";

// local time: the groups follow the calendar day on this computer
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const NOW = at(2026, 11, 30, 10);
const item = (server: string, id: string | undefined, title: string, when: number): ChatItem =>
  ({ server, id, title, ompTitle: title, at: when, ...(id ? {} : { pane: `p-${title}` }) });
const keys = (groups: ChatGroup[]) => groups.map((g) => [g.key, g.items.map((c) => c.id ?? c.pane)]);

describe("dayGroup", () => {
  test("by local calendar day, not by 24 h", () => {
    expect(dayGroup(at(2026, 11, 30, 0, 0), NOW)).toBe("today");
    expect(dayGroup(at(2026, 11, 29, 23, 59), NOW)).toBe("yesterday");
    expect(dayGroup(at(2026, 11, 29, 0, 0), NOW)).toBe("yesterday");
    expect(dayGroup(at(2026, 11, 28, 23, 0), NOW)).toBe("week");
  });
  test("„Letzte 7 Tage“ is today and the six days before", () => {
    expect(dayGroup(at(2026, 11, 24, 0, 0), NOW)).toBe("week");
    expect(dayGroup(at(2026, 11, 23, 23, 59), NOW)).toBe("older");
  });
  test("across a month boundary", () => {
    expect(dayGroup(at(2026, 11, 30, 8), at(2026, 12, 1, 9))).toBe("yesterday");
  });
});

describe("groupChats", () => {
  const items = [
    item("a", "old", "Alt", at(2026, 10, 1)),
    item("a", "y", "Gestern", at(2026, 11, 29)),
    item("a", "t1", "Früh", at(2026, 11, 30, 8)),
    item("a", "t2", "Spät", at(2026, 11, 30, 9)),
    item("a", undefined, "Neu", 0),
    item("b", "w", "Woche", at(2026, 11, 26)),
    item("b", "pb", "Pin B", at(2026, 1, 1)),
    item("a", "pa1", "Pin A1", at(2026, 11, 30, 9)),
    item("a", "pa2", "Pin A2", at(2026, 1, 1)),
  ];
  const pins = { a: ["pa2", "pa1", "gone"], b: ["pb"] };

  test("pinned first (by server, then pin order), then by day, newest first; fresh chats lead „Heute“", () => {
    expect(keys(groupChats(items, pins, ["b", "a"], "", NOW))).toEqual([
      ["pinned", ["pb", "pa2", "pa1"]],
      ["today", ["p-Neu", "t2", "t1"]],
      ["yesterday", ["y"]],
      ["week", ["w"]],
      ["older", ["old"]],
    ]);
  });
  test("a pin is per server: the same id elsewhere is not pinned", () => {
    expect(keys(groupChats([item("b", "pa1", "x", at(2026, 11, 30, 9))], pins, ["a", "b"], "", NOW))).toEqual([["today", ["pa1"]]]);
  });
  test("search keeps the groups, drops empty ones, ignores case and accents", () => {
    expect(keys(groupChats(items, pins, ["a", "b"], "  PIN ", NOW))).toEqual([["pinned", ["pa2", "pa1", "pb"]]]);
    expect(keys(groupChats([item("a", "u", "Über Äpfel", 1)], {}, ["a"], "uber ap", NOW))).toEqual([["older", ["u"]]]);
    expect(fold("Crème Brûlée")).toBe("creme brulee");
  });
});

describe("chatItems", () => {
  test("own titles win; an open pane the list doesn't know is a fresh chat", () => {
    const out = chatItems([{
      server: "a",
      chats: [{ id: "c1", title: "omp", at: 5, pane: "p1" }, { id: "c2", title: "zwei", at: 4 }],
      open: [{ pane: "p1", title: "x" }, { pane: "p9", title: "Neuer Chat" }],
      titles: { c1: "Meiner" },
    }]);
    expect(out).toEqual([
      { server: "a", id: "c1", pane: "p1", title: "Meiner", ompTitle: "omp", at: 5 },
      { server: "a", id: "c2", pane: undefined, title: "zwei", ompTitle: "zwei", at: 4 },
      { server: "a", pane: "p9", title: "Neuer Chat", ompTitle: "Neuer Chat", at: 0 },
    ]);
  });
});

describe("pins and titles", () => {
  test("togglePin puts a new pin in front, takes an old one out", () => {
    expect(togglePin(["a", "b"], "c")).toEqual(["c", "a", "b"]);
    expect(togglePin(["a", "b"], "a")).toEqual(["b"]);
  });
  test("ownTitle: empty or omp's own title resets, control characters become spaces, at most 120", () => {
    expect(ownTitle("  ", "omp")).toBe(null);
    expect(ownTitle(" omp ", "omp")).toBe(null);
    expect(ownTitle("a\tb ", "omp")).toBe("a b");
    expect(ownTitle("x".repeat(200), "omp")?.length).toBe(120);
  });
  test("the shared doc keeps chatPins and chatTitles, drops malformed ones, works without them", () => {
    expect(normalize({}).chatPins).toEqual([]);
    expect(normalize({}).chatTitles).toEqual({});
    const doc = normalize({ chatPins: ["a", "b"], chatTitles: { a: "Eins", b: 2 } });
    expect(doc.chatPins).toEqual(["a", "b"]);
    expect(doc.chatTitles).toEqual({ a: "Eins" });
    expect(normalize({ chatPins: [1] }).chatPins).toEqual([]);
    const next = applyChanges(emptyShared(), [{ path: ["chatPins"], value: ["x"] }, { path: ["chatTitles", "x"], value: "T" }]);
    expect(applyChanges(next, [{ path: ["chatTitles", "x"], value: null }]).chatTitles).toEqual({});
    expect(next.chatPins).toEqual(["x"]);
  });
});

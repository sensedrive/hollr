import { expect, test } from "bun:test";
import { append, interleave, PANES, PER_PANE } from "./transcript";
import type { Entry } from "./conversation";

const e = (at: number, text = `t${at}`): Entry => ({ who: "user", text, at });

test("lines go before the first item that is newer, the rest after the last", () => {
  const items = [{ id: "a", at: 10 }, { id: "b" }, { id: "c", at: 30 }];
  const { before, after } = interleave(items, [e(35), e(5), e(20), e(25)]);
  expect(before.get("a")).toEqual([e(5)]);
  expect(before.get("b")).toBeUndefined();
  expect(before.get("c")).toEqual([e(20), e(25)]);
  expect(after).toEqual([e(35)]);
});

test("kept transcripts are capped per session and by sessions", () => {
  let all: Record<string, Entry[]> = {};
  for (let i = 0; i < PER_PANE + 5; i++) all = append(all, "s|1", e(i));
  expect(all["s|1"].length).toBe(PER_PANE);
  expect(all["s|1"][0].at).toBe(5);
  for (let p = 0; p < PANES; p++) all = append(all, `s|p${p}`, e(1000 + p));
  expect(Object.keys(all).length).toBe(PANES);
  expect("s|1" in all).toBe(false);
});

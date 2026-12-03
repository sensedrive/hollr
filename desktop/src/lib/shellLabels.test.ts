import { describe, expect, test } from "bun:test";
import { spaceHue, spaceSlot } from "./shellLabels";

describe("spaceSlot", () => {
  // pinned: the phone (Theme.identity) computes the same slots – a change here recolors every space on both
  test("same slots as on iOS", () => {
    expect(["hollr", "tendr", "magicfink", "dotfiles", "kasse"].map(spaceSlot)).toEqual([2, 6, 3, 4, 0]);
  });

  test("the main spaces get different colors", () => {
    expect(new Set(["hollr", "tendr", "magicfink", "dotfiles"].map(spaceHue)).size).toBe(4);
  });

  test("case does not change the color", () => {
    expect(spaceSlot("Hollr")).toBe(spaceSlot("hollr"));
  });
});

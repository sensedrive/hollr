import { describe, expect, test } from "bun:test";
import { machineLabels, spaceHue, spaceSlot } from "./shellLabels";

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

describe("machineLabels", () => {
  test("initials where they are unique", () => {
    expect(machineLabels(["workr", "mac-mini", "build-01"])).toEqual(["wr", "mm", "b1"]);
  });

  test("the part that tells two machines apart where initials collide", () => {
    expect(machineLabels(["MacBook-Pro16", "MacBook-Pro14", "workr"])).toEqual(["p16", "p14", "wr"]);
    expect(machineLabels(["mac-mini", "mac-mega"])).toEqual(["mi", "me"]);
  });

  test("two machines with one name are numbered", () => {
    expect(machineLabels(["workr", "workr"])).toEqual(["wr1", "wr2"]);
  });
});

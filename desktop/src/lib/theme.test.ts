import { describe, expect, test } from "bun:test";
import { LIGHT, migrateLightTheme, named } from "./theme";

describe("migrateLightTheme", () => {
  test("moves the old stored default to Hollr Hell once", () => {
    expect(migrateLightTheme({ lightTheme: "Catppuccin Latte", zoom: 1 }, false)).toEqual({ lightTheme: "Hollr Hell", zoom: 1 });
  });
  test("keeps Catppuccin Latte chosen after the migration", () => {
    expect(migrateLightTheme({ lightTheme: "Catppuccin Latte" }, true).lightTheme).toBe("Catppuccin Latte");
  });
  test("keeps any other stored choice", () => {
    expect(migrateLightTheme({ lightTheme: "GitHub Light" }, false).lightTheme).toBe("GitHub Light");
  });
  test("the new default exists as the first light palette", () => {
    expect(LIGHT[0].name).toBe("Hollr Hell");
    expect(named("Hollr Hell")?.dark).toBe(false);
  });
});

import { describe, expect, test } from "bun:test";
import { commandOf, permissionOf } from "../src/lib/views/inbox/parts";

describe("permissionOf", () => {
  test("Claude's permission dialog: Yes / Yes, and don't ask again … / No", () => {
    expect(permissionOf(["Yes", "Yes, and don't ask again for bun commands in /x", "No, and tell Claude what to do differently (esc)"]))
      .toEqual({ allow: 0, always: 1, deny: 2 });
  });
  test("German words, no always option", () => {
    expect(permissionOf(["Ablehnen", "Erlauben"])).toEqual({ allow: 1, always: -1, deny: 0 });
    expect(permissionOf(["Immer erlauben", "Erlauben", "Ablehnen"])).toEqual({ allow: 1, always: 0, deny: 2 });
  });
  test("an ordinary question stays one: no deny word, too many options, words inside other words", () => {
    expect(permissionOf(["Als Fragment ablegen", "In jede Seite kopieren"])).toBeUndefined();
    expect(permissionOf(["Yes", "Maybe"])).toBeUndefined();
    expect(permissionOf(["Yes", "No", "a", "b", "c"])).toBeUndefined();
    expect(permissionOf(["Yesterday's build", "Nothing"])).toBeUndefined();
  });
});

describe("commandOf", () => {
  test("Claude's dialog text: heading and closing question go", () => {
    expect(commandOf("Bash command\nbun run db:migrate --env staging\nMigration auf staging\n\nDo you want to proceed?"))
      .toEqual({ command: "bun run db:migrate --env staging", note: "Migration auf staging" });
  });
  test("one line with a code span", () => {
    expect(commandOf("`rm -rf build` ausführen? Räumt den Build auf")).toEqual({ command: "rm -rf build", note: "Räumt den Build auf" });
  });
  test("plain text stays whole", () => {
    expect(commandOf("Datei löschen?")).toEqual({ command: "Datei löschen?", note: undefined });
  });
});

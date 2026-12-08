import { describe, expect, test } from "bun:test";
import {
  FAILS_BEFORE_CHECK,
  HerdrKeeper,
  herdrRunning,
  localeOf,
  RETRY_MS,
  serverEnv,
  systemdRunArgs,
} from "../src/herdrserver";

describe("herdr comes up with Hollr", () => {
  test("started only when herdr says it isn't running, at most once per RETRY_MS", async () => {
    let state: boolean | null = false;
    let now = 1_000_000;
    let starts = 0;
    const keeper = new HerdrKeeper(
      async () => state,
      () => {
        starts++;
        return true;
      },
      () => now,
    );
    await keeper.ensure();
    expect(starts).toBe(1);
    // still coming up: no second start right away
    await keeper.ensure();
    expect(starts).toBe(1);
    now += RETRY_MS;
    await keeper.ensure();
    expect(starts).toBe(2);
    // running, or not known (herdr missing, no answer): nothing to start
    now += RETRY_MS;
    state = true;
    await keeper.ensure();
    state = null;
    await keeper.ensure();
    expect(starts).toBe(2);
  });

  test("a failing poll looks only after FAILS_BEFORE_CHECK in a row; a good one resets the count", async () => {
    let asked = 0;
    const keeper = new HerdrKeeper(
      async () => {
        asked++;
        return true;
      },
      () => true,
    );
    for (let i = 1; i < FAILS_BEFORE_CHECK; i++) await keeper.polled(false);
    await keeper.polled(true);
    for (let i = 1; i < FAILS_BEFORE_CHECK; i++) await keeper.polled(false);
    expect(asked).toBe(0);
    await keeper.polled(false);
    expect(asked).toBe(1);
  });

  test("herdrRunning reads `status server --json`; anything else is unknown", async () => {
    expect(await herdrRunning(async () => ({ status: "running", running: true }))).toBe(true);
    expect(await herdrRunning(async () => ({ status: "not_running", running: false }))).toBe(false);
    expect(await herdrRunning(async () => "status: running")).toBeNull();
    expect(
      await herdrRunning(async () => {
        throw new Error("no herdr");
      }),
    ).toBeNull();
  });
});

describe("the server's environment", () => {
  test("a UTF-8 locale: the watcher's own, else the Mac's region, else en_US", () => {
    expect(localeOf({ LANG: "de_DE.UTF-8" }, "en_GB")).toBe("de_DE.UTF-8");
    expect(localeOf({}, "de_DE\n")).toBe("de_DE.UTF-8");
    expect(localeOf({}, "de_DE@rg=atzzzz")).toBe("de_DE.UTF-8");
    expect(localeOf({}, "de")).toBe("en_US.UTF-8");
    expect(localeOf({}, null)).toBe("en_US.UTF-8");
  });

  test("launchd's bare environment gets locale, login shell and home; set values stay", () => {
    const facts = { appleLocale: "de_DE", shell: "/bin/zsh", home: "/Users/m" };
    expect(serverEnv({ PATH: "/usr/bin", X: undefined }, facts)).toEqual({
      PATH: "/usr/bin",
      LANG: "de_DE.UTF-8",
      SHELL: "/bin/zsh",
      HOME: "/Users/m",
    });
    expect(serverEnv({ SHELL: "/bin/bash", HOME: "/h" }, facts)).toMatchObject({
      SHELL: "/bin/bash",
      HOME: "/h",
    });
  });

  test("on systemd its own unit, with the environment it needs and `herdr server` last", () => {
    const args = systemdRunArgs("/h/.local/bin/herdr", {
      PATH: "/h/.local/bin:/usr/bin",
      LANG: "C.UTF-8",
      HOME: "/h",
      X: "y",
    });
    expect(args.slice(0, 4)).toEqual(["--user", "--quiet", "--collect", "--unit=herdr-server"]);
    expect(args).toContain("--working-directory=/h");
    expect(args).toContain("--setenv=PATH=/h/.local/bin:/usr/bin");
    expect(args).toContain("--setenv=LANG=C.UTF-8");
    expect(args.some((a) => a.includes("X=y"))).toBe(false);
    expect(args.slice(-2)).toEqual(["/h/.local/bin/herdr", "server"]);
  });
});

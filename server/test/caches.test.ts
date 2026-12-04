import { describe, expect, test } from "bun:test";
import { cleanRefusal, findCaches, oldBrowsers, parseDuK } from "../src/caches";

describe("findCaches", () => {
  const home = "/Users/m";
  const there = new Set([
    "/Users/m/.bun/install/cache",
    "/Users/m/Library/Caches/Homebrew",
    "/Users/m/.cargo/registry",
    "/Users/m/Library/Developer/Xcode/DerivedData",
    "/Users/m/.cache/uv",
    "/Users/m/Library/Caches/ms-playwright",
    "/Users/m/.cache/pip",
  ]);
  const installed = new Set(["bun", "brew", "cargo", "uv"]);
  const found = findCaches({
    home,
    mac: true,
    exists: (p) => there.has(p),
    bin: (n) => (installed.has(n) ? `/bin/${n}` : undefined),
    list: () => ["chromium-1155", "chromium-1169", "ffmpeg-1011", ".links"],
  });
  const by = new Map(found.map((c) => [c.id, c]));

  test("only what exists here, in the platform's folders", () => {
    expect(found.map((c) => c.id)).toEqual(["bun", "brew", "derived", "cargo", "uv", "playwright"]);
    // ~/.cache/pip is Linux's folder, the Mac keeps pip's in ~/Library/Caches
    expect(by.has("pip")).toBe(false);
  });

  test("the tool's own command, shown as it runs", () => {
    expect(by.get("bun")?.command).toBe("bun pm cache rm");
    expect(by.get("brew")?.command).toBe("brew cleanup -s");
    expect(by.get("uv")?.command).toBe("uv cache clean");
  });

  test("without a command it is only shown, with why", () => {
    expect(by.get("derived")).toMatchObject({
      command: null,
      showOnly: expect.stringContaining("Xcode"),
    });
    expect(by.get("cargo")).toMatchObject({
      command: null,
      showOnly: expect.stringContaining("cargo-cache"),
    });
    expect(by.get("playwright")?.command).toBeNull();
    expect(by.get("playwright")?.old).toEqual(["chromium-1155"]);
  });

  test("a missing tool makes its cache show-only", () => {
    const linux = findCaches({
      home: "/home/u",
      mac: false,
      exists: (p) => p === "/home/u/.npm/_cacache",
      bin: () => undefined,
    });
    expect(linux).toEqual([
      expect.objectContaining({ id: "npm", command: null, showOnly: "npm ist nicht installiert" }),
    ]);
  });
});

describe("oldBrowsers", () => {
  test("every revision older than the newest of its kind", () => {
    expect(
      oldBrowsers([
        "chromium-1140",
        "chromium-1155",
        "chromium_headless_shell-1155",
        "firefox-1466",
        "webkit-2104",
        "webkit-2083",
        "x",
      ]),
    ).toEqual(["chromium-1140", "webkit-2083"]);
    expect(oldBrowsers([])).toEqual([]);
  });
});

describe("parseDuK", () => {
  test("du -sk's first column in bytes", () => {
    expect(parseDuK("282456\t/Users/m/.bun/install/cache\n")).toBe(282456 * 1024);
    expect(parseDuK("")).toBeNull();
    expect(parseDuK("du: cannot read")).toBeNull();
  });
});

describe("cleanRefusal", () => {
  test("only with a command", () => {
    expect(cleanRefusal({ command: "bun pm cache rm" })).toBeNull();
    expect(cleanRefusal({ command: null, showOnly: "cargo-cache ist nicht installiert" })).toBe(
      "cargo-cache ist nicht installiert",
    );
  });
});

// Mole is not installed on the Mac this was written on: the outputs below follow Mole 1.75's source (bin/purge.sh,
// lib/clean/project.sh, bin/clean.sh: the `[DRY RUN]` lines, `bytes_to_human`, the clean-list.txt writer) and the
// README's examples – not a captured run.
import { describe, expect, test } from "bun:test";
import { moleRefusal } from "../src/caches";
import {
  moleSize,
  moleVersion,
  parseCleanList,
  parsePurge,
  purgeBeyond,
  stripAnsi,
  systemSkipped,
} from "../src/mole";

const E = String.fromCharCode(27);
const PURGE_OUT = [
  `${E}[0;35mPurge Project Artifacts${E}[0m`,
  `${E}[1;33m○ DRY RUN MODE${E}[0m, No project artifacts will be removed`,
  "",
  `${E}[0;32m✓${E}[0m [DRY RUN] ~/projects/hollr/desktop/src-tauri/target${E}[0m, ${E}[0;31m12.03GB${E}[0m`,
  `${E}[0;32m✓${E}[0m [DRY RUN] ~/projects/tendr/node_modules${E}[0m, ${E}[0;31m1.76GB${E}[0m`,
  `${E}[0;32m✓${E}[0m [DRY RUN] ~/projects/tendr/apps/backoffice/dist${E}[0m, ${E}[1;33m31.2MB${E}[0m`,
  `${E}[0;32m✓${E}[0m [DRY RUN] [cloud] ~/Documents/site, with comma/node_modules${E}[0m, ${E}[1;33m186.0MB${E}[0m`,
  `${E}[0;32m✓${E}[0m [DRY RUN] ~/projects/x/build${E}[0m, unknown`,
  "",
  "======================================================================",
  "Dry run complete - no changes made",
  "Would free approximately: 14.00GB + 1 unmeasured | Items: 5 | Free: 284.3GB",
  "======================================================================",
].join("\n");

const CLEAN_LIST = `# Mole Cleanup Preview - 2026-12-04 15:10:02
#
# How to protect files:
# 1. Run mo clean --whitelist and press Enter to save your selections

=== User essentials ===
/Users/m/Library/Caches/com.spotify.client  # 2.40GB, 18 items
/Users/m/Library/Caches/com.spotify.client/Data  # 1.20GB, counted under /Users/m/Library/Caches/com.spotify.client
/Users/m/Library/Logs/DiagnosticReports  # 12.8MB, 7 items
/Users/m/.Trash  # 340.0MB, 9 items

=== Browsers ===
/Users/m/Library/Caches/BraveSoftware  # 1.10GB
/Users/m/Library/Caches/com.apple.Safari  # size unknown

=== Developer tools ===

# ============================================
# Summary
# ============================================
# Potential cleanup: 3.85GB
# Items: 37
# Categories: 2
`;

describe("Mole's output", () => {
  test("sizes: decimal units, unknown", () => {
    expect(moleSize("12.03GB")).toBe(12_030_000_000);
    expect(moleSize("186.0MB")).toBe(186_000_000);
    expect(moleSize("12KB")).toBe(12_000);
    expect(moleSize("512B")).toBe(512);
    expect(moleSize("3.27GB+")).toBe(3_270_000_000);
    expect(moleSize("unknown")).toBeNull();
  });

  test("purge --dry-run: one item per [DRY RUN] line, kind from the folder, cloud marked, commas in paths kept", () => {
    const items = parsePurge(PURGE_OUT);
    expect(items.map((i) => i.path)).toEqual([
      "~/projects/hollr/desktop/src-tauri/target",
      "~/projects/tendr/node_modules",
      "~/projects/tendr/apps/backoffice/dist",
      "~/Documents/site, with comma/node_modules",
      "~/projects/x/build",
    ]);
    expect(items[0]).toMatchObject({
      name: "target",
      kind: "build",
      size: 12_030_000_000,
      cloud: false,
    });
    expect(items[1]).toMatchObject({ kind: "deps", size: 1_760_000_000 });
    expect(items[3]).toMatchObject({ cloud: true, kind: "deps" });
    expect(items[4]?.size).toBeNull();
    expect(parsePurge("No artifacts found to purge")).toEqual([]);
  });

  test("clean-list.txt: sections with items and sizes, nested rows not counted twice, the Trash found", () => {
    const p = parseCleanList(CLEAN_LIST, "/Users/m");
    expect(p.sections).toEqual([
      {
        name: "User essentials",
        items: 18 + 7 + 9,
        size: 2_400_000_000 + 12_800_000 + 340_000_000,
        unknown: 0,
      },
      { name: "Browsers", items: 2, size: 1_100_000_000, unknown: 1 },
    ]);
    expect(p.trash).toEqual({ size: 340_000_000, items: 9 });
    expect(p.total).toBe(3_852_800_000);
    expect(
      parseCleanList(CLEAN_LIST.replace("/Users/m/.Trash  # 340.0MB, 9 items\n", ""), "/Users/m")
        .trash,
    ).toBeNull();
  });

  test("the system-level part skipped without sudo, the version", () => {
    expect(
      systemSkipped(
        `  ${E}[0;90m◎ System caches need sudo, run sudo -v && mo clean --dry-run for full preview`,
      ),
    ).toBe(true);
    expect(systemSkipped("  • System-level cleanup skipped, requires sudo")).toBe(true);
    expect(systemSkipped("  • System-level cleanup enabled, sudo session active")).toBe(false);
    expect(moleVersion("Mole version 1.75.0\n")).toBe("1.75.0");
    expect(stripAnsi(`${E}[0;31m1.2GB${E}[0m`)).toBe("1.2GB");
  });

  test("purgeBeyond: what a fresh preview has beyond the confirmed list (cloud ones --yes skips)", () => {
    const items = parsePurge(PURGE_OUT);
    const confirmed = items.filter((i) => !i.cloud).map((i) => i.path);
    expect(purgeBeyond(confirmed, items)).toEqual([]);
    expect(purgeBeyond(confirmed.slice(1), items)).toEqual([
      "~/projects/hollr/desktop/src-tauri/target",
    ]);
  });
});

describe("moleRefusal", () => {
  const items = parsePurge(PURGE_OUT);
  const all = items.filter((i) => !i.cloud).map((i) => i.path);
  const mole = {
    installed: true,
    brew: true,
    purge: { at: 1, items },
    clean: { at: 1, preview: parseCleanList(CLEAN_LIST, "/Users/m"), systemSkipped: true },
  };

  test("only on a Mac, only known jobs", () => {
    expect(moleRefusal("mole-clean", mole, [], false)).toContain("macOS");
    expect(moleRefusal("mole-uninstall", mole, [], true)).toContain("Unbekannt");
  });

  test("install: only when missing and Homebrew is there", () => {
    expect(moleRefusal("mole-install", mole, [], true)).toContain("schon installiert");
    expect(moleRefusal("mole-install", { installed: false, brew: false }, [], true)).toContain(
      "Homebrew",
    );
    expect(moleRefusal("mole-install", { installed: false, brew: true }, [], true)).toBeNull();
  });

  test("purge: the confirmation names exactly the preview's candidates", () => {
    expect(moleRefusal("mole-purge", mole, all, true)).toBeNull();
    expect(moleRefusal("mole-purge", mole, all.slice(1), true)).toContain("alle nennen");
    expect(moleRefusal("mole-purge", mole, [...all, "~/elsewhere/node_modules"], true)).toContain(
      "passt nicht mehr",
    );
    expect(moleRefusal("mole-purge", mole, [], true)).toContain("Nichts");
    expect(moleRefusal("mole-purge", { installed: false, brew: true }, all, true)).toContain(
      "nicht installiert",
    );
  });

  test("clean: after a preview", () => {
    expect(moleRefusal("mole-clean", mole, [], true)).toBeNull();
    expect(moleRefusal("mole-clean", { installed: true, brew: true }, [], true)).toContain(
      "Vorschau",
    );
  });
});

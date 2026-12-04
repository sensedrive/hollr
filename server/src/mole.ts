/**
 * Mole (tw93/Mole, `mo`, macOS) in „Aufräumen“ › Caches: what Mole would clear beyond Hollr's own cache list, always
 * from Mole's own preview first. `mo purge --dry-run` lists project artifacts (Mole's rule: nothing with activity in
 * the last 7 days); `mo clean --dry-run` writes its candidates to `~/.config/mole/clean-list.txt`. Only after the
 * user confirmed exactly that preview does a background job run `mo purge --yes` / `mo clean`; a purge whose fresh
 * preview holds anything the confirmation did not list is refused. Never `sudo` (Mole skips system-level parts and
 * says so), never `--permanent`, never `mo uninstall`. Not installed: `brew install mole` as a job, only with Homebrew.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tail } from "./cleanupjobs";
import { run } from "./sandcastle";

// ── parsing (pure, tested) ─────────────────────────────────────────────────────────────────────────

/** Mole's terminal colours and cursor codes out */
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, "g");
export const stripAnsi = (s: string) => s.replace(ANSI, "").replace(/\r/g, "");

/** Mole's sizes – `2.40GB`, `186.0MB`, `12KB`, `512B` (decimal units) – in bytes; null for `unknown` */
export function moleSize(s: string): number | null {
  const m = s.trim().match(/^([\d.]+)\s*(B|KB|MB|GB|TB)\+?$/i);
  if (!m) return null;
  const f = { b: 1, kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12 }[m[2]?.toLowerCase() as "b"] ?? 0;
  return Math.round(Number(m[1]) * f);
}

export type ArtifactKind = "deps" | "build";
const DEPS = new Set([
  "node_modules",
  "Pods",
  "venv",
  ".venv",
  "vendor",
  "bower_components",
  ".gradle",
  "packages",
]);

export interface PurgeItem {
  /** as Mole prints it: `~/projects/tendr/node_modules` */
  path: string;
  name: string;
  kind: ArtifactKind;
  /** bytes; null when Mole could not measure it */
  size: number | null;
  /** in a cloud-synced folder: `mo purge --yes` leaves it out */
  cloud: boolean;
}

/** `mo purge --dry-run` (no terminal): one `✓ [DRY RUN] <path>, <size>` line per artifact `--yes` would remove. */
export function parsePurge(out: string): PurgeItem[] {
  const items: PurgeItem[] = [];
  for (const raw of stripAnsi(out).split("\n")) {
    const m = raw.match(/\[DRY RUN\]\s+(.+),\s+(\S+)\s*$/);
    if (!m) continue;
    let path = (m[1] ?? "").trim();
    const cloud = path.startsWith("[cloud] ");
    if (cloud) path = path.slice(8);
    const name = path.split("/").pop() ?? path;
    items.push({
      path,
      name,
      kind: DEPS.has(name) ? "deps" : "build",
      size: moleSize(m[2] ?? ""),
      cloud,
    });
  }
  return items;
}

export interface CleanSection {
  name: string;
  items: number;
  /** bytes of what was measured */
  size: number;
  unknown: number;
}

export interface CleanPreview {
  sections: CleanSection[];
  /** bytes, measured ones */
  total: number;
  items: number;
  /** the Trash is in the list: `mo clean` empties it */
  trash: { size: number | null; items: number } | null;
}

/** `~/.config/mole/clean-list.txt` after `mo clean --dry-run`: `=== Section ===` headers and `<path>  # <size>[, N items]
 *  [, counted under …]` lines; a row counted under another one adds nothing. */
export function parseCleanList(text: string, home: string): CleanPreview {
  const sections: CleanSection[] = [];
  let cur: CleanSection | null = null;
  let trashSize = 0;
  let trashItems = 0;
  for (const line of text.split("\n")) {
    const head = line.match(/^=== (.+) ===\s*$/);
    if (head) {
      cur = { name: head[1] ?? "", items: 0, size: 0, unknown: 0 };
      sections.push(cur);
      continue;
    }
    if (!cur || !line.trim() || line.startsWith("#")) continue;
    const at = line.lastIndexOf("  # ");
    if (at < 0) continue;
    const path = line.slice(0, at).trim();
    const note = line.slice(at + 4);
    if (note.includes("counted under")) continue;
    const [first = "", ...rest] = note.split(",").map((x) => x.trim());
    const size = first === "size unknown" ? null : moleSize(first);
    const n = Number(rest.find((r) => /^\d+ items?$/.test(r))?.split(" ")[0] ?? 1);
    cur.items += n;
    if (size === null) cur.unknown++;
    else cur.size += size;
    const p = path.replace(/^~(?=\/)/, home);
    if (p === `${home}/.Trash` || p.startsWith(`${home}/.Trash/`)) {
      trashSize += size ?? 0;
      trashItems += n;
    }
  }
  const kept = sections.filter((s) => s.items);
  return {
    sections: kept,
    total: kept.reduce((n, s) => n + s.size, 0),
    items: kept.reduce((n, s) => n + s.items, 0),
    trash: trashItems ? { size: trashSize, items: trashItems } : null,
  };
}

/** `mo clean --dry-run` said it left out what needs administrator rights */
export const systemSkipped = (out: string) => /requires sudo|need(s)? sudo/i.test(stripAnsi(out));

/** `mo --version` → `1.75.0` */
export const moleVersion = (out: string) => stripAnsi(out).match(/\d+\.\d+\.\d+/)?.[0];

/** What a fresh preview holds that the confirmation did not list (cloud ones `--yes` skips anyway). */
export function purgeBeyond(confirmed: string[], fresh: PurgeItem[]): string[] {
  const ok = new Set(confirmed);
  return fresh.filter((i) => !i.cloud && !ok.has(i.path)).map((i) => i.path);
}

// ── running Mole ───────────────────────────────────────────────────────────────────────────────────

export interface MoleState {
  installed: boolean;
  version?: string;
  /** Homebrew is there: „Mole installieren“ works */
  brew: boolean;
  purge?: { at: number; items: PurgeItem[]; error?: string };
  clean?: { at: number; preview: CleanPreview; systemSkipped: boolean; error?: string };
}

type Env = Record<string, string | undefined>;

/** Mole's previews, read-only: purge's list and clean's path list (the file it writes). */
export async function preview(mo: string, home: string, env: Env): Promise<MoleState> {
  const opts = { cwd: home, env: { ...env, NO_COLOR: "1" } };
  const v = await run([mo, "--version"], { ...opts, timeoutMs: 20_000 });
  const state: MoleState = { installed: true, version: moleVersion(v.out), brew: true };
  const p = await run([mo, "purge", "--dry-run"], { ...opts, timeoutMs: 10 * 60_000 });
  state.purge = {
    at: Date.now(),
    items: parsePurge(p.out),
    ...(p.ok ? {} : { error: tail(`${p.out}\n${p.err}`, 4) }),
  };
  const c = await run([mo, "clean", "--dry-run"], { ...opts, timeoutMs: 15 * 60_000 });
  let list = "";
  try {
    list = readFileSync(join(home, ".config", "mole", "clean-list.txt"), "utf8");
  } catch {}
  state.clean = {
    at: Date.now(),
    preview: parseCleanList(list, home),
    systemSkipped: systemSkipped(`${c.out}\n${c.err}`),
    ...(c.ok ? {} : { error: tail(`${c.out}\n${c.err}`, 4) }),
  };
  return state;
}

/** The job for `mole-install` / `mole-purge` / `mole-clean`. */
export async function runMole(
  id: string,
  confirmed: string[],
  deps: { mo?: string; brew?: string; home: string; env: Env },
): Promise<void> {
  const opts = { cwd: deps.home, env: { ...deps.env, NO_COLOR: "1" } };
  const fail = (what: string, r: { out: string; err: string }) => {
    throw new Error(`${what}: ${tail(`${r.out}\n${r.err}`)}`);
  };
  if (id === "mole-install") {
    if (!deps.brew)
      throw new Error(
        "Homebrew ist nicht installiert – Mole bitte selbst installieren (github.com/tw93/Mole).",
      );
    const r = await run([deps.brew, "install", "mole"], { ...opts, timeoutMs: 30 * 60_000 });
    if (!r.ok) fail("brew install mole", r);
    return;
  }
  if (!deps.mo) throw new Error("Mole ist nicht installiert.");
  if (id === "mole-purge") {
    // the confirmation listed exactly these: a fresh preview with anything more is refused, not run
    const fresh = await run([deps.mo, "purge", "--dry-run"], { ...opts, timeoutMs: 10 * 60_000 });
    const more = purgeBeyond(confirmed, parsePurge(fresh.out));
    if (more.length)
      throw new Error(
        `Mole fände jetzt mehr als bestätigt (${more.slice(0, 3).join(", ")}${more.length > 3 ? " …" : ""}) – Vorschau neu laden.`,
      );
    const r = await run([deps.mo, "purge", "--yes"], { ...opts, timeoutMs: 60 * 60_000 });
    if (!r.ok) fail("mo purge --yes", r);
    return;
  }
  if (id === "mole-clean") {
    const r = await run([deps.mo, "clean"], { ...opts, timeoutMs: 60 * 60_000 });
    if (!r.ok) fail("mo clean", r);
    return;
  }
  throw new Error("unbekannter Mole-Auftrag");
}

/**
 * The Versionen view's model (pure): per project and machine, does the machine's lul-workr carry the project's loop?
 * Facts come from gate `sandcastle` (`projects[].lulWorkr`, `status.machine.lulWorkr`) and gate `tools` (newest
 * release, the update job), the same gate the Werkzeuge screen uses.
 */
import type { LulWorkrFacts, Project, Server } from "./types";

/** ok = installed satisfies the range; update = it does, but a newer release exists; unmet = it doesn't. */
export type CellState = "ok" | "update" | "unmet" | "forked" | "none" | "absent" | "offline" | "unknown";

export interface MachineVersions {
  server: Server;
  /** `lul-workr --version`; null = not installed, undefined = not known (yet) */
  installed: string | null | undefined;
  /** newest release; undefined = unknown */
  latest?: string;
  /** the machine's projects or status didn't answer: its column shows no state */
  error: string | null;
}

export interface VersionRow {
  slug: string;
  name: string;
  /** forked as soon as one machine still has its own loop; else bundle with the range; else none */
  mode: LulWorkrFacts["mode"] | null;
  range: string | null;
}

/** "1.10.2" > "1.9.9"; prefixes like "v" are ignored (server tools.ts `newer`). */
export function newer(a: string | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const parse = (v: string) => (v.match(/\d+(\.\d+)*/)?.[0] ?? "0").split(".").map(Number);
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

export function cellState(p: Project | undefined, m: MachineVersions): CellState {
  if (!m.server.online) return "offline";
  if (m.error) return "unknown";
  if (!p) return "absent";
  // a machine with an older hollr knows no mode
  if (!p.lulWorkr) return "unknown";
  if (p.lulWorkr.mode !== "bundle") return p.lulWorkr.mode;
  if (p.lulWorkr.satisfied === false) return "unmet";
  return newer(m.latest, m.installed) ? "update" : "ok";
}

/**
 * What a range admits, in words: „^1.1“ → „ab 1.1.0, unter 2.0.0“ (npm semantics for ^ and ~); null for anything
 * else, which then stands for itself.
 */
export function rangeMeaning(range: string): string | null {
  const m = range.trim().match(/^([\^~])(\d+)(?:\.(\d+))?(?:\.(\d+))?$/);
  if (!m) return null;
  const [, op, a, b = "0", c] = m;
  const [major, minor, patch] = [Number(a), Number(b), Number(c ?? 0)];
  const below =
    op === "^" && major === 0 && minor === 0 && c !== undefined
      ? `0.0.${patch + 1}`
      : op === "~" || major === 0
        ? `${major}.${minor + 1}.0`
        : `${major + 1}.0.0`;
  return `ab ${major}.${minor}.${patch}, unter ${below}`;
}

/** A bundle cell names the version that runs; the project's range is its requirement (`rangeMeaning`, the tooltip). */
export function cellLabel(s: CellState, p: Project | undefined, m: MachineVersions): string {
  const range = p?.lulWorkr?.required ?? "";
  switch (s) {
    case "ok":
      return m.installed ?? (range || "passt");
    case "update":
      return `${m.installed ?? range} · neu ${m.latest}`;
    case "unmet":
      return `hat ${m.installed ?? "keins"} · verlangt ${range}`;
    case "forked":
      return "abgezweigt";
    case "none":
      return "ohne Bereich";
    case "absent":
      return "nicht ausgecheckt";
    case "offline":
      return "offline";
    case "unknown":
      return m.error ? "keine Antwort" : "unbekannt";
  }
}

/** One row per repo any machine has checked out, by name. */
export function versionRows(machines: Map<string, Project[]>): VersionRow[] {
  const rows = new Map<string, VersionRow>();
  for (const list of machines.values())
    for (const p of list) {
      if (p.error || !p.slug) continue;
      const row = rows.get(p.slug) ?? { slug: p.slug, name: p.name, mode: null, range: null };
      const f = p.lulWorkr;
      if (f?.mode === "forked") row.mode = "forked";
      else if (f?.mode === "bundle" && row.mode !== "forked") {
        row.mode = "bundle";
        row.range ??= f.required;
      } else if (f?.mode === "none" && !row.mode) row.mode = "none";
      rows.set(p.slug, row);
    }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, "de"));
}

/** „10 Projekte · 1 auf dem Bundle, 8 noch abgezweigt, 1 ohne Bereich“ */
export function summary(rows: VersionRow[]): string {
  const count = (mode: VersionRow["mode"]) => rows.filter((r) => r.mode === mode).length;
  const none = count("none");
  return `${rows.length} ${rows.length === 1 ? "Projekt" : "Projekte"} · ${count("bundle")} auf dem Bundle, ${count("forked")} noch abgezweigt${
    none ? `, ${none} ohne Bereich` : ""
  }`;
}

/**
 * What a machine's lul-workr needs, for its lane head and its one action: an update that runs or failed last, a
 * newer release (needed when a project's range is not met), not installed, offline or not answering.
 */
export type MachineState = "current" | "update" | "needed" | "missing" | "running" | "failed" | "silent" | "offline" | "unknown";

export function machineState(m: MachineVersions, cells: CellState[], busy: boolean, exit: number | undefined): MachineState {
  if (!m.server.online) return "offline";
  if (m.error) return "silent";
  if (busy) return "running";
  if (exit) return "failed";
  if (m.installed === null) return "missing";
  if (m.installed === undefined) return "unknown";
  if (!newer(m.latest, m.installed)) return "current";
  return cells.includes("unmet") ? "needed" : "update";
}

export type AttentionKind = "ok" | "unmet" | "failed" | "running" | "update" | "missing" | "silent" | "offline";

/** The head's at-a-glance line: which machine needs what, which project's range is not met – or that all is current. */
export function attention(rows: VersionRow[], machines: { label: string; state: MachineState; cells: CellState[] }[]): { kind: AttentionKind; text: string }[] {
  const names = (list: string[]) => (list.length <= 3 ? list.join(", ") : `${list.slice(0, 2).join(", ")} +${list.length - 2}`);
  const unmet = machines.flatMap((m) => m.cells.flatMap((c, i) => (c === "unmet" ? [`${rows[i]?.name} auf ${m.label}`] : [])));
  const on = (...states: MachineState[]) => machines.filter((m) => states.includes(m.state)).map((m) => m.label);
  const items: { kind: AttentionKind; text: string }[] = [];
  if (unmet.length) items.push({ kind: "unmet", text: unmet.length === 1 ? (unmet[0] ?? "") : `${unmet.length} Bereiche nicht erfüllt` });
  const add = (kind: AttentionKind, label: string, list: string[]) => {
    if (list.length) items.push({ kind, text: `${label}: ${names(list)}` });
  };
  add("failed", "Fehlgeschlagen", on("failed"));
  add("running", "läuft", on("running"));
  add("update", "Update", on("update", "needed"));
  add("missing", "nicht installiert", on("missing"));
  add("silent", "keine Antwort", on("silent"));
  if (!items.length && machines.some((m) => m.state === "current")) items.push({ kind: "ok", text: "Alles aktuell" });
  add("offline", "offline", on("offline"));
  return items;
}

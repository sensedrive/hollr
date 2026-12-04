// „Aufräumen“ › Docker and Caches: the JSON of the `docker` and `caches` gates (server/src/docker.ts, caches.ts), the
// calls, and what the tabs compute from them – sections, filter counts, what is aufräumbar, the disk's categories.
import { gate } from "$lib/api";

export type CleanupTab = "worktrees" | "docker" | "caches" | "git" | "procs";
export const CLEANUP_TABS: CleanupTab[] = ["worktrees", "docker", "caches", "git", "procs"];
export const TAB_LABEL: Record<CleanupTab, string> = { worktrees: "Worktrees", docker: "Docker", caches: "Caches", git: "Git", procs: "Prozesse" };

const TAB_KEY = "hollr.cleanupTab";

/** the route's tab, else the one shown last (remembered on this computer), else Worktrees */
export function cleanupTab(tab?: CleanupTab): CleanupTab {
  if (tab) return tab;
  try {
    const last = localStorage.getItem(TAB_KEY);
    if (CLEANUP_TABS.includes(last as CleanupTab)) return last as CleanupTab;
  } catch {}
  return "worktrees";
}

export function rememberCleanupTab(tab: CleanupTab) {
  try {
    localStorage.setItem(TAB_KEY, tab);
  } catch {}
}

/** a removal or clearing in the background (AGENTS.md): queued, running, or failed with the output */
export interface Job { phase: "queued" | "running" | "failed"; startedAt: number; error?: string }

interface Entry { tidy: boolean; job?: Job }

export interface DockerImage extends Entry {
  id: string; ref: string; repo: string | null; tag: string | null;
  size: number; unique: number; created: number;
  containers: string[]; used: number; dangling: boolean;
  sandbox?: { kind: "base"; version: string; node: number } | { kind: "project"; project: string };
  outdated?: string; stack?: string; refusal: string | null;
}

export interface DockerContainer extends Entry {
  id: string; name: string; image: string; state: string; status: string;
  size: number; created: number; stoppedAt: number | null;
  stack?: string; dokku?: string; volumes: string[]; memory?: number; refusal: string | null;
}

export interface DockerVolume extends Entry {
  name: string; size: number; links: number; containers: string[]; anonymous: boolean;
  stack?: string; orphanOf?: string; orphanKind?: "compose" | "dokku"; refusal: string | null;
}

export interface DockerStack extends Entry {
  key: string; kind: "compose" | "workr"; name: string;
  dir?: string; dirMissing?: boolean;
  containers: string[]; running: number; total: number; memory: number;
  size: number; volumeSize: number; volumes: string[]; stoppedAt: number | null;
  pr?: { n: number; state: "open" | "merged" | "closed"; url?: string };
  teardown: { cwd?: string; cmd: string } | null;
  /** what the confirmation has to say yes to (it runs, its PR is open) */
  refusal: string | null;
  /** what nothing overrides (no teardown on this machine) */
  blocked: string | null;
}

export interface DockerTotals { images: number; containers: number; volumes: number; cache: number }
export interface Disk { mount: string; total: number; free: number }

export interface DockerScan {
  host: string;
  /** null before the first scan finished */
  at: number | null;
  scanning: boolean;
  state: "ok" | "missing" | "stopped";
  /** stopped: what docker said */
  daemonError?: string;
  server?: string;
  disk?: Disk;
  totals?: DockerTotals;
  reclaimable?: DockerTotals;
  images?: DockerImage[];
  containers?: DockerContainer[];
  volumes?: DockerVolume[];
  cache?: Entry & { size: number; reclaimable: number; count: number };
  stacks?: DockerStack[];
  memTotal?: number;
  dangling?: Job | null;
  jobs?: Job[];
}

export interface Cache extends Entry {
  id: string; label: string; path: string; note: string;
  /** the tool's own command, as it runs; null = only shown */
  command: string | null;
  showOnly?: string;
  /** Playwright: browser versions a newer one replaced, and what they take */
  old?: string[]; oldSize?: number;
  /** bytes; absent until measured */
  size?: number;
}

/** Mole (tw93/Mole, macOS): its previews and jobs (server/src/mole.ts) */
export interface MolePurgeItem { path: string; name: string; kind: "deps" | "build"; size: number | null; cloud: boolean }
export interface MoleCleanSection { name: string; items: number; size: number; unknown: number }
export type MoleJobId = "mole-install" | "mole-purge" | "mole-clean";
export interface MoleState {
  installed: boolean;
  version?: string;
  brew: boolean;
  purge?: { at: number; items: MolePurgeItem[]; error?: string };
  clean?: {
    at: number;
    preview: { sections: MoleCleanSection[]; total: number; items: number; trash: { size: number | null; items: number } | null };
    systemSkipped: boolean;
    error?: string;
  };
  jobs?: Partial<Record<MoleJobId, Job>>;
}

export interface CachesScan {
  host: string;
  at: number | null;
  scanning: { done: number; total: number } | null;
  disk?: Disk;
  caches: Cache[];
  jobs?: Job[];
  mole?: MoleState;
}

export const scanDocker = (server: string, rescan = false) => gate<DockerScan>(server, "docker", { op: rescan ? "rescan" : "scan" });
/** `force`: a stack that runs or whose PR is open – only after the dialog said so; `volumes`: compose down --volumes */
export const removeDocker = (server: string, keys: string[], opts: { force?: boolean; volumes?: boolean } = {}) =>
  gate<{ ok: boolean; queued: number; failed: number }>(server, "docker", { op: "remove", keys, ...opts }, true);
export const retryDocker = (server: string, key: string) => gate(server, "docker", { op: "retry", key }, true);
export const dismissDocker = (server: string, key: string) => gate(server, "docker", { op: "dismiss", key });

export const scanCaches = (server: string, rescan = false) => gate<CachesScan>(server, "caches", { op: rescan ? "rescan" : "scan" });
export const cleanCache = (server: string, id: string) => gate(server, "caches", { op: "clean", id }, true);
export const retryCache = (server: string, id: string) => gate(server, "caches", { op: "retry", id }, true);
export const dismissCache = (server: string, id: string) => gate(server, "caches", { op: "dismiss", id });
/** `mole-purge` carries exactly the preview's candidates the confirmation listed */
export const runMole = (server: string, id: MoleJobId, paths?: string[]) =>
  gate(server, "caches", { op: "mole", id, ...(paths ? { paths } : {}) }, true);

/** what `mo purge --yes` takes: every candidate of the preview but those in cloud-synced folders */
export const purgeTargets = (m: MoleState | undefined) => (m?.purge?.items ?? []).filter((i) => !i.cloud);

// ── Docker: keys, sections, counts ─────────────────────────────────────────────────────────────────

export const imageKey = (i: DockerImage) => `image:${i.id}`;
export const containerKey = (c: DockerContainer) => `container:${c.id}`;
export const volumeKey = (v: DockerVolume) => `volume:${v.name}`;
export const stackKey = (s: DockerStack) => `stack:${s.key}`;

export type DockerFilter = "all" | "tidy" | "stacks" | "images" | "containers" | "volumes" | "cache";

/** one removable thing of the bulk confirmation */
export interface DockerItem { key: string; kind: "stack" | "image" | "container" | "volume" | "cache"; name: string; size: number; why: string }

/** What makes an entry aufräumbar, in a few words (the rows and the bulk dialog say it). */
export const whyStack = (s: DockerStack) =>
  s.pr ? (s.pr.state === "merged" ? `PR #${s.pr.n} gemergt` : `PR #${s.pr.n} geschlossen`) : s.dirMissing ? "Ordner fehlt" : "seit einer Woche gestoppt";
export const whyImage = (i: DockerImage) => (i.dangling ? "ohne Namen" : "alte Version");
export const whyContainer = (c: DockerContainer) => (c.name.startsWith("sandcastle-") ? "Sandcastle-Lauf, gestoppt" : "seit einer Woche gestoppt");
export const whyVolume = (v: DockerVolume) => (v.anonymous ? "anonym, an keinem Container" : `${v.orphanOf} ist abgebaut`);

/** Everything aufräumbar, biggest first – what „Aufräumbare entfernen“ lists. Entries with a job are left out. */
export function tidyItems(scan: DockerScan): DockerItem[] {
  const out: DockerItem[] = [];
  const free = (e: Entry) => e.tidy && !e.job;
  for (const s of scan.stacks ?? []) if (free(s) && !s.blocked) out.push({ key: stackKey(s), kind: "stack", name: s.name, size: s.size, why: whyStack(s) });
  if (scan.cache && free(scan.cache)) out.push({ key: "buildcache", kind: "cache", name: "Build-Cache", size: scan.cache.reclaimable, why: "nicht in Benutzung" });
  for (const i of scan.images ?? []) if (free(i) && !i.refusal) out.push({ key: imageKey(i), kind: "image", name: i.ref, size: i.unique, why: whyImage(i) });
  for (const v of scan.volumes ?? []) if (free(v) && !v.refusal) out.push({ key: volumeKey(v), kind: "volume", name: v.name, size: v.size, why: whyVolume(v) });
  for (const c of scan.containers ?? []) if (free(c) && !c.refusal) out.push({ key: containerKey(c), kind: "container", name: c.name, size: c.size, why: whyContainer(c) });
  return out.sort((a, b) => b.size - a.size);
}

export interface DockerCounts { all: number; tidy: number; stacks: number; images: number; containers: number; volumes: number; cache: number }

export function dockerCounts(scan: DockerScan): DockerCounts {
  const stacks = scan.stacks?.length ?? 0;
  const images = scan.images?.length ?? 0;
  const containers = scan.containers?.length ?? 0;
  const volumes = scan.volumes?.length ?? 0;
  const cache = scan.cache?.count ? 1 : 0;
  const tidy =
    (scan.stacks ?? []).filter((s) => s.tidy).length + (scan.images ?? []).filter((i) => i.tidy).length +
    (scan.containers ?? []).filter((c) => c.tidy).length + (scan.volumes ?? []).filter((v) => v.tidy).length +
    (scan.cache?.tidy ? 1 : 0);
  return { all: stacks + images + containers + volumes + cache, tidy, stacks, images, containers, volumes, cache };
}

export interface DockerSections {
  stacks: DockerStack[];
  /** shown when the filter lets the build cache through and it holds something */
  cache: boolean;
  images: DockerImage[];
  /** named volumes and those with a stack; anonymous unused ones are one row (`anon`) */
  volumes: DockerVolume[];
  anon: DockerVolume[];
  containers: DockerContainer[];
}

/** entries with a job first (a failed removal must not hide behind „N weitere“), then the biggest */
const jobFirst = (a: Entry, b: Entry) => (a.job ? 0 : 1) - (b.job ? 0 : 1);
const bySize = <T extends Entry & { size: number }>(a: T, b: T) => jobFirst(a, b) || b.size - a.size;
/** the job keeps its entry in the list while it runs or after it failed, whatever the filter says */
const keep = (e: Entry, f: DockerFilter) => f !== "tidy" || e.tidy || !!e.job;

/** The entries per section for a filter, biggest first; containers of a stack are listed with the stack only. */
export function dockerSections(scan: DockerScan, f: DockerFilter): DockerSections {
  const on = (s: DockerFilter) => f === "all" || f === "tidy" || f === s;
  const vols = on("volumes") ? (scan.volumes ?? []).filter((v) => keep(v, f)).sort(bySize) : [];
  // the stacks' own containers show in their stack; in „Container“ only those of none (and every one on its own chip)
  const containers = on("containers")
    ? (scan.containers ?? []).filter((c) => keep(c, f) && (f === "containers" || !c.stack)).sort(bySize)
    : [];
  return {
    stacks: on("stacks") ? (scan.stacks ?? []).filter((s) => keep(s, f)).sort(bySize) : [],
    cache: on("cache") && !!scan.cache && scan.cache.size > 0 && keep(scan.cache, f),
    images: on("images") ? (scan.images ?? []).filter((i) => keep(i, f)).sort((a, b) => jobFirst(a, b) || b.unique - a.unique) : [],
    volumes: vols.filter((v) => !(v.anonymous && v.links === 0 && !v.job)),
    anon: vols.filter((v) => v.anonymous && v.links === 0 && !v.job),
    containers,
  };
}

export const dockerTotal = (scan: DockerScan) => {
  const t = scan.totals;
  return t ? t.images + t.containers + t.volumes + t.cache : 0;
};

/** what the aufräumbar entries free (the build cache's reclaimable part) */
export const dockerTidyBytes = (scan: DockerScan) => tidyItems(scan).reduce((n, i) => n + i.size, 0);

/** jobs that are still going (queued or running) */
export const runningJobs = (scan: { jobs?: Pick<Job, "phase">[] } | undefined) =>
  (scan?.jobs ?? []).filter((j) => j.phase !== "failed").length;

// ── Caches ─────────────────────────────────────────────────────────────────────────────────────────

export const cachesTotal = (scan: CachesScan) => scan.caches.reduce((n, c) => n + (c.size ?? 0), 0);
export const cachesTidyBytes = (scan: CachesScan) => scan.caches.reduce((n, c) => n + (c.tidy ? (c.size ?? 0) : 0), 0);

// ── the shared disk card ───────────────────────────────────────────────────────────────────────────

export interface DiskPart { key: "worktrees" | "docker" | "caches"; label: string; size: number; tidy: number }

/** The volume's bar: each category with its aufräumbar part, the rest of the disk, free – all clamped to the disk
 *  (Docker on a Mac lives in a VM file, its numbers may exceed what the volume shows as used). */
export function diskBar(disk: Disk, parts: DiskPart[]): { parts: DiskPart[]; rest: number } {
  const used = Math.max(0, disk.total - disk.free);
  let left = used;
  const out = parts.map((p) => {
    const size = Math.min(p.size, left);
    left -= size;
    return { ...p, size, tidy: Math.min(p.tidy, size) };
  });
  return { parts: out, rest: left };
}

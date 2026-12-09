/**
 * „Aufräumen“ › Docker (`hollr gate docker`): what Docker holds on this machine – images, containers, volumes, the
 * build cache – and the stacks they make up: compose projects and the per-PR test servers lul-workr deploys on workr
 * (dokku apps `<prefix>-pr-3809-backoffice` …, its Postgres/Redis services), with their memory and, for a PR stack,
 * the PR's state.
 *
 * Scanning runs detached (`{"op":"refresh"}`; `docker system df -v`, `docker stats --no-stream`, `gh pr view`), the
 * result is cached; the gate answers from the cache at once. Nothing goes by itself and only Docker's own commands
 * remove anything: `docker image rm`, `container rm`, `volume rm`, `builder prune`, `image prune` (dangling only),
 * `compose -p <p> down` (`--volumes` only when the user ticked it) – and a lul-workr stack goes with the project's own
 * teardown (`workr.destroy` of its `.lul-workr.json`, `yarn workr:destroy --pr N --yes`). Never `rm -rf`, never `-f`:
 * what a container uses is refused (here first, and by Docker itself). Each removal is a background job (cleanupjobs).
 */
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join } from "node:path";
import { type CleanJob, JobQueue, readJson, type Spawn, tail, writeJson } from "./cleanupjobs";
import { stateDir as hollrStateDir } from "./hiddenspaces";
import { log } from "./log";
import { claim, projectCache, run, spawnDetached } from "./sandcastle";
import { binOf, jobEnv } from "./sandcastlesetup";

// ── types ──────────────────────────────────────────────────────────────────────────────────────────

/** lul-workr's sandbox base image (`lul-workr-sandbox:1.1.5-node24`) or a project image built on it (`sandcastle:tendr`) */
export type SandboxImage =
  | { kind: "base"; version: string; node: number }
  | { kind: "project"; project: string };

export interface DockerImage {
  id: string;
  /** what `docker image rm` gets: `repo:tag`, the id when it has no tag */
  ref: string;
  repo: string | null;
  tag: string | null;
  /** bytes; `unique`: what removing it frees (layers no other image shares) */
  size: number;
  unique: number;
  created: number;
  /** containers (running or not) made from it, by name */
  containers: string[];
  /** Docker's count – also counts containers whose image name we can't match */
  used: number;
  dangling: boolean;
  sandbox?: SandboxImage;
  /** why it is outdated: a sandbox version lul-workr no longer uses, a project that is gone */
  outdated?: string;
  /** the stack it belongs to (a dokku app's image) */
  stack?: string;
}

export interface DockerContainer {
  id: string;
  name: string;
  image: string;
  /** running · exited · created · paused · restarting · dead */
  state: string;
  status: string;
  size: number;
  created: number;
  /** when it stopped (estimated from Docker's „Exited … 3 weeks ago“); null while it runs */
  stoppedAt: number | null;
  stack?: string;
  /** the dokku app it belongs to: dokku restarts and rebuilds it, it is never removed on its own */
  dokku?: string;
  /** named and anonymous volumes it has */
  volumes: string[];
  /** bytes in use, running ones */
  memory?: number;
}

export interface DockerVolume {
  name: string;
  size: number;
  /** containers it is attached to (running or not) */
  links: number;
  containers: string[];
  /** a hash name nobody chose: data a container left behind */
  anonymous: boolean;
  stack?: string;
  /** the compose project or dokku app it was made for, when that has no container left (it was taken down) */
  orphanOf?: string;
  orphanKind?: "compose" | "dokku";
}

export interface DockerStack {
  /** `compose:<project>` · `workr:<prefix>-<stackId>` */
  key: string;
  kind: "compose" | "workr";
  name: string;
  /** compose: its folder; workr: the project checkout whose teardown removes it */
  dir?: string;
  /** compose: its folder is gone (a removed worktree) */
  dirMissing?: boolean;
  containers: string[];
  running: number;
  total: number;
  /** bytes of RAM its running containers use */
  memory: number;
  /** bytes on disk: containers and, for workr, its images */
  size: number;
  /** compose: its volumes (go only with `--volumes`) */
  volumeSize: number;
  volumes: string[];
  stoppedAt: number | null;
  /** workr: the PR it serves */
  pr?: { n: number; state: "open" | "merged" | "closed"; url?: string };
  /** what tears it down, as shown; null = nothing on this machine can */
  teardown: { cwd?: string; cmd: string } | null;
}

export interface DockerTotals {
  images: number;
  containers: number;
  volumes: number;
  cache: number;
}

export interface DockerScan {
  version: number;
  host: string;
  at: number;
  /** missing: no docker binary; stopped: the daemon doesn't answer */
  state: "ok" | "missing" | "stopped";
  /** stopped: what docker said (not `error`: the apps read that as the gate failing) */
  daemonError?: string;
  server?: string;
  totals: DockerTotals;
  /** what `docker system df` calls reclaimable */
  reclaimable: DockerTotals;
  images: DockerImage[];
  containers: DockerContainer[];
  volumes: DockerVolume[];
  cache: { size: number; reclaimable: number; count: number };
  stacks: DockerStack[];
  /** the machine's RAM as Docker sees it */
  memTotal?: number;
}

export interface DockerRequest {
  op?: "scan" | "rescan" | "refresh" | "remove" | "retry" | "dismiss" | "work";
  /** remove: entries by key (`image:<id>`, `container:<id>`, `volume:<name>`, `stack:<key>`, `buildcache`, `dangling`) */
  keys?: string[];
  /** retry, dismiss */
  key?: string;
  /** remove a stack that runs / whose PR is open – only after the app said so */
  force?: boolean;
  /** compose down: its volumes too (the user ticked it) */
  volumes?: boolean;
}

// ── parsing (pure, tested) ─────────────────────────────────────────────────────────────────────────

const UNITS: Record<string, number> = {
  b: 1,
  kb: 1e3,
  mb: 1e6,
  gb: 1e9,
  tb: 1e12,
  kib: 1024,
  mib: 1024 ** 2,
  gib: 1024 ** 3,
  tib: 1024 ** 4,
};

/** Docker's sizes – `1.921MB`, `4.096kB (0%)`, `135.8MiB`, `0B`, `N/A` – in bytes. */
export function parseSize(s: string | undefined): number {
  const [, n = "", unit = ""] = (s ?? "").trim().match(/^([\d.]+)\s*([a-z]+)/i) ?? [];
  return Math.round(Number(n) * (UNITS[unit.toLowerCase()] ?? 0));
}

/** `docker stats`' „135.8MiB / 7.748GiB“ → [used, limit] */
export function parseMem(s: string | undefined): [number, number] {
  const [a, b] = (s ?? "").split("/");
  return [parseSize(a), parseSize(b)];
}

/** `2026-12-02 12:26:57 +0100 CET` / `2026-12-02 09:21:06.927210553 +0000 UTC` → ms (0 when unreadable) */
export function parseTime(s: string | undefined): number {
  const m = (s ?? "").match(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)(?:\.\d+)? ([+-]\d\d)(\d\d)/);
  if (!m) return 0;
  const t = Date.parse(`${m[1]}T${m[2]}${m[3]}:${m[4]}`);
  return Number.isNaN(t) ? 0 : t;
}

const AGO: Record<string, number> = {
  second: 1000,
  minute: 60_000,
  hour: 3600_000,
  day: 86_400_000,
  week: 7 * 86_400_000,
  month: 30 * 86_400_000,
  year: 365 * 86_400_000,
};

/** Docker's „Exited (0) 2 days ago“ / „About an hour ago“ → how long ago, in ms; null without one */
export function parseAgo(s: string): number | null {
  const [, count = "", unit = ""] =
    s.match(/(\d+|an?|about an?|less than a) (second|minute|hour|day|week|month|year)s? ago/i) ??
    [];
  if (!unit) return null;
  const n = /^\d+$/.test(count) ? Number(count) : /^less/i.test(count) ? 0 : 1;
  return n * (AGO[unit.toLowerCase()] ?? 0);
}

/** One value of Docker's `a=b,c=d` label string (values may hold commas: only `key=` at a boundary counts). */
export function label(labels: string | undefined, key: string): string | undefined {
  const s = `,${labels ?? ""}`;
  const at = s.indexOf(`,${key}=`);
  if (at < 0) return undefined;
  // the value runs up to the next `,<label key>=`
  const rest = s.slice(at + key.length + 2);
  const next = rest.search(/,[A-Za-z0-9._/-]+=/);
  return next < 0 ? rest : rest.slice(0, next);
}

export function parseJsonLines<T>(out: string): T[] {
  const rows: T[] = [];
  for (const line of out.split("\n")) {
    const l = line.trim();
    if (!l.startsWith("{")) continue;
    try {
      rows.push(JSON.parse(l) as T);
    } catch {}
  }
  return rows;
}

export function sandboxOf(repo: string | null, tag: string | null): SandboxImage | undefined {
  if (repo === "lul-workr-sandbox" && tag) {
    const [, version, node] = tag.match(/^(\d+\.\d+\.\d+[^-]*)-node(\d+)$/) ?? [];
    if (version) return { kind: "base", version, node: Number(node) };
  }
  if (repo === "sandcastle" && tag) return { kind: "project", project: tag };
  return undefined;
}

/** lul-workr's settings for its test servers, from a project's `.lul-workr.json` */
export interface WorkrConfig {
  prefix: string;
  /** project checkout (the teardown runs in `<root>/<scriptsPath>`) */
  root: string;
  scriptsPath: string;
  slug?: string;
  destroy?: string;
  destroyStack?: string;
  /** app keys and service names: what follows `<prefix>-<stackId>-` */
  suffixes: string[];
}

export function workrConfig(cfg: unknown, root: string, slug?: string): WorkrConfig | null {
  const c = (cfg ?? {}) as {
    repo?: { slug?: unknown };
    workr?: {
      prefix?: unknown;
      scriptsPath?: unknown;
      destroy?: unknown;
      destroyStack?: unknown;
      stack?: { apps?: unknown; services?: unknown };
    };
  };
  const w = c.workr;
  if (!w || typeof w.prefix !== "string" || !w.prefix) return null;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  const apps = Array.isArray(w.stack?.apps)
    ? (w.stack.apps as { key?: unknown }[]).map((a) => str(a?.key)).filter((k): k is string => !!k)
    : [];
  const services =
    w.stack?.services && typeof w.stack.services === "object" ? Object.keys(w.stack.services) : [];
  return {
    prefix: w.prefix,
    root,
    scriptsPath: str(w.scriptsPath) ?? ".",
    slug: str(c.repo?.slug) ?? slug,
    destroy: str(w.destroy),
    destroyStack: str(w.destroyStack),
    suffixes: [...new Set([...apps, ...services])].sort((a, b) => b.length - a.length),
  };
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The lul-workr stack a dokku app or service belongs to: `tendr-pr-2624-backoffice` → tendr / pr-2624, the database
 *  service `dokku.postgres.tendr-pr-2624-db` too. Without a config, only PR stacks (`<x>-pr-<n>-…`) are recognised. */
export function workrStackOf(
  app: string | undefined,
  container: string,
  cfgs: WorkrConfig[],
): { prefix: string; id: string; cfg?: WorkrConfig } | null {
  const svc = container.match(/^dokku\.(?:postgres|mysql|redis)\.(.+)-(?:db|redis)$/)?.[1];
  for (const cfg of cfgs) {
    const p = esc(cfg.prefix);
    if (svc) {
      const id = svc.match(new RegExp(`^${p}-(.+)$`))?.[1];
      if (id) return { prefix: cfg.prefix, id, cfg };
      continue;
    }
    if (!app) continue;
    // a PR stack's id is `pr-<n>` whatever app follows (apps come and go between deploys)
    const pr = app.match(new RegExp(`^${p}-(pr-\\d+)-`))?.[1];
    if (pr) return { prefix: cfg.prefix, id: pr, cfg };
    if (!cfg.suffixes.length) continue;
    const id = app.match(new RegExp(`^${p}-(.+?)-(?:${cfg.suffixes.map(esc).join("|")})$`))?.[1];
    if (id) return { prefix: cfg.prefix, id, cfg };
  }
  const [, prefix, id] = (app ?? svc ?? "").match(/^(.+?)-(pr-\d+)(?:-|$)/) ?? [];
  return prefix && id ? { prefix, id } : null;
}

/** lul-workr's teardown for a stack: `destroy` with the PR number for `pr-<n>`, else `destroyStack` */
export function workrTeardown(cfg: WorkrConfig | undefined, id: string): DockerStack["teardown"] {
  if (!cfg) return null;
  const pr = id.match(/^pr-(\d+)$/)?.[1];
  const cmd = pr
    ? cfg.destroy?.replaceAll("{pr}", pr)
    : cfg.destroyStack?.replaceAll("{stack}", id);
  return cmd ? { cwd: join(cfg.root, cfg.scriptsPath), cmd } : null;
}

// ── raw → model (pure, tested) ─────────────────────────────────────────────────────────────────────

export interface RawImage {
  ID: string;
  Repository?: string;
  Tag?: string;
  Size?: string;
  UniqueSize?: string;
  Containers?: string;
  CreatedAt?: string;
}
export interface RawContainer {
  ID: string;
  Names?: string;
  Image?: string;
  State?: string;
  Status?: string;
  Size?: string;
  CreatedAt?: string;
  Labels?: string;
  Mounts?: string;
}
export interface RawVolume {
  Name: string;
  Size?: string;
  Links?: string;
  Labels?: string;
}
export interface RawCache {
  Size?: string;
  InUse?: string;
}
export interface RawDf {
  Images?: RawImage[];
  Containers?: RawContainer[];
  Volumes?: RawVolume[];
  BuildCache?: RawCache[];
}
/** `docker system df --format json`: one row per type */
export interface RawDfSummary {
  Type?: string;
  Size?: string;
  Reclaimable?: string;
}
export interface RawStats {
  Name?: string;
  MemUsage?: string;
}

const none = (s: string | undefined) => (!s || s === "<none>" ? null : s);
const isHash = (s: string) => /^[0-9a-f]{48,64}$/.test(s);

export interface ModelInput {
  df: RawDf;
  summary: RawDfSummary[];
  stats: RawStats[];
  cfgs: WorkrConfig[];
  /** the lul-workr version this machine runs (its sandbox base images) */
  lulWorkr?: string;
  /** project names this machine's lul-workr projects build images for */
  projects?: string[];
  /** a folder exists (compose working dirs) */
  exists?: (path: string) => boolean;
  now: number;
}

export function buildModel(
  input: ModelInput,
): Pick<
  DockerScan,
  "totals" | "reclaimable" | "images" | "containers" | "volumes" | "cache" | "stacks" | "memTotal"
> {
  const { df, now } = input;
  const exists = input.exists ?? existsSync;
  const mem = new Map<string, number>();
  let memTotal: number | undefined;
  for (const s of input.stats) {
    const [used, limit] = parseMem(s.MemUsage);
    if (s.Name) mem.set(s.Name, used);
    if (limit) memTotal = limit;
  }

  const stacks = new Map<string, DockerStack>();
  const stackOf = (
    key: string,
    init: () => Omit<
      DockerStack,
      | "containers"
      | "running"
      | "total"
      | "memory"
      | "size"
      | "volumeSize"
      | "volumes"
      | "stoppedAt"
    >,
  ) => {
    let s = stacks.get(key);
    if (!s) {
      s = {
        ...init(),
        containers: [],
        running: 0,
        total: 0,
        memory: 0,
        size: 0,
        volumeSize: 0,
        volumes: [],
        stoppedAt: null,
      };
      stacks.set(key, s);
    }
    return s;
  };

  const containers: DockerContainer[] = (df.Containers ?? []).map((c) => {
    // `Names` also lists the links other containers have to it (`app.web.1/dokku-redis-x`)
    const names = (c.Names ?? c.ID).split(",");
    const name = names.find((n) => !n.includes("/")) ?? names[0] ?? c.ID;
    const state = (c.State ?? "").toLowerCase();
    const created = parseTime(c.CreatedAt);
    const ago = state === "running" ? null : parseAgo(c.Status ?? "");
    const stoppedAt = state === "running" ? null : ago !== null ? now - ago : created || null;
    const app = label(c.Labels, "com.dokku.app-name");
    const dokkuSvc = /^dokku\.(postgres|mysql|redis)\./.test(name);
    const compose = label(c.Labels, "com.docker.compose.project");
    const out: DockerContainer = {
      id: c.ID,
      name,
      image: c.Image ?? "",
      state,
      status: c.Status ?? "",
      size: parseSize(c.Size),
      created,
      stoppedAt,
      volumes: (c.Mounts ?? "")
        .split(",")
        .map((m) => m.trim())
        .filter((m) => m && !m.startsWith("/")),
      ...(mem.has(name) ? { memory: mem.get(name) } : {}),
      ...(app ? { dokku: app } : dokkuSvc ? { dokku: name } : {}),
    };
    const w = app || dokkuSvc ? workrStackOf(app, name, input.cfgs) : null;
    let stack: DockerStack | undefined;
    if (w) {
      const key = `workr:${w.prefix}-${w.id}`;
      stack = stackOf(key, () => {
        const n = Number(w.id.match(/^pr-(\d+)$/)?.[1] ?? 0);
        return {
          key,
          kind: "workr",
          name: `${w.prefix}-${w.id}`,
          ...(w.cfg ? { dir: w.cfg.root } : {}),
          teardown: workrTeardown(w.cfg, w.id),
          ...(n ? { pr: { n, state: "open" as const } } : {}),
        };
      });
    } else if (compose) {
      const key = `compose:${compose}`;
      const dir = label(c.Labels, "com.docker.compose.project.working_dir");
      stack = stackOf(key, () => ({
        key,
        kind: "compose",
        name: compose,
        ...(dir ? { dir, dirMissing: !exists(dir) } : {}),
        teardown: { cmd: `docker compose -p ${compose} down` },
      }));
    }
    if (stack) {
      out.stack = stack.key;
      stack.containers.push(name);
      stack.total++;
      stack.size += out.size;
      if (state === "running") {
        stack.running++;
        stack.memory += out.memory ?? 0;
      } else if (stoppedAt !== null) stack.stoppedAt = Math.max(stack.stoppedAt ?? 0, stoppedAt);
    }
    return out;
  });
  // a stack with one container running has not stopped
  for (const s of stacks.values()) if (s.running) s.stoppedAt = null;

  const byImage = new Map<string, string[]>();
  for (const c of containers) byImage.set(c.image, [...(byImage.get(c.image) ?? []), c.name]);
  const dokkuApps = new Map<string, string>();
  for (const c of containers) if (c.dokku && c.stack) dokkuApps.set(c.dokku, c.stack);

  const projects = new Set(input.projects ?? []);
  const images: DockerImage[] = (df.Images ?? []).map((i) => {
    const repo = none(i.Repository);
    const tag = none(i.Tag);
    const id = i.ID;
    const short = id.replace(/^sha256:/, "").slice(0, 12);
    const refs = [
      repo && tag ? `${repo}:${tag}` : "",
      repo && tag === "latest" ? repo : "",
      id,
      short,
    ].filter(Boolean);
    const names = [...new Set(refs.flatMap((r) => byImage.get(r) ?? []))];
    const sandbox = sandboxOf(repo, tag);
    const used = Math.max(Number(i.Containers ?? 0) || 0, names.length);
    let outdated: string | undefined;
    if (sandbox?.kind === "base" && input.lulWorkr && sandbox.version !== input.lulWorkr)
      outdated = `lul-workr ist auf ${input.lulWorkr}`;
    else if (sandbox?.kind === "project" && projects.size && !projects.has(sandbox.project))
      outdated = `kein Projekt „${sandbox.project}“ mehr auf diesem Rechner`;
    const app = repo?.startsWith("dokku/") ? repo.slice(6) : undefined;
    const stack = app ? dokkuApps.get(app) : undefined;
    const img: DockerImage = {
      id,
      ref: repo && tag ? `${repo}:${tag}` : short,
      repo,
      tag,
      size: parseSize(i.Size),
      unique: parseSize(i.UniqueSize ?? i.Size),
      created: parseTime(i.CreatedAt),
      containers: names,
      used,
      dangling: !repo && !tag,
      ...(sandbox ? { sandbox } : {}),
      ...(outdated ? { outdated } : {}),
      ...(stack ? { stack } : {}),
    };
    const s = stack ? stacks.get(stack) : undefined;
    if (s) s.size += img.unique;
    return img;
  });

  const apps = new Set(containers.map((c) => c.dokku).filter(Boolean));
  const attached = new Map<string, string[]>();
  for (const c of containers)
    for (const v of c.volumes) attached.set(v, [...(attached.get(v) ?? []), c.name]);
  const volumes: DockerVolume[] = (df.Volumes ?? []).map((v) => {
    const compose = label(v.Labels, "com.docker.compose.project");
    const app = label(v.Labels, "com.dokku.app-name");
    const on = attached.get(v.Name) ?? [];
    const vol: DockerVolume = {
      name: v.Name,
      size: parseSize(v.Size),
      links: Math.max(Number(v.Links) || 0, on.length),
      containers: on,
      anonymous: isHash(v.Name) || label(v.Labels, "com.docker.volume.anonymous") !== undefined,
      ...(compose && stacks.has(`compose:${compose}`) ? { stack: `compose:${compose}` } : {}),
      ...(compose && !stacks.has(`compose:${compose}`)
        ? { orphanOf: compose, orphanKind: "compose" as const }
        : {}),
      ...(!compose && app && !apps.has(app) ? { orphanOf: app, orphanKind: "dokku" as const } : {}),
    };
    const s = vol.stack ? stacks.get(vol.stack) : undefined;
    if (s) {
      s.volumes.push(vol.name);
      s.volumeSize += vol.size;
    }
    return vol;
  });

  let cacheSize = 0;
  let cacheFree = 0;
  for (const b of df.BuildCache ?? []) {
    const n = parseSize(b.Size);
    cacheSize += n;
    if (b.InUse !== "true") cacheFree += n;
  }
  const sum = (type: RegExp, f: "Size" | "Reclaimable") =>
    parseSize(input.summary.find((r) => type.test(r.Type ?? ""))?.[f]);
  const totals: DockerTotals = {
    images: sum(/^Images/, "Size"),
    containers: sum(/^Containers/, "Size"),
    volumes: sum(/Volumes/, "Size"),
    cache: sum(/Build Cache/, "Size") || cacheSize,
  };
  const reclaimable: DockerTotals = {
    images: sum(/^Images/, "Reclaimable"),
    containers: sum(/^Containers/, "Reclaimable"),
    volumes: sum(/Volumes/, "Reclaimable"),
    cache: sum(/Build Cache/, "Reclaimable") || cacheFree,
  };
  return {
    totals,
    reclaimable,
    images,
    containers,
    volumes,
    cache: {
      size: totals.cache,
      reclaimable: reclaimable.cache,
      count: (df.BuildCache ?? []).length,
    },
    stacks: [...stacks.values()].sort((a, b) => b.size - a.size || a.name.localeCompare(b.name)),
    ...(memTotal ? { memTotal } : {}),
  };
}

// ── aufräumbar and refusals (pure, tested) ─────────────────────────────────────────────────────────

/** a stopped container or compose stack counts as left over after this long */
export const STOPPED_MS = 7 * 86_400_000;
const isRunning = (state: string) =>
  state === "running" || state === "restarting" || state === "paused";

/** an image no container uses that is dangling or an outdated sandbox */
export function imageTidy(i: Pick<DockerImage, "used" | "dangling" | "outdated">): boolean {
  return i.used === 0 && (i.dangling || !!i.outdated);
}

/** a stopped container dokku doesn't manage: a Sandcastle run's, or stopped for a week */
export function containerTidy(
  c: Pick<DockerContainer, "name" | "state" | "dokku" | "stoppedAt" | "image">,
  now: number,
): boolean {
  if (isRunning(c.state) || c.dokku) return false;
  if (c.name.startsWith("sandcastle-") || c.image.startsWith("sandcastle:")) return true;
  return c.stoppedAt !== null && now - c.stoppedAt >= STOPPED_MS;
}

/** a volume no container has that is anonymous (what a removed container left behind) or was a dokku app's that is
 *  gone (`apps:destroy` leaves it behind). A compose project's stays: `down` keeps volumes on purpose, `up` reuses them. */
export function volumeTidy(v: Pick<DockerVolume, "links" | "anonymous" | "orphanKind">): boolean {
  return v.links === 0 && (v.anonymous || v.orphanKind === "dokku");
}

/** a PR stack whose PR is merged or closed; a compose stack that stopped and whose folder is gone or that sat a week */
export function stackTidy(
  s: Pick<DockerStack, "kind" | "running" | "pr" | "dirMissing" | "stoppedAt" | "teardown">,
  now: number,
): boolean {
  if (!s.teardown) return false;
  if (s.kind === "workr") return !!s.pr && s.pr.state !== "open";
  if (s.running) return false;
  return !!s.dirMissing || (s.stoppedAt !== null && now - s.stoppedAt >= STOPPED_MS);
}

export function imageRefusal(i: Pick<DockerImage, "used" | "containers" | "stack">): string | null {
  if (i.stack) return `Gehört zum Stack ${i.stack.replace(/^\w+:/, "")} – über den Stack abbauen.`;
  if (i.used > 0)
    return i.containers.length
      ? `Wird von ${i.containers.length === 1 ? "Container" : `${i.containers.length} Containern:`} ${i.containers.slice(0, 3).join(", ")} benutzt.`
      : `Wird von ${i.used} Container${i.used === 1 ? "" : "n"} benutzt.`;
  return null;
}

export function containerRefusal(
  c: Pick<DockerContainer, "state" | "dokku" | "stack">,
): string | null {
  if (c.dokku)
    return c.stack?.startsWith("workr:")
      ? `Gehört zum Stack ${c.stack.slice(6)} – über den Stack abbauen.`
      : `Von dokku verwaltet (App ${c.dokku}) – Hollr räumt keine dokku-Apps ab.`;
  if (isRunning(c.state)) return "Läuft – Hollr entfernt keine laufenden Container.";
  return null;
}

export function volumeRefusal(v: Pick<DockerVolume, "links" | "containers">): string | null {
  if (v.links > 0)
    return v.containers.length
      ? `Hängt an ${v.containers.slice(0, 3).join(", ")}.`
      : `Hängt an ${v.links} Container${v.links === 1 ? "" : "n"}.`;
  return null;
}

/** A stack goes only with its own teardown; one whose PR is open, or that runs without a finished PR, only after the
 *  app said so (`force`). */
export function stackRefusal(
  s: Pick<DockerStack, "kind" | "name" | "running" | "pr" | "teardown">,
  force: boolean,
): string | null {
  if (!s.teardown)
    return s.kind === "workr"
      ? `Kein Projekt mit dem lul-workr-Abbau für ${s.name} auf diesem Rechner (workr.destroy in .lul-workr.json).`
      : "Kein Abbau bekannt.";
  if (force) return null;
  if (s.pr?.state === "open") return `PR #${s.pr.n} ist noch offen – nur nach Bestätigung abbauen.`;
  // a test server whose PR is done runs until it is torn down: that is what the teardown is for
  if (s.pr) return null;
  if (s.running) return `${s.running} Container laufen noch – nur nach Bestätigung abbauen.`;
  return null;
}

// ── files ──────────────────────────────────────────────────────────────────────────────────────────

const VERSION = 1;
const TTL = 10 * 60_000;
const JOB_MS = 10 * 60_000;
const dir = () => join(hollrStateDir(), "docker");
const scanFile = () => join(dir(), "scan.json");
const claimFile = () => join(dir(), "refresh.claim");
const home = () => Bun.env.HOME ?? homedir();

function readScan(): DockerScan | null {
  const s = readJson<DockerScan>(scanFile());
  return s?.version === VERSION ? s : null;
}

function mtimeOf(path: string): number {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return 0;
  }
}

// ── the scan (detached) ────────────────────────────────────────────────────────────────────────────

const EMPTY: DockerTotals = { images: 0, containers: 0, volumes: 0, cache: 0 };

const dockerBin = () => binOf({})("docker");

function docker(args: string[], timeoutMs = 120_000) {
  return run([dockerBin() ?? "docker", ...args], { timeoutMs, env: jobEnv() });
}

/** the lul-workr configs and project names of this machine's projects; per prefix the checkout named like it
 *  (~/projects/tendr before ~/projects/tendr-release) */
async function lulWorkrProjects(cli: string[]): Promise<{ cfgs: WorkrConfig[]; names: string[] }> {
  const cache = await projectCache({ cli, prLookup: false }).catch(() => null);
  const byPrefix = new Map<string, WorkrConfig>();
  const names: string[] = [];
  for (const p of cache?.projects ?? []) {
    const raw = readJson<{ project?: unknown }>(join(p.root, ".lul-workr.json"));
    if (typeof raw?.project === "string") names.push(raw.project);
    const cfg = workrConfig(raw, p.root, p.slug);
    if (cfg && (!byPrefix.has(cfg.prefix) || p.root.endsWith(`/${cfg.prefix}`)))
      byPrefix.set(cfg.prefix, cfg);
  }
  return { cfgs: [...byPrefix.values()], names };
}

function lulWorkrVersion(): string | undefined {
  try {
    return (
      readFileSync(
        join(home(), ".local", "share", "lul-workr", "current", "VERSION"),
        "utf8",
      ).trim() || undefined
    );
  } catch {
    return undefined;
  }
}

async function prState(slug: string, n: number): Promise<DockerStack["pr"]> {
  const r = await run(["gh", "pr", "view", String(n), "-R", slug, "--json", "state,url"], {
    timeoutMs: 20_000,
    env: jobEnv(),
  });
  if (!r.ok) return undefined;
  try {
    const j = JSON.parse(r.out) as { state?: string; url?: string };
    const state = j.state === "MERGED" ? "merged" : j.state === "CLOSED" ? "closed" : "open";
    return { n, state, ...(j.url ? { url: j.url } : {}) };
  } catch {
    return undefined;
  }
}

export async function refresh(cli: string[] = [], now = Date.now()): Promise<DockerScan> {
  const base = {
    version: VERSION,
    host: hostname(),
    at: now,
    totals: EMPTY,
    reclaimable: EMPTY,
    images: [],
    containers: [],
    volumes: [],
    cache: { size: 0, reclaimable: 0, count: 0 },
    stacks: [],
  };
  let scan: DockerScan;
  if (!dockerBin()) scan = { ...base, state: "missing" };
  else {
    const v = await docker(["version", "--format", "{{.Server.Version}}"], 20_000);
    if (!v.ok) {
      scan = { ...base, state: "stopped", daemonError: tail(v.err || v.out, 3) };
    } else {
      const [summary, full, stats, projects] = await Promise.all([
        docker(["system", "df", "--format", "{{json .}}"]),
        docker(["system", "df", "-v", "--format", "{{json .}}"], 10 * 60_000),
        docker(["stats", "--no-stream", "--format", "{{json .}}"], 120_000),
        lulWorkrProjects(cli),
      ]);
      let df: RawDf = {};
      try {
        df = JSON.parse(full.out) as RawDf;
      } catch {}
      const model = buildModel({
        df,
        summary: parseJsonLines<RawDfSummary>(summary.out),
        stats: parseJsonLines<RawStats>(stats.out),
        cfgs: projects.cfgs,
        lulWorkr: lulWorkrVersion(),
        projects: projects.names,
        now,
      });
      for (const s of model.stacks) {
        const slug =
          s.kind === "workr"
            ? projects.cfgs.find((c) => s.name.startsWith(`${c.prefix}-`))?.slug
            : undefined;
        if (!s.pr) continue;
        const pr = slug ? await prState(slug, s.pr.n) : undefined;
        // the PR's state unknown (no gh, no repo): never „aufräumbar“ on a guess
        if (pr) s.pr = pr;
        else delete s.pr;
      }
      scan = { ...base, state: "ok", server: v.out.trim(), ...model };
    }
  }
  writeJson(scanFile(), scan);
  rmSync(claimFile(), { force: true });
  return scan;
}

function kick(cli: string[], force: boolean, now: number): void {
  const last = readScan();
  if (!force && last && now - last.at < TTL) return;
  if (!cli.length || !claim(claimFile(), JOB_MS, now)) return;
  const req = join(dir(), "refresh-request.json");
  writeFileSync(req, `${JSON.stringify({ op: "refresh" })}\n`);
  spawnDetached([...cli, "gate"], {
    env: { ...Bun.env, SSH_ORIGINAL_COMMAND: "docker", BUN_BE_BUN: undefined },
    stdin: req,
  });
}

export function disk(): { mount: string; total: number; free: number } | undefined {
  const r = Bun.spawnSync(["df", "-k", "-P", home()], { stdout: "pipe", stderr: "ignore" });
  const f = r.stdout.toString().trim().split("\n")[1]?.split(/\s+/);
  if (!f || f.length < 6) return undefined;
  const total = Number(f[1]) * 1024;
  const free = Number(f[3]) * 1024;
  return Number.isFinite(total) && Number.isFinite(free)
    ? { mount: f.slice(5).join(" "), total, free }
    : undefined;
}

// ── entries by key ─────────────────────────────────────────────────────────────────────────────────

type Entry =
  | { kind: "image"; item: DockerImage }
  | { kind: "container"; item: DockerContainer }
  | { kind: "volume"; item: DockerVolume }
  | { kind: "stack"; item: DockerStack }
  | { kind: "buildcache" }
  | { kind: "dangling" };

function entry(scan: DockerScan, key: string): Entry | null {
  if (key === "buildcache") return { kind: "buildcache" };
  if (key === "dangling") return { kind: "dangling" };
  const [kind, ...rest] = key.split(":");
  const id = rest.join(":");
  if (kind === "image") {
    const item = scan.images.find((i) => i.id === id);
    return item ? { kind, item } : null;
  }
  if (kind === "container") {
    const item = scan.containers.find((c) => c.id === id);
    return item ? { kind, item } : null;
  }
  if (kind === "volume") {
    const item = scan.volumes.find((v) => v.name === id);
    return item ? { kind, item } : null;
  }
  if (kind === "stack") {
    const item = scan.stacks.find((s) => s.key === id);
    return item ? { kind, item } : null;
  }
  return null;
}

function labelOf(e: Entry): string {
  switch (e.kind) {
    case "image":
      return `Image ${e.item.ref}`;
    case "container":
      return `Container ${e.item.name}`;
    case "volume":
      return `Volume ${e.item.name}`;
    case "stack":
      return `Stack ${e.item.name}`;
    case "buildcache":
      return "Build-Cache";
    case "dangling":
      return "Images ohne Namen";
  }
}

function refusalOf(e: Entry, force: boolean): string | null {
  switch (e.kind) {
    case "image":
      return imageRefusal(e.item);
    case "container":
      return containerRefusal(e.item);
    case "volume":
      return volumeRefusal(e.item);
    case "stack":
      return stackRefusal(e.item, force);
    default:
      return null;
  }
}

// ── jobs ───────────────────────────────────────────────────────────────────────────────────────────

const ok = (r: { ok: boolean; out: string; err: string }, what: string) => {
  if (!r.ok) throw new Error(`${what}: ${tail(`${r.out}\n${r.err}`)}`);
};

/** Runs one removal – checked once more against Docker right now (a container may have started meanwhile). */
async function runJob(job: CleanJob): Promise<void> {
  const scan = readScan();
  const e = scan ? entry(scan, job.key) : null;
  if (!e) throw new Error("Nicht mehr in der Liste – neu prüfen.");
  switch (e.kind) {
    case "image": {
      const users = await docker(["ps", "-a", "-q", "--filter", `ancestor=${e.item.id}`]);
      if (users.out.trim()) throw new Error("Ein Container benutzt es inzwischen.");
      return ok(
        await docker(["image", "rm", e.item.ref], 10 * 60_000),
        `docker image rm ${e.item.ref}`,
      );
    }
    case "container": {
      const st = await docker(["container", "inspect", "-f", "{{.State.Status}}", e.item.id]);
      if (st.ok && isRunning(st.out.trim())) throw new Error("Läuft inzwischen – nicht entfernt.");
      return ok(
        await docker(["container", "rm", e.item.id], 10 * 60_000),
        `docker container rm ${e.item.name}`,
      );
    }
    case "volume": {
      const users = await docker(["ps", "-a", "-q", "--filter", `volume=${e.item.name}`]);
      if (users.out.trim()) throw new Error("Hängt inzwischen an einem Container.");
      return ok(
        await docker(["volume", "rm", e.item.name], 10 * 60_000),
        `docker volume rm ${e.item.name}`,
      );
    }
    case "buildcache":
      return ok(await docker(["builder", "prune", "-f"], 60 * 60_000), "docker builder prune");
    case "dangling":
      return ok(await docker(["image", "prune", "-f"], 30 * 60_000), "docker image prune");
    case "stack": {
      const s = e.item;
      const why = stackRefusal(s, !!job.opts?.force);
      if (why) throw new Error(why);
      if (s.kind === "compose") {
        const args = ["compose", "-p", s.name, "down", ...(job.opts?.volumes ? ["--volumes"] : [])];
        return ok(await docker(args, 30 * 60_000), `docker ${args.join(" ")}`);
      }
      const t = s.teardown;
      if (!t?.cwd || !existsSync(t.cwd)) throw new Error(`Projektordner fehlt: ${t?.cwd ?? "?"}`);
      return ok(
        await run(["sh", "-c", t.cmd], { cwd: t.cwd, timeoutMs: 45 * 60_000, env: jobEnv() }),
        t.cmd,
      );
    }
  }
}

const jobs = new JobQueue("docker", runJob);

/** The removal jobs as the apps see them (a job whose worker died has failed); queued ones get a worker. */
export const liveJobs = (now: number, cli: string[], spawn: Spawn): CleanJob[] =>
  jobs.live(now, cli, spawn);

/** What `retry` / `dismiss` take for a job's key: the entry's key itself. */
export const jobRef = (key: string) => ({ key });

/** Checks the entries now (refusals answer at once) and queues them; with many, a refused one fails on its row. */
function queueRemove(req: DockerRequest, now: number) {
  const scan = readScan();
  if (!scan || scan.state !== "ok") throw new Error("Docker ist nicht geprüft – neu prüfen.");
  const keys = [...new Set(req.keys ?? [])];
  if (!keys.length) throw new Error("Nichts ausgewählt.");
  const opts = { ...(req.force ? { force: true } : {}), ...(req.volumes ? { volumes: true } : {}) };
  let queued = 0;
  let failed = 0;
  for (const key of keys) {
    const e = entry(scan, key);
    const why = e ? refusalOf(e, !!req.force) : "Nicht mehr in der Liste – neu prüfen.";
    if (why && keys.length === 1) throw new Error(why);
    if (why || !e) {
      jobs.fail(key, e ? labelOf(e) : key, now, why ?? "");
      failed++;
      continue;
    }
    jobs.queue(key, labelOf(e), now, Object.keys(opts).length ? opts : undefined);
    queued++;
  }
  log("docker", `Aufräumen eingereiht: ${queued}, abgelehnt: ${failed}`);
  return { ok: true, queued, failed };
}

// ── the view ───────────────────────────────────────────────────────────────────────────────────────

type JobView = Pick<CleanJob, "phase" | "startedAt" | "error">;
const jobView = (j: CleanJob | undefined): { job?: JobView } =>
  j
    ? { job: { phase: j.phase, startedAt: j.startedAt, ...(j.error ? { error: j.error } : {}) } }
    : {};

/** The cached scan with the live parts: aufräumbar, why an entry can't go, each entry's job. */
function view(now: number, list: CleanJob[]) {
  const scan = readScan();
  const byKey = new Map(list.map((j) => [j.key, j]));
  const scanning = now - mtimeOf(claimFile()) < JOB_MS;
  if (!scan)
    return { host: hostname(), at: null, scanning, state: "ok" as const, disk: disk(), jobs: list };
  return {
    ...scan,
    scanning,
    disk: disk(),
    images: scan.images.map((i) => ({
      ...i,
      tidy: imageTidy(i),
      refusal: imageRefusal(i),
      ...jobView(byKey.get(`image:${i.id}`)),
    })),
    containers: scan.containers.map((c) => ({
      ...c,
      tidy: containerTidy(c, now),
      refusal: containerRefusal(c),
      ...jobView(byKey.get(`container:${c.id}`)),
    })),
    volumes: scan.volumes.map((v) => ({
      ...v,
      tidy: volumeTidy(v),
      refusal: volumeRefusal(v),
      ...jobView(byKey.get(`volume:${v.name}`)),
    })),
    stacks: scan.stacks.map((s) => ({
      ...s,
      tidy: stackTidy(s, now),
      // what the confirmation must say yes to (force), and what no confirmation overrides
      refusal: stackRefusal(s, false),
      blocked: stackRefusal(s, true),
      ...jobView(byKey.get(`stack:${s.key}`)),
    })),
    cache: { ...scan.cache, tidy: scan.cache.reclaimable > 0, ...jobView(byKey.get("buildcache")) },
    dangling: jobView(byKey.get("dangling")).job ?? null,
    jobs: list,
  };
}

// ── gate entry ─────────────────────────────────────────────────────────────────────────────────────

export async function dockerGate(
  req: DockerRequest,
  deps: { cli: string[]; now?: number; spawn?: Spawn },
): Promise<unknown> {
  const now = deps.now ?? Date.now();
  const spawn = deps.spawn ?? spawnDetached;
  switch (req.op ?? "scan") {
    case "scan":
    case "rescan":
      kick(deps.cli, req.op === "rescan", now);
      return view(now, jobs.live(now, deps.cli, spawn));
    case "refresh":
      await refresh(deps.cli, now);
      return { ok: true };
    case "remove": {
      const r = queueRemove(req, now);
      jobs.kick(deps.cli, spawn);
      return r;
    }
    case "retry": {
      const old = jobs.get(req.key ?? "");
      if (!old || old.phase !== "failed") throw new Error("Kein fehlgeschlagener Auftrag.");
      jobs.dismiss(old.key);
      const r = queueRemove(
        { keys: [old.key], force: old.opts?.force, volumes: old.opts?.volumes },
        now,
      );
      jobs.kick(deps.cli, spawn);
      return r;
    }
    case "dismiss":
      jobs.dismiss(req.key ?? "");
      return { ok: true };
    case "work":
      // what is gone shows as gone: a fresh scan once the queue is empty
      await jobs.work(async () => void (await refresh(deps.cli)));
      return { ok: true };
    default:
      throw new Error("unbekannte Aktion");
  }
}

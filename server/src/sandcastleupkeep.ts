/**
 * `hollr gate sandcastle` upkeep ops (board Versionen, „Einrichten & Aktualisieren“): what each lul-workr project on
 * this machine needs next, and the steps the board starts on the user's click – a migrate preview (nothing written
 * into the project), the migration as a PR from its own worktree on branch `lul-workr/migrate-bundle` (never a
 * commit on the default branch), a fast-forward pull of a clean checkout, an image build. Cloning stays
 * `setup-clone`, updating lul-workr itself gate `tools`. Every command is a fixed argv; long steps are detached jobs
 * (sandcastlesetup.ts `startJob`) that outlive this call.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { hostname } from "node:os";
import { dirname, join, relative } from "node:path";
import { type Project, projectCache, run, type SandcastleRequest, stateDir } from "./sandcastle";
import {
  binOf,
  jobBase,
  jobEnv,
  jobState,
  type PackageManager,
  packageManagerOf,
  placeOf,
  type SetupDeps,
  type SetupJob,
  startJob,
  validSlug,
} from "./sandcastlesetup";

/** The one branch a migration is built on: the board finds its PR on GitHub by this head. */
export const MIGRATE_BRANCH = "lul-workr/migrate-bundle";
const MAX_SLUGS = 60;
const MAX_DIFF = 40_000;
const JOB_KINDS = ["clone", "migrate", "pull", "image"] as const;

const machine = () => hostname().replace(/\.local$/, "");
const home = () => Bun.env.HOME ?? "";
const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");

/** `lul-workr project check --json`, reduced to what the board shows. */
export interface CheckReport {
  mode: "bundle" | "forked" | "none";
  ok: boolean;
  required: string | null;
  installed: string | null;
  satisfied: boolean | null;
  problems: string[];
  warnings: string[];
}

export interface UpkeepProject {
  slug: string;
  /** the checkout, or where `setup-clone` puts it */
  path: string;
  cloned: boolean;
  /** null: not cloned, or lul-workr missing / no answer (`checkError` says why) */
  check: CheckReport | null;
  checkError?: string;
  /** bundle projects: why the sandbox image must be built, null = current; absent = not known (no Docker) */
  image?: string | null;
  imageError?: string;
  /** the checkout's branch and whether its tracked files are unchanged (a pull needs both) */
  git: { branch: string | null; clean: boolean; defaultBranch: string } | null;
  jobs: Partial<Record<(typeof JOB_KINDS)[number], SetupJob>>;
  /** the PR the last migrate job opened or found */
  pr: { number: number; url: string } | null;
}

export interface PreviewFile {
  path: string;
  kind: "add" | "change" | "remove";
  /** unified diff with whitespace ignored (cut at 40 KB); null for a removal */
  diff: string | null;
  added: number;
  removed: number;
  /** the file also changes in whitespace the diff hides (indentation) */
  whitespace: boolean;
}

// ── pure parts ───────────────────────────────────────────────────────────────────────────────────

/** The checker's JSON, reduced; null when it is not a report. */
export function parseCheck(out: string): CheckReport | null {
  let r: Record<string, unknown>;
  try {
    r = JSON.parse(out);
  } catch {
    return null;
  }
  if (!r || typeof r !== "object" || !["bundle", "forked", "none"].includes(String(r.mode)))
    return null;
  const lw = (r.lulWorkr ?? {}) as Record<string, unknown>;
  const strs = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  return {
    mode: r.mode as CheckReport["mode"],
    ok: r.ok === true,
    required: typeof lw.required === "string" ? lw.required : null,
    installed: typeof lw.installed === "string" ? lw.installed : null,
    satisfied: typeof lw.satisfied === "boolean" ? lw.satisfied : null,
    problems: strs(r.problems),
    warnings: strs(r.warnings),
  };
}

/** The PR a migrate job's log names last (`PR: https://github.com/o/r/pull/12`). */
export function prOfLog(log: string | null | undefined): { number: number; url: string } | null {
  const all = [...(log ?? "").matchAll(/(https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/pull\/(\d+))/g)];
  const m = all.at(-1);
  return m?.[1] && m[2] ? { number: Number(m[2]), url: m[1] } : null;
}

/** Lines added and removed in a unified diff (headers not counted). */
export function diffStat(diff: string): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const l of diff.split("\n")) {
    if (l.startsWith("+++") || l.startsWith("---")) continue;
    if (l.startsWith("+")) added++;
    else if (l.startsWith("-")) removed++;
  }
  return { added, removed };
}

/** The package manager's „only update the lockfile“ (the migration drops a devDependency); null = none exists. */
export function lockfileArgv(
  pm: PackageManager,
  bin: (n: string) => string | undefined,
): string[] | null {
  const args =
    pm.name === "yarn"
      ? pm.berry
        ? ["install", "--mode=update-lockfile"]
        : null
      : pm.name === "npm"
        ? ["install", "--package-lock-only", "--ignore-scripts"]
        : ["install", "--lockfile-only", "--ignore-scripts"];
  if (!args || !pm.lockfile) return null;
  const direct = bin(pm.name);
  if (direct) return [direct, ...args];
  const corepack = (pm.name === "yarn" || pm.name === "pnpm") && bin("corepack");
  return corepack ? [corepack, pm.name, ...args] : null;
}

/** The sandbox image lul-workr builds for a bundle project (its `image` config, engine/src/image.ts). */
export function imageSpec(
  cfg: unknown,
  version: string,
): { base: string; name: string; extras: string[] } | null {
  const c = (cfg ?? {}) as { project?: unknown; engine?: { sandcastle?: { image?: unknown } } };
  const image = c.engine?.sandcastle?.image;
  if (typeof c.project !== "string" && image === undefined) return null;
  const obj =
    image && typeof image === "object"
      ? (image as { name?: unknown; node?: unknown; extras?: unknown })
      : null;
  const node = typeof obj?.node === "number" ? obj.node : 24;
  const name =
    typeof image === "string"
      ? image
      : typeof obj?.name === "string"
        ? obj.name
        : `sandcastle:${String(c.project)}`;
  const extras = Array.isArray(obj?.extras)
    ? obj.extras.filter((x): x is string => typeof x === "string")
    : [];
  return { base: `lul-workr-sandbox:${version}-node${node}`, name, extras };
}

// ── helpers ──────────────────────────────────────────────────────────────────────────────────────

function lulWorkrBin(deps: SetupDeps): string {
  const bin = binOf(deps)("lul-workr") ?? join(home(), ".local", "bin", "lul-workr");
  if (!existsSync(bin)) throw new Error(`lul-workr ist auf ${machine()} nicht installiert.`);
  return bin;
}

const lines = (s: string) => s.trim().split("\n").slice(-3).join(" ") || "ohne Meldung";

function slugsOf(v: unknown): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > MAX_SLUGS)
    throw new Error(`slugs muss eine Liste mit höchstens ${MAX_SLUGS} Repos sein.`);
  return [...new Set(v.map(validSlug))];
}

/** The project as this machine's scan knows it – steps only run on a known checkout. */
async function knownProject(req: SandcastleRequest, deps: SetupDeps): Promise<Project> {
  const slug = validSlug(req.slug).toLowerCase();
  const p = (await projectCache(deps)).projects.find(
    (x) => x.slug.toLowerCase() === slug && !x.error,
  );
  if (!p) throw new Error(`${req.slug} ist auf ${machine()} nicht ausgecheckt.`);
  return p;
}

async function check(
  root: string,
  deps: SetupDeps,
): Promise<{ check: CheckReport | null; error?: string }> {
  let bin: string;
  try {
    bin = lulWorkrBin(deps);
  } catch (err) {
    return { check: null, error: (err as Error).message };
  }
  // exits 1 when it found problems – the report is on stdout either way
  const r = await run([bin, "project", "check", "--json", "--dir", root], {
    timeoutMs: 30_000,
    env: jobEnv(),
  });
  const report = parseCheck(r.out);
  return report
    ? { check: report }
    : { check: null, error: `project check: ${lines(r.err || r.out)}` };
}

async function gitState(root: string, defaultBranch: string): Promise<UpkeepProject["git"]> {
  const [branch, status] = await Promise.all([
    run(["git", "-C", root, "branch", "--show-current"]),
    run(["git", "-C", root, "status", "--porcelain", "--untracked-files=no"]),
  ]);
  if (!status.ok) return null;
  return { branch: branch.out.trim() || null, clean: status.out.trim() === "", defaultBranch };
}

/** Why the project's sandbox image must be built (null = current), like lul-workr's imageStatus. */
async function imageState(
  root: string,
  installed: string,
  deps: SetupDeps,
): Promise<{ image?: string | null; imageError?: string }> {
  let cfg: unknown;
  try {
    cfg = JSON.parse(readFileSync(join(root, ".lul-workr.json"), "utf8"));
  } catch {
    return {};
  }
  const spec = imageSpec(cfg, installed);
  const docker = binOf(deps)("docker");
  if (!spec || !docker) return docker ? {} : { imageError: "Docker fehlt" };
  const inspect = (image: string, format: string) =>
    run([docker, "image", "inspect", "-f", format, image], { timeoutMs: 15_000, env: jobEnv() });
  const base = await inspect(spec.base, "{{.Id}}");
  if (!base.ok && /daemon|connect|running/i.test(base.err))
    return { imageError: "Docker läuft nicht" };
  if (!base.ok) return { image: `Basis-Image ${spec.base} fehlt` };
  const own = await inspect(
    spec.name,
    '{{.Id}}|{{index .Config.Labels "lul-workr.base"}}|{{index .Config.Labels "lul-workr.dockerfile"}}',
  );
  if (!own.ok) return { image: `Projekt-Image ${spec.name} fehlt` };
  const [, builtFrom, hash] = own.out.trim().split("|");
  if (builtFrom !== base.out.trim())
    return { image: `${spec.name} ist nicht aus ${spec.base} gebaut` };
  let dockerfile: string;
  try {
    dockerfile = readFileSync(join(root, ".sandcastle", "Dockerfile"), "utf8");
  } catch {
    return { image: ".sandcastle/Dockerfile fehlt" };
  }
  const want = createHash("sha256")
    .update(dockerfile)
    .update("\0")
    .update(spec.extras.join(" "))
    .digest("hex")
    .slice(0, 16);
  return { image: hash === want ? null : ".sandcastle/Dockerfile oder image.extras geändert" };
}

function jobsOf(slug: string): UpkeepProject["jobs"] {
  const jobs: UpkeepProject["jobs"] = {};
  for (const kind of JOB_KINDS) {
    const j = jobState(slug, kind);
    if (j) jobs[kind] = j;
  }
  return jobs;
}

// ── ops ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * `upkeep-state`: per project of this machine (and per asked slug it lacks: where a clone would go) the check, the
 * image, the checkout's branch and cleanliness, and the jobs of the Versionen steps.
 */
async function upkeepState(req: SandcastleRequest, deps: SetupDeps) {
  const asked = slugsOf(req.slugs);
  const cache = await projectCache(deps);
  const known = cache.projects.filter((p) => !p.error && p.slug);
  const slugs = [...new Set([...known.map((p) => p.slug), ...asked])];
  const projects = await Promise.all(
    slugs.map(async (slug): Promise<UpkeepProject> => {
      // jobs first: a finished job's result (the clone, the pull) is in what is read after it
      const jobs = jobsOf(slug);
      const p = known.find((x) => x.slug.toLowerCase() === slug.toLowerCase());
      const place = p ? { root: p.root, path: p.root } : await placeOf(cache, slug);
      const out: UpkeepProject = {
        slug,
        path: place.path,
        cloned: !!place.root,
        check: null,
        git: null,
        jobs,
        pr: prOfLog(jobs.migrate?.log),
      };
      if (!place.root) return out;
      const [c, g] = await Promise.all([
        check(place.root, deps),
        gitState(place.root, p?.defaultBranch ?? "main"),
      ]);
      out.check = c.check;
      if (c.error) out.checkError = c.error;
      out.git = g;
      if (c.check?.mode === "bundle" && c.check.installed)
        Object.assign(out, await imageState(place.root, c.check.installed, deps));
      return out;
    }),
  );
  return { host: machine(), projects };
}

function walk(dir: string, base = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? walk(join(dir, e.name), base)
      : e.isFile()
        ? [relative(base, join(dir, e.name))]
        : [],
  );
}

async function fileDiff(a: string | null, b: string, path: string): Promise<PreviewFile> {
  const from = a ?? "/dev/null";
  const args = ["git", "diff", "--no-index", "--no-color", "--no-ext-diff", "-U3"];
  const [w, plain] = await Promise.all([
    run([...args, "-w", "--", from, b]),
    run([...args, "--numstat", "--", from, b]),
  ]);
  const body = w.out.split("\n");
  // drop git's header (diff --git, index, ---/+++ with the temp paths) – the board names the file itself
  const start = body.findIndex((l) => l.startsWith("@@"));
  const diff = start < 0 ? "" : body.slice(start).join("\n");
  const stat = diffStat(diff);
  const [plainAdded = "0", plainRemoved = "0"] = plain.out.trim().split(/\s+/);
  return {
    path,
    kind: a ? "change" : "add",
    diff: diff.length > MAX_DIFF ? `${diff.slice(0, MAX_DIFF)}\n… (gekürzt)` : diff,
    ...stat,
    whitespace: Number(plainAdded) + Number(plainRemoved) > stat.added + stat.removed,
  };
}

/**
 * `upkeep-preview`: `lul-workr project migrate --out <temp>` for the checkout as it is, and per proposed file its
 * diff against the checkout; the temp folder is removed again, the project is not touched.
 */
async function upkeepPreview(req: SandcastleRequest, deps: SetupDeps) {
  const p = await knownProject(req, deps);
  const bin = lulWorkrBin(deps);
  const parent = join(stateDir(), "upkeep");
  mkdirSync(parent, { recursive: true });
  const out = mkdtempSync(join(parent, "preview-"));
  try {
    const r = await run([bin, "project", "migrate", "--out", out, "--dir", p.root], {
      timeoutMs: 120_000,
      env: jobEnv(),
    });
    if (!r.ok) throw new Error(`project migrate: ${lines(r.err || r.out)}`);
    let manifest: { remove?: string[]; mapped?: string[]; unmapped?: string[] } = {};
    try {
      manifest = JSON.parse(readFileSync(join(out, "lul-workr-migration.json"), "utf8"));
    } catch {}
    const proposed = walk(out).filter((f) => f !== "lul-workr-migration.json");
    const changed = await Promise.all(
      proposed.map((f) =>
        fileDiff(existsSync(join(p.root, f)) ? join(p.root, f) : null, join(out, f), f),
      ),
    );
    const removed: PreviewFile[] = (manifest.remove ?? []).map((f) => {
      let n = 0;
      try {
        n = readFileSync(join(p.root, f), "utf8").split("\n").length;
      } catch {}
      return { path: f, kind: "remove", diff: null, added: 0, removed: n, whitespace: false };
    });
    const [head, branch, status] = await Promise.all([
      run(["git", "-C", p.root, "rev-parse", "--short", "HEAD"]),
      run(["git", "-C", p.root, "branch", "--show-current"]),
      run(["git", "-C", p.root, "status", "--porcelain", "--untracked-files=no"]),
    ]);
    return {
      host: machine(),
      slug: p.slug,
      branch: MIGRATE_BRANCH,
      base: {
        branch: branch.out.trim() || null,
        sha: head.out.trim(),
        dirty: status.out.trim() !== "",
        defaultBranch: p.defaultBranch,
      },
      files: [
        ...changed.filter((f) => f.kind === "add" || f.added + f.removed > 0 || f.whitespace),
        ...removed,
      ],
      mapped: manifest.mapped ?? [],
      unmapped: manifest.unmapped ?? [],
    };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

/**
 * The migrate job: each step is skipped when an earlier attempt already did it, so „Erneut versuchen“ goes on where
 * it failed – worktree (from origin/<default>, or the local branch of an earlier attempt), migrate in place, lockfile,
 * commit, push, PR (or the open one). `$@` after the fixed arguments: the lockfile update, empty for none.
 */
export const MIGRATE_SCRIPT = `set -e
root=$1 wt=$2 br=$3 base=$4 lw=$5 gh=$6 slug=$7 body=$8 out=$9
shift 9
say() { printf '\\n$ %s\\n' "$*"; }
if [ ! -d "$wt" ]; then
  say git fetch origin "$base"
  git -C "$root" fetch -q origin "$base"
  if git -C "$root" show-ref --verify --quiet "refs/heads/$br"; then
    say git worktree add "$wt" "$br"
    git -C "$root" worktree add -q "$wt" "$br"
  else
    say git worktree add -b "$br" "$wt" "origin/$base"
    git -C "$root" worktree add -q --no-track -b "$br" "$wt" "origin/$base"
  fi
fi
cd "$wt"
if [ -f .sandcastle/main.mts ]; then
  say lul-workr project migrate --out . --dir .
  if ! "$lw" project migrate --out "$wt" --dir "$wt" > "$out" 2>&1; then cat "$out"; exit 1; fi
  cat "$out"
  if [ $# -gt 0 ]; then say "$@"; "$@"; fi
  git add -A
  say git commit
  git -c core.hooksPath=/dev/null commit -q --no-verify -m "chore(lul-workr): Schleife aufs Bundle umstellen"
fi
say git push -u origin "$br"
git push -u origin "$br"
url=$("$gh" pr view "$br" --repo "$slug" --json url,state -q 'select(.state != "CLOSED") | .url' 2>/dev/null || true)
if [ -z "$url" ]; then
  { printf '%s\\n\\n' 'Stellt die abgezweigte Sandcastle-Schleife auf das lul-workr-Bundle um (lul-workr project migrate, aus Hollr › Sandcastle › Versionen).'
    printf '%s\\n\\n' 'Der Commit lief ohne lokale Hooks (frischer Arbeitsordner ohne node_modules) – die Prüfungen macht die CI.'
    if [ -s "$out" ]; then printf '\\x60\\x60\\x60\\n'; cat "$out"; printf '\\x60\\x60\\x60\\n'; fi; } > "$body"
  say gh pr create --base "$base" --head "$br"
  url=$("$gh" pr create --repo "$slug" --base "$base" --head "$br" --title "chore(lul-workr): Schleife aufs Bundle umstellen" --body-file "$body")
fi
echo "PR: $url"
`;

/**
 * `upkeep-migrate`: the migration of a forked project as a PR, detached (`upkeep-state` reports the job and its PR).
 * Nothing is committed on the default branch: everything happens in the project's own worktree on MIGRATE_BRANCH.
 */
async function upkeepMigrate(req: SandcastleRequest, deps: SetupDeps) {
  const p = await knownProject(req, deps);
  // its own worktree per project, under hollr's state (never inside the projects folder)
  const wt = join(
    stateDir(),
    "upkeep",
    "worktrees",
    `${p.slug.split("/")[1] ?? "repo"}-${sha1(p.slug.toLowerCase()).slice(0, 8)}`,
  );
  if (p.lulWorkr.mode !== "forked" && !existsSync(wt))
    throw new Error(`${p.slug} ist nicht abgezweigt – nichts umzustellen.`);
  const lw = lulWorkrBin(deps);
  const gh = binOf(deps)("gh");
  if (!gh) throw new Error(`gh ist auf ${machine()} nicht installiert.`);
  const pm = packageManagerOf(p.root);
  const lock = pm ? (lockfileArgv(pm, binOf(deps)) ?? []) : [];
  mkdirSync(dirname(wt), { recursive: true });
  const base = jobBase(p.slug, "migrate");
  const argv = [
    "sh",
    "-c",
    MIGRATE_SCRIPT,
    "sh",
    p.root,
    wt,
    MIGRATE_BRANCH,
    p.defaultBranch,
    lw,
    gh,
    p.slug,
    `${base}.body.md`,
    `${base}.migrate.txt`,
    ...lock,
  ];
  return { worktree: wt, branch: MIGRATE_BRANCH, job: startJob(p.slug, "migrate", argv, p.root) };
}

/** `upkeep-pull`: `git pull --ff-only` – only a clean checkout on its default branch. */
async function upkeepPull(req: SandcastleRequest, deps: SetupDeps) {
  const p = await knownProject(req, deps);
  const g = await gitState(p.root, p.defaultBranch);
  if (!g) throw new Error(`${p.root} ist kein Git-Checkout.`);
  if (g.branch !== p.defaultBranch)
    throw new Error(
      `${p.slug} steht auf ${g.branch ?? "keinem Branch"}, nicht auf ${p.defaultBranch} – auf dem Rechner selbst wechseln.`,
    );
  if (!g.clean) throw new Error(`${p.slug} hat lokale Änderungen – nicht gezogen.`);
  return { job: startJob(p.slug, "pull", ["git", "pull", "--ff-only"], p.root) };
}

/** `upkeep-image`: `lul-workr image build` in the checkout (base image, then the project image). */
async function upkeepImage(req: SandcastleRequest, deps: SetupDeps) {
  const p = await knownProject(req, deps);
  if (p.lulWorkr.mode !== "bundle")
    throw new Error(`${p.slug} läuft nicht auf dem Bundle – kein Image zu bauen.`);
  if (!binOf(deps)("docker")) throw new Error(`Docker fehlt auf ${machine()}.`);
  return {
    job: startJob(p.slug, "image", [lulWorkrBin(deps), "image", "build", "--dir", p.root], p.root),
  };
}

export const UPKEEP_OPS = [
  "upkeep-state",
  "upkeep-preview",
  "upkeep-migrate",
  "upkeep-pull",
  "upkeep-image",
] as const;

export async function sandcastleUpkeep(
  req: SandcastleRequest,
  deps: SetupDeps = {},
): Promise<unknown> {
  switch (req.op) {
    case "upkeep-state":
      return upkeepState(req, deps);
    case "upkeep-preview":
      return upkeepPreview(req, deps);
    case "upkeep-migrate":
      return upkeepMigrate(req, deps);
    case "upkeep-pull":
      return upkeepPull(req, deps);
    case "upkeep-image":
      return upkeepImage(req, deps);
    default:
      throw new Error(`Unbekannte Operation „${String(req.op ?? "")}“.`);
  }
}

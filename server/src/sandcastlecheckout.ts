/**
 * `hollr gate sandcastle` checkout ops (ticket panel „Auschecken“): a PR's branch as a herdr worktree space on this
 * machine. An existing checkout of the branch is opened, never a second one made; a checkout this op opens or makes
 * gets the main checkout's untracked setup files and starts its dependency install in its root pane. Nothing is ever
 * deleted or reset: a local branch is only fast-forwarded to origin, a diverged one is checked out as it is.
 */
import { chmodSync, copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { setHidden } from "./hiddenspaces";
import { type Exec, execHerdr } from "./herdr";
import { projectBySlug, projectCache, run, type SandcastleRequest } from "./sandcastle";
import {
  binOf,
  installArgv,
  packageManagerOf,
  SETUP_FILES,
  type SetupDeps,
} from "./sandcastlesetup";

/** git's last error lines, on one line. */
const gitError = (err: string) => err.trim().split("\n").slice(-3).join(" ") || "ohne Meldung";

export type Git = (
  args: string[],
  cwd: string,
) => Promise<{ ok: boolean; out: string; err: string }>;

export interface CheckoutDeps extends SetupDeps {
  /** herdr (default: the CLI); tests fake it */
  exec?: Exec;
  /** git in a folder (default: the CLI, 60 s) */
  git?: Git;
}

/** A checkout of the project's repo. */
export interface BranchCheckout {
  path: string;
  /** its herdr workspace when open */
  ws?: string;
  /** the project's main checkout (not a linked worktree) */
  main: boolean;
}

type Checkout = BranchCheckout & { branch: string };

export interface CheckoutResult {
  ws: string;
  pane: string;
  path: string;
  /** an existing checkout was opened – nothing created */
  existed: boolean;
  /** what the user should know (a diverged local branch) */
  note?: string;
}

const BRANCH_RE = /^[\w][\w./-]{0,120}$/;

const defaultGit: Git = (args, cwd) =>
  run(["git", "-C", cwd, ...args], {
    timeoutMs: 60_000,
    env: { ...Bun.env, GIT_TERMINAL_PROMPT: "0" },
  });

export function validBranch(v: unknown): string {
  const b = typeof v === "string" ? v.trim() : "";
  if (
    !BRANCH_RE.test(b) ||
    b.includes("..") ||
    b.endsWith("/") ||
    b.endsWith(".") ||
    b.endsWith(".lock")
  )
    throw new Error("Ungültiger Branch-Name.");
  return b;
}

/** The space's name: the branch without its type prefix (feature/TENDR-1153-x → TENDR-1153-x). */
export function labelOf(branch: string): string {
  const slash = branch.indexOf("/");
  return (slash > 0 ? branch.slice(slash + 1) : branch)
    .replace(/\//g, "-")
    .replace(/[^\p{L}\p{N} ._-]/gu, "")
    .slice(0, 40);
}

async function herdr(exec: Exec, args: string[], what: string): Promise<unknown> {
  try {
    return await exec(args);
  } catch (err) {
    throw new Error(`${what}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function checkoutsOf(exec: Exec, root: string): Promise<Checkout[]> {
  const listed = (await herdr(
    exec,
    ["worktree", "list", "--cwd", root],
    "herdr kennt die Checkouts nicht",
  )) as { worktrees?: Array<Record<string, unknown>> };
  return (listed?.worktrees ?? [])
    .filter((w) => typeof w.path === "string")
    .map((w) => ({
      branch: String(w.branch ?? ""),
      path: String(w.path),
      ...(w.open_workspace_id ? { ws: String(w.open_workspace_id) } : {}),
      main: w.is_linked_worktree !== true,
    }));
}

const withBranch = (all: Checkout[], branch: string): BranchCheckout[] =>
  all.filter((c) => c.branch === branch).map(({ branch: _, ...c }) => c);

/** herdr opens a worktree only together with its repo's main space, and closes that one only with the whole group:
 *  a main space opened just for this leaves the apps' lists instead (hiddenspaces.ts, „Versteckt“). */
async function hideOpenedMain(exec: Exec, root: string, before: Checkout[]): Promise<void> {
  if (before.some((c) => c.main && c.ws)) return;
  const main = (await checkoutsOf(exec, root)).find((c) => c.main)?.ws;
  if (main) setHidden([main], true);
}

/** The workspace's focused pane, else its first. */
async function paneOf(exec: Exec, ws: string): Promise<string> {
  const res = (await herdr(
    exec,
    ["pane", "list", "--workspace", ws],
    "herdr kennt den Space nicht",
  )) as {
    panes?: Array<{ pane_id?: string; focused?: boolean }>;
  };
  const panes = (res?.panes ?? []).filter((p) => p.pane_id);
  const pane = (panes.find((p) => p.focused) ?? panes[0])?.pane_id;
  if (!pane) throw new Error(`Space ${ws} hat keinen Pane.`);
  return pane;
}

/** ws and root pane of a `worktree create|open` answer. */
function spaceOf(created: unknown): { ws: string; pane: string; path?: string } {
  const c = (created ?? {}) as {
    root_pane?: { pane_id?: string };
    pane?: { pane_id?: string };
    workspace?: { workspace_id?: string };
    worktree?: { path?: string };
  };
  const pane = c.root_pane?.pane_id ?? c.pane?.pane_id;
  const ws = c.workspace?.workspace_id ?? pane?.split(":")[0];
  if (!pane || !ws) throw new Error("herdr hat keinen Space gemeldet.");
  return { ws, pane, ...(c.worktree?.path ? { path: c.worktree.path } : {}) };
}

/**
 * Makes the local branch the one to check out: a tracking branch where there is none, a fast-forward where origin
 * is ahead. Returns a note when the local branch went its own way (it is left as it is).
 */
async function prepareBranch(git: Git, root: string, branch: string): Promise<string | undefined> {
  const fetch = await git(["fetch", "origin", branch], root);
  if (!fetch.ok) {
    if (/couldn't find remote ref|not our ref|no such ref/i.test(fetch.err))
      throw new Error(`Branch ${branch} gibt es auf origin nicht.`);
    throw new Error(`git fetch ist fehlgeschlagen: ${gitError(fetch.err)}`);
  }
  const remote = `refs/remotes/origin/${branch}`;
  // `git fetch origin <branch>` updates origin/<branch> only with the usual fetch refspec: set it explicitly
  const head = await git(["rev-parse", "--verify", "--quiet", "FETCH_HEAD"], root);
  if (!head.ok) throw new Error(`Branch ${branch} gibt es auf origin nicht.`);
  const remoteSha = head.out.trim();
  const update = await git(["update-ref", remote, remoteSha], root);
  if (!update.ok)
    throw new Error(`origin/${branch} ließ sich nicht setzen: ${gitError(update.err)}`);
  const local = await git(["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], root);
  if (!local.ok) {
    const track = await git(["branch", "--track", branch, `origin/${branch}`], root);
    if (!track.ok)
      throw new Error(`Lokaler Branch ${branch} ließ sich nicht anlegen: ${gitError(track.err)}`);
    return undefined;
  }
  if (local.out.trim() === remoteSha) return undefined;
  const behind = await git(["merge-base", "--is-ancestor", `refs/heads/${branch}`, remote], root);
  if (!behind.ok)
    return "Lokaler Branch weicht von origin ab – ausgecheckt wurde der lokale Stand.";
  // no checkout has the branch (checked before), so moving it changes no working tree
  const ff = await git(["branch", "-f", branch, `origin/${branch}`], root);
  if (!ff.ok)
    throw new Error(`Lokaler Branch ${branch} ließ sich nicht nachziehen: ${gitError(ff.err)}`);
  return undefined;
}

/** The main checkout's untracked setup files the checkout lacks, same mode. */
function copySetupFiles(root: string, path: string): void {
  for (const f of SETUP_FILES) {
    const from = join(root, f);
    const to = join(path, f);
    if (!existsSync(from) || existsSync(to) || !statSync(from).isFile()) continue;
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    chmodSync(to, statSync(from).mode & 0o777);
  }
}

/** Setup files and the install for a checkout this op opened or made; a failed install start is only a note – the
 *  checkout stands, the user still lands in the space. */
async function prepare(
  exec: Exec,
  root: string,
  space: { pane: string; path: string },
  deps: CheckoutDeps,
): Promise<string | null> {
  copySetupFiles(root, space.path);
  return startInstall(exec, space.pane, space.path, deps).then(
    () => null,
    (err) =>
      `Installation ließ sich nicht starten: ${err instanceof Error ? err.message : String(err)}`,
  );
}

/**
 * Types the install into the pane's shell, so the user sees it run – with the package manager's full path where this
 * machine has one (a login shell may lack nvm's or bun's dirs); nothing without a package.json.
 */
async function startInstall(
  exec: Exec,
  pane: string,
  path: string,
  deps: CheckoutDeps,
): Promise<void> {
  const pm = packageManagerOf(path);
  if (!pm) return;
  let argv: string[];
  try {
    argv = installArgv(pm, binOf(deps));
  } catch {
    // not found here: the shell may still know it
    argv = installArgv(pm, (n) => n);
  }
  const command = argv
    .map((a) => (/^[\w./@=+-]+$/.test(a) ? a : `'${a.replace(/'/g, "'\\''")}'`))
    .join(" ");
  await exec(["pane", "send-text", pane, command]);
  await exec(["pane", "send-keys", pane, "enter"]);
}

async function branchCheckout(req: SandcastleRequest, deps: CheckoutDeps): Promise<CheckoutResult> {
  const branch = validBranch(req.branch);
  const { root } = projectBySlug(await projectCache(deps), req.slug);
  const exec = deps.exec ?? execHerdr;
  const git = deps.git ?? defaultGit;
  const label = labelOf(branch);
  const before = await checkoutsOf(exec, root);
  const found = withBranch(before, branch);
  const open = found.find((c) => c.ws);
  if (open?.ws)
    return { ws: open.ws, pane: await paneOf(exec, open.ws), path: open.path, existed: true };
  const closed = found[0];
  if (closed) {
    const opened = spaceOf(
      await herdr(
        exec,
        ["worktree", "open", "--cwd", root, "--path", closed.path, "--label", label, "--no-focus"],
        "Space ließ sich nicht öffnen",
      ),
    );
    await hideOpenedMain(exec, root, before);
    const failed = await prepare(exec, root, { pane: opened.pane, path: closed.path }, deps);
    return {
      ws: opened.ws,
      pane: opened.pane,
      path: closed.path,
      existed: true,
      ...(failed ? { note: failed } : {}),
    };
  }
  const note = await prepareBranch(git, root, branch);
  const created = spaceOf(
    await herdr(
      exec,
      ["worktree", "create", "--cwd", root, "--branch", branch, "--label", label, "--no-focus"],
      "Worktree ließ sich nicht anlegen",
    ),
  );
  const path =
    created.path ?? (await checkoutsOf(exec, root)).find((c) => c.ws === created.ws)?.path;
  if (!path) throw new Error("herdr hat den Ordner des Worktrees nicht gemeldet.");
  await hideOpenedMain(exec, root, before);
  const failed = await prepare(exec, root, { pane: created.pane, path }, deps);
  const notes = [note, failed].filter(Boolean).join(" ");
  return {
    ws: created.ws,
    pane: created.pane,
    path,
    existed: false,
    ...(notes ? { note: notes } : {}),
  };
}

export const CHECKOUT_OPS = ["branch-checkouts", "branch-checkout"] as const;

export async function sandcastleCheckout(
  req: SandcastleRequest,
  deps: CheckoutDeps = {},
): Promise<unknown> {
  switch (req.op) {
    case "branch-checkouts": {
      const branch = validBranch(req.branch);
      const { root } = projectBySlug(await projectCache(deps), req.slug);
      return { checkouts: withBranch(await checkoutsOf(deps.exec ?? execHerdr, root), branch) };
    }
    case "branch-checkout":
      return branchCheckout(req, deps);
    default:
      throw new Error(`Unbekannte Operation „${String(req.op ?? "")}“.`);
  }
}

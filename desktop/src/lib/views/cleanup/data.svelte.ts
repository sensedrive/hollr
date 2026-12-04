// „Aufräumen“: the scans of the machines the page shows, shared by the shell (the disk card, the tab sizes) and the
// Docker and Caches tabs. The shell polls them – every 2 s while a scan or a job runs somewhere, else every minute;
// an action reloads its machine at once.
import { errText } from "$lib/serverapi";
import { scanWorktrees, totals, type WorktreeScan } from "$lib/views/worktrees/worktrees";
import { type CachesScan, cachesTidyBytes, cachesTotal, type DiskPart, dockerTidyBytes, dockerTotal, type DockerScan, runningJobs, scanCaches, scanDocker } from "./cleanup";

export type Kind = "docker" | "caches" | "worktrees";

export const cleanup = $state({
  docker: {} as Record<string, DockerScan>,
  caches: {} as Record<string, CachesScan>,
  worktrees: {} as Record<string, WorktreeScan>,
  /** `${kind}|${server}` → the error of the last load */
  errors: {} as Record<string, string>,
});

export async function load(server: string, kind: Kind, rescan = false) {
  try {
    if (kind === "docker") cleanup.docker[server] = await scanDocker(server, rescan);
    else if (kind === "caches") cleanup.caches[server] = await scanCaches(server, rescan);
    else cleanup.worktrees[server] = await scanWorktrees(server, rescan);
    delete cleanup.errors[`${kind}|${server}`];
  } catch (e) {
    cleanup.errors[`${kind}|${server}`] = errText(e);
  }
}

export const loadAll = (server: string) => Promise.all((["docker", "caches", "worktrees"] as const).map((k) => load(server, k)));

/** something on this machine is being scanned or removed: the page asks again soon */
export function busy(server: string): boolean {
  const d = cleanup.docker[server];
  const c = cleanup.caches[server];
  const w = cleanup.worktrees[server];
  return !!d?.scanning || !!c?.scanning || !!w?.scanning || runningJobs(d) > 0 || runningJobs(c) > 0;
}

/** a scan runs on this machine (the disk card says „prüft …“) */
export const scanning = (server: string) =>
  !!cleanup.docker[server]?.scanning || !!cleanup.caches[server]?.scanning || !!cleanup.worktrees[server]?.scanning;

/** an older Hollr on the server lacks the command and answers "not_allowed" */
export const tooOld = (server: string, kind: Kind) => cleanup.errors[`${kind}|${server}`] === "not_allowed";

/** the disk and what each category takes of it, as far as the scans know */
export function diskOf(server: string) {
  const d = cleanup.docker[server];
  const c = cleanup.caches[server];
  const w = cleanup.worktrees[server];
  const wt = w ? totals(w.worktrees) : undefined;
  const parts: DiskPart[] = [
    { key: "worktrees", label: "Worktrees", size: wt?.size ?? 0, tidy: wt?.tidy ?? 0 },
    { key: "docker", label: "Docker", size: d?.state === "ok" ? dockerTotal(d) : 0, tidy: d?.state === "ok" ? dockerTidyBytes(d) : 0 },
    { key: "caches", label: "Caches", size: c ? cachesTotal(c) : 0, tidy: c ? cachesTidyBytes(c) : 0 },
  ];
  const ats = [d?.at, c?.at, w?.at].filter((x): x is number => !!x);
  return {
    disk: d?.disk ?? c?.disk ?? w?.disk,
    parts,
    at: ats.length ? Math.min(...ats) : null,
    known: { worktrees: !!w, docker: !!d, caches: !!c },
  };
}

// Names, colours and icons of the „Prozesse“ groups, leftovers and protections (German keys, i18n/procs.ts).
import type { Leftover, ProcEntry, ProcGroup, Protection } from "./procs";

export const GROUP_LABEL: Record<ProcGroup, string> = {
  agents: "Agenten",
  dev: "Dev-Server",
  browser: "Browser für Tests",
  containers: "Container",
  other: "Sonstige große",
};

/** the chips' short names */
export const GROUP_CHIP: Record<ProcGroup, string> = {
  agents: "Agenten",
  dev: "Dev-Server",
  browser: "Browser",
  containers: "Container",
  other: "Sonstige",
};

export const GROUP_COLOR: Record<ProcGroup, string> = {
  agents: "var(--purple)",
  dev: "var(--blue)",
  browser: "var(--cyan)",
  containers: "var(--pink)",
  other: "var(--dim)",
};

export const GROUP_ICON: Record<ProcGroup, string> = {
  agents: "sparkle",
  dev: "terminal",
  browser: "globe",
  containers: "server",
  other: "grid",
};

/** why it looks left over; a deleted folder of a tool's worktree is a deleted worktree */
export function leftoverLabel(why: Leftover, e: Pick<ProcEntry, "cwd">): string {
  if (why === "cwd-gone") return /\/worktrees\//.test(e.cwd ?? "") ? "Worktree gelöscht" : "Ordner gelöscht";
  return { orphan: "Elternprozess beendet", "no-pane": "kein Pane", "no-space": "kein Space offen", zombie: "Zombie" }[why];
}

export const PROTECTION_LABEL: Record<Exclude<Protection, "zombie">, string> = {
  self: "Geschützt: Hollr selbst",
  hollr: "Geschützt: Hollr",
  herdr: "Geschützt: herdr trägt alle Spaces",
  sshd: "Geschützt: der SSH-Dienst",
  docker: "Geschützt: Docker – im Docker-Tab aufräumen",
  system: "Geschützt: gehört zum System",
  user: "Geschützt: gehört einem anderen Benutzer",
};

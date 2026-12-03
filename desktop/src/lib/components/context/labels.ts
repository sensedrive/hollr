// Words and colours of the „Kontext“ tab (German source, English in i18n/session-context.ts). Status is light:
// working = purple, waiting = orange, a result/open thing = accent, merged/green = green, failed = red.
import { t } from "../../i18n";
import type { CtxGrill, CtxPull, CtxRun, CtxTicket } from "../../sessionContext.svelte";

export const WORKING = "var(--purple)";
export const WAITING = "var(--orange)";
export const RESULT = "var(--accent)";
export const OK = "var(--green)";
export const BAD = "var(--red)";
export const QUIET = "var(--muted)";

/** JIRA's status category decides the colour; the project's own status name is the text. */
export const ticketTone = (c: CtxTicket["category"]) => (c === "done" ? OK : c === "indeterminate" ? RESULT : QUIET);

export const pullState = (s: CtxPull["state"]): [string, string] =>
  s === "merged" ? [t("gemergt"), OK] : s === "closed" ? [t("geschlossen"), BAD] : s === "draft" ? [t("Entwurf"), QUIET] : [t("offen"), RESULT];

/** approved / changes-requested / review-required (plugins/sandcastle reviewState) */
export function reviewLabel(r: string | null): { text: string; color: string; icon: string } | null {
  if (r === "approved") return { text: t("Freigegeben"), color: OK, icon: "check" };
  if (r === "changes-requested") return { text: t("Änderungen gewünscht"), color: WAITING, icon: "pencil" };
  if (r === "review-required") return { text: t("Review ausstehend"), color: QUIET, icon: "eye" };
  return null;
}

export const runState = (s: CtxRun["status"]): [string, string] =>
  s === "running" ? [t("läuft"), WORKING] : s === "waiting" ? [t("wartet auf dich"), WAITING] : s === "loop-ended" ? [t("schließt ab"), WORKING] : [t("fertig"), OK];

export const grillState = (s: CtxGrill["status"]): [string, string] =>
  s === "running" ? [t("Grill läuft"), WORKING] : s === "waiting" ? [t("wartet auf Antworten"), WAITING] : s === "done" ? [t("fertig"), OK] : s === "idle" ? [t("pausiert"), QUIET] : [t("beendet"), QUIET];

/** a child's step in the run (plugins/sandcastle/ui/timeline.ts PHASE_PILL) */
export function phaseLabel(p: CtxRun["children"][number]["phase"]): { text: string; color: string; icon?: string } {
  switch (p) {
    case "building":
      return { text: t("Implementer"), color: WORKING, icon: "pencil" };
    case "reviewing":
      return { text: t("Code-Review"), color: RESULT, icon: "eye" };
    case "merged":
      return { text: t("gemergt"), color: OK, icon: "check" };
    case "failed":
      return { text: t("fehlgeschlagen"), color: BAD, icon: "x" };
    case "no-commits":
      return { text: t("ohne Commits"), color: QUIET };
    case "planned":
      return { text: t("geplant"), color: QUIET };
    default:
      return { text: t("wartet"), color: QUIET };
  }
}

/** after the loop: the stage the run is at (plugins/sandcastle/ui/dock.ts STAGE_LABEL) */
export const stageLabel = (s: string) =>
  ({ worktree: t("Worktree"), checks: t("Prüfungen"), pr: "PR", deploy: t("Testserver"), testplan: t("Testanweisung"), teardown: t("Abbau") })[s] ?? s;

/** what the run does after its PR (none / note / instructions / video): Testserver · Testnotiz · Video */
export const testChoice = (test: NonNullable<CtxRun["test"]>) => [
  { label: t("Testserver"), icon: "server", on: test !== "none" },
  { label: t("Testnotiz"), icon: "doc", on: test === "instructions" || test === "video" },
  { label: t("Video"), icon: "play", on: test === "video" },
];

/** „42 Min.“, „2:10 h“ since an ISO time */
export function since(iso: string | null, now: number): string {
  if (!iso) return "";
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  return m < 60 ? t("{n} Min.", { n: m }) : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} h`;
}

/** „09:48“ today, else „3.12. 09:48“ */
export function clock(iso: string | null, now: number): string {
  if (!iso) return "";
  const d = new Date(iso);
  const hm = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  return new Date(now).toDateString() === d.toDateString() ? t("heute {time}", { time: hm }) : `${d.getDate()}.${d.getMonth() + 1}. ${hm}`;
}

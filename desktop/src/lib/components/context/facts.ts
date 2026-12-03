// Which sessions have a Sandcastle context (the „Kontext“ tab, sessionContext.svelte.ts loads it) – pure: a space
// Hollr opened for a Sandcastle run or a grill (`origin`), a grill label („Grill TENDR-979 · #3278“), or ticket keys of
// the pane's JIRA project (`links` gate) in the space, tab or session name, its PR title or its branch
// („TENDR-412-pairing-code“). Everything else is an ordinary session and keeps the side panel as it was.
import { grillTicket } from "../../grillLabel";
import type { LinkInfo } from "../../issueLinks";
import type { FullSpace } from "../../views/spaces/spaces";

export interface SessionFacts {
  /** run: a Sandcastle run's space; grill; session: an ordinary space whose names or branch carry ticket keys */
  kind: "run" | "grill" | "session";
  /** JIRA keys, in the order found (names first, then PR title, then branch) */
  keys: string[];
  pr: number | null;
  /** the grill's ticket and GitHub issue as its label names them */
  grill: { key: string | null; n: number | null } | null;
  /** the run's batch flow (`space.run.id`) */
  runId: string | null;
  branch: string | null;
  /** owner/repo of the pane's project (`links` gate) */
  repo: string | null;
}

export interface FactsInput {
  space?: FullSpace;
  /** the herdr tab's name (a grill's label lives there) */
  tabLabel?: string;
  paneTitle: string;
  links?: LinkInfo;
}

const KEY = /\b([A-Z][A-Z0-9]+)-(\d+)\b/g;
/** runSessionLabel: „Sandcastle tendr · PR 3809 · …“ */
const PR_LABEL = /\bPR (\d+)\b/;

export function sessionFacts(i: FactsInput): SessionFacts | null {
  const sp = i.space;
  const origin = sp?.origin === "sandcastle" || sp?.origin === "grill";
  const labels = [i.tabLabel, i.paneTitle, sp?.label].filter((l): l is string => !!l);
  const g = labels.map(grillTicket).find(Boolean);
  const grill = g || sp?.origin === "grill"
    ? { key: g?.split(":")[0] || null, n: g?.split(":")[1] ? Number(g.split(":")[1]) : null }
    : null;
  // without a JIRA project for the pane, only a space Hollr opened for Sandcastle may take any key-like word
  const projects = i.links?.jira?.keys ?? [];
  if (!origin && !grill && !projects.length) return null;
  const branch = sp?.git?.branch ?? null;
  const keys: string[] = grill?.key ? [grill.key] : [];
  for (const text of [...labels, sp?.pr?.title ?? "", branch?.toUpperCase() ?? ""])
    for (const m of text.matchAll(KEY)) {
      const key = `${m[1]}-${m[2]}`;
      if ((projects.length ? projects.includes(m[1]!) : origin || !!grill) && !keys.includes(key)) keys.push(key);
    }
  if (!origin && !grill && !keys.length) return null;
  const prLabel = origin ? PR_LABEL.exec(labels.join(" "))?.[1] : undefined;
  return {
    kind: grill ? "grill" : origin ? "run" : "session",
    keys,
    pr: sp?.pr?.n ?? (prLabel ? Number(prLabel) : null),
    grill,
    runId: sp?.run?.id ?? null,
    branch,
    repo: i.links?.repo ?? null,
  };
}

// ------------------------------------------------------------ the side panel of such a session

/** what a Sandcastle session's side panel shows; remembered apart from ordinary sessions' (layoutPrefs SIDE_PANEL_KEY) */
export type ContextSidePanel = "" | "context" | "chats" | "git" | "browser" | "info";
export const CONTEXT_PANEL_KEY = "hollr.agent.contextPanel";
export const CONTEXT_WIDTH_KEY = "hollr.agent.contextWidth";
export const CONTEXT_WIDTH = 380;
const CONTEXT_PANELS: readonly string[] = ["", "context", "chats", "git", "browser", "info"];

/** The panel last left in a Sandcastle session; never chosen (or junk) = „Kontext“. */
export const parseContextPanel = (raw: string | null): ContextSidePanel =>
  raw !== null && CONTEXT_PANELS.includes(raw) ? (raw as ContextSidePanel) : "context";

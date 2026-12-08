/**
 * Starting grills (`grill-start` on the chosen machine via the host relay) from the ticket details.
 */
import { hasHost, openSession, sc } from "./api";
import { derive } from "./derive";
import { ADVISOR_RE, isLiveGrill, rememberAdvisor } from "./grill";
import { advisorModel, grillRequest } from "./startmodels";
import { errorText, hooks, prefGet, prefSet, serverLabel, state, toast } from "./state";
import type { Grill, GrillMode, StartOverride } from "./types";

/** `${slug}#${n}` of starts in flight */
const starting = new Set<string>();

const ticketKey = (slug: string, n: number) => `${slug}#${n}`;

export const isStarting = (n: number) => starting.has(ticketKey(state.slug, n));

/** Puts the answer of `grill-start` into the machine's status so the views show it before the next poll. */
function putGrill(server: string, grill: Grill): void {
  const status = state.statuses.get(server);
  if (!status) return;
  status.grills = [...(status.grills ?? []).filter((g) => g.id !== grill.id), grill];
}

/** A live grill for the ticket on any machine. */
function hasLiveGrill(slug: string, n: number): boolean {
  for (const status of state.statuses.values())
    if ((status.grills ?? []).some((g) => g.slug === slug && g.n === n && isLiveGrill(g))) return true;
  return false;
}

/**
 * Starts one grill. Interactive grills open their session in Hollr: the questions come there. `advisor`: the choice
 * of the advisor field (a model, „ohne“, or the first choice – see `grillRequest`). `pick`: the model and level
 * chosen for this one start – without it the machine's setting applies.
 */
export async function startGrill(server: string, n: number, mode: GrillMode, advisor: string, pick?: StartOverride): Promise<boolean> {
  const slug = state.slug;
  const key = derive().issues.get(n)?.jira ?? null;
  const id = ticketKey(slug, n);
  if (starting.has(id)) return false;
  if (hasLiveGrill(slug, n)) {
    toast(`Für #${n} läuft schon ein Grill.`);
    return false;
  }
  const own = mode === "auto" ? advisorModel(advisor) : null;
  if (own && !ADVISOR_RE.test(own)) {
    toast("Advisor: nur Buchstaben, Ziffern und . : / - _ (höchstens 60 Zeichen).");
    return false;
  }
  starting.add(id);
  hooks.render();
  try {
    const { grill, note } = await sc.grillStart(server, slug, grillRequest({ n, key, mode }, advisor, state.machineModels.get(server) ?? null, pick));
    putGrill(server, grill);
    remember(server, mode, own);
    toast(`${mode === "auto" ? "Auto-Grill" : "Grill"} für #${n} auf ${serverLabel(server)} gestartet`, "info");
    if (note) toast(`#${n}: ${note}`);
    if (mode === "interactive" && grill.pane && hasHost()) openSession(server, grill.pane);
    return true;
  } catch (err) {
    toast(`#${n}: ${errorText(err)}`);
    return false;
  } finally {
    starting.delete(id);
    hooks.render();
  }
}

/** The machine and the advisor of the last auto-grill become the defaults of the grill block. */
function remember(server: string, mode: GrillMode, advisor: string | null): void {
  prefSet("grillServer", server);
  if (mode !== "auto") return;
  prefSet("grillAdvisor", advisor ?? "");
  if (advisor) prefSet("grillAdvisors", rememberAdvisor(prefGet<string[]>("grillAdvisors") ?? [], advisor));
}

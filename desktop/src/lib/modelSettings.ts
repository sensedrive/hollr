// Pure parts of Settings › Modelle (views/settings/Models): the shapes of the `settings` gate
// (server/src/settings.ts) and what the view derives from them.

/** in the order the view lists them */
export const MODEL_ROLES = ["grill", "autoGrill", "ticket", "sandcastleSession", "sandcastleAgents"] as const;
export type ModelRole = (typeof MODEL_ROLES)[number];

/** null: not set – omp's default (for `sandcastleAgents`: the project's default agent) */
export interface ModelChoice {
  model: string | null;
  level: string | null;
}

export interface ModelSettings {
  models: Record<ModelRole, ModelChoice>;
  /** auto-grill: the advisor model when a start names none */
  advisor: string | null;
  /** ISO; null: never changed */
  updatedAt: string | null;
}

/** a `set` request: a role given replaces that role whole, one left out stays */
export interface ModelSettingsPatch {
  models?: Partial<Record<ModelRole, ModelChoice>>;
  advisor?: string | null;
}

/** German source strings (translated with `t` where shown) */
export const ROLE_LABEL: Record<ModelRole, string> = {
  grill: "Grill",
  autoGrill: "Auto-Grill",
  ticket: "JIRA-Ticket",
  sandcastleSession: "Sandcastle · Lauf-Sitzung",
  sandcastleAgents: "Sandcastle · Bau-Agenten",
};

export const ROLE_HINT: Record<ModelRole, string> = {
  grill: "Sitzung eines interaktiven Grills.",
  autoGrill: "Sitzung eines Auto-Grills.",
  ticket: "Sitzung, die ein JIRA-Ticket anlegt.",
  sandcastleSession: "Die omp-Sitzung, die einen Lauf steuert.",
  sandcastleAgents: "Läufe ohne eigenen Agenten bauen mit omp und diesem Modell.",
};

/** what the model picker calls "no model" for a role */
export const emptyModelLabel = (role: ModelRole) => (role === "sandcastleAgents" ? "Vorgabe des Projekts" : "omp-Standard");

/** The build agents take a level only together with a model (the gate refuses it otherwise). */
export const levelLocked = (role: ModelRole, choice: ModelChoice) => role === "sandcastleAgents" && !choice.model;

/**
 * The patch for one change of one role: always both fields of that role (the gate replaces a role whole).
 * Taking the model away from the build agents takes their level with it.
 */
export function rolePatch(role: ModelRole, current: ModelChoice, change: Partial<ModelChoice>): ModelSettingsPatch {
  const next: ModelChoice = { model: (change.model === undefined ? current.model : change.model) || null, level: (change.level === undefined ? current.level : change.level) || null };
  if (levelLocked(role, next)) next.level = null;
  return { models: { [role]: next } };
}

/** the form the gate accepts for the advisor (server/src/settings.ts ADVISOR_RE); empty clears it */
export const advisorValid = (text: string) => text === "" || /^[\w.:/-]{1,60}$/.test(text);

/**
 * Whether omp still offers a stored model. An empty list means omp did not answer – then nothing is known
 * and nothing is marked.
 */
export const modelAvailable = (models: readonly { id: string }[], id: string | null) =>
  !id || !models.length || models.some((m) => m.id === id);

/** The level picker's choices: omp's levels, plus a stored one omp no longer lists (it stays visible). */
export const levelChoices = (levels: readonly string[], stored: string | null) =>
  stored && !levels.includes(stored) ? [...levels, stored] : [...levels];

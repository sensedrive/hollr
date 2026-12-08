// Settings of this machine (`settings` gate, Settings › Modelle in the apps, get_settings / set_settings over MCP):
// the omp model and thinking level the sessions Hollr starts itself begin with – grills, auto-grills, JIRA tickets,
// the session that drives a Sandcastle run – and the model its build agents default to. A value in the call wins
// over the setting, the setting over omp's own default. Per machine, not synced: the models are the ones this
// machine's omp offers.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stateDir } from "./hiddenspaces";
import { ADVISOR_RE } from "./grills";
import { checkModelChoice, listModels, type ModelList, RUN_MODEL_RE } from "./models";
import { withStateLock } from "./shared";

export const SETTINGS_FILE = "settings.json";

/**
 * - `grill` / `autoGrill`: the session of `grill-start` (mode interactive / auto)
 * - `ticket`: the session of `ticket-create`
 * - `sandcastleSession`: the omp session that drives `/skill:lul-workr-run-sandcastle` (`start`, `advance`)
 * - `sandcastleAgents`: the build agents of a run that names no agent – `custom` omp with this model; the level
 *   goes with the model (also for a config that names exactly it) and reaches the loop as `SANDCASTLE_THINKING`
 */
export const MODEL_ROLES = [
  "grill",
  "autoGrill",
  "ticket",
  "sandcastleSession",
  "sandcastleAgents",
] as const;
export type ModelRole = (typeof MODEL_ROLES)[number];

/** null: not set – omp's default (for `sandcastleAgents`: the project's default agent) */
export interface ModelChoice {
  model: string | null;
  level: string | null;
}

export interface Settings {
  models: Record<ModelRole, ModelChoice>;
  /** auto-grill: the advisor model the skill consults when the start names none */
  advisor: string | null;
  /** ISO; null: never changed */
  updatedAt: string | null;
}

export type SettingsRequest =
  /** `omp: true` adds omp's models and thinking levels (the pickers' choices) */
  | { op: "get"; omp?: boolean }
  /** a patch: a role given replaces that role (null or empty fields clear them), an absent one stays */
  | {
      op: "set";
      models?: Partial<Record<ModelRole, { model?: unknown; level?: unknown } | null>>;
      advisor?: unknown;
    };

export interface SettingsReply {
  settings: Settings;
  omp?: ModelList;
}

const file = () => join(stateDir(), SETTINGS_FILE);
const text = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export function loadSettings(): Settings {
  let raw: Partial<Settings> = {};
  try {
    const data = JSON.parse(readFileSync(file(), "utf8"));
    if (data && typeof data === "object" && !Array.isArray(data)) raw = data;
  } catch {}
  const models = {} as Record<ModelRole, ModelChoice>;
  for (const role of MODEL_ROLES) {
    const c = raw.models?.[role];
    models[role] = { model: text(c?.model), level: text(c?.level) };
  }
  return { models, advisor: text(raw.advisor), updatedAt: text(raw.updatedAt) };
}

/** Written whole and renamed into place: gate calls run in parallel and must never read half a file. */
function save(s: Settings) {
  mkdirSync(stateDir(), { recursive: true });
  const tmp = `${file()}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(s, null, 2)}\n`);
  renameSync(tmp, file());
}

/** One `gate settings` call; German errors. `models`: omp's list (default: `omp models`, cached). */
export function settings(
  req: SettingsRequest,
  models: () => ModelList = () => listModels("omp"),
  now = Date.now(),
): SettingsReply {
  const op: string = req.op;
  switch (req.op) {
    case "get":
      return req.omp === true
        ? { settings: loadSettings(), omp: models() }
        : { settings: loadSettings() };
    case "set": {
      const patch = req.models ?? {};
      if (typeof patch !== "object" || Array.isArray(patch))
        throw new Error("models muss ein Objekt je Rolle sein.");
      const unknown = Object.keys(patch).filter((k) => !MODEL_ROLES.includes(k as ModelRole));
      if (unknown.length)
        throw new Error(`Unbekannte Rolle „${unknown[0]}“ (${MODEL_ROLES.join(", ")}).`);
      // checked before the lock: omp is asked once, and only when a role carries a value (it can take seconds)
      const roles: Partial<Record<ModelRole, ModelChoice>> = {};
      let list: ModelList | undefined;
      for (const role of MODEL_ROLES) {
        if (!(role in patch)) continue;
        const want = patch[role] ?? {};
        // nothing given: the role goes back to the default
        if (![want.model, want.level].some((v) => v !== undefined && v !== null && v !== "")) {
          roles[role] = { model: null, level: null };
          continue;
        }
        list ??= models();
        const got = checkModelChoice(list, want);
        if (role === "sandcastleAgents") {
          if (!got.model) throw new Error("Für die Bau-Agenten braucht die Stufe ein Modell.");
          if (!RUN_MODEL_RE.test(got.model))
            throw new Error(
              "Bau-Agenten: das Modell darf nur Buchstaben, Ziffern und . : / - _ enthalten (höchstens 80 Zeichen).",
            );
        }
        roles[role] = { model: got.model ?? null, level: got.level ?? null };
      }
      const advisor =
        req.advisor === undefined || req.advisor === null || req.advisor === ""
          ? null
          : String(req.advisor);
      if (advisor !== null && !ADVISOR_RE.test(advisor))
        throw new Error("Advisor: nur Buchstaben, Ziffern und . : / - _ (höchstens 60 Zeichen).");
      // two patches at once (two apps, two set_settings calls) each change their own roles: neither is lost
      const busy = "Die Einstellungen werden gerade geschrieben – bitte erneut versuchen.";
      return withStateLock(SETTINGS_FILE, busy, () => {
        const current = loadSettings();
        const next: Settings = {
          ...current,
          models: { ...current.models, ...roles },
          advisor: req.advisor === undefined ? current.advisor : advisor,
        };
        // an unchanged patch writes nothing
        if (
          JSON.stringify([next.models, next.advisor]) !==
          JSON.stringify([current.models, current.advisor])
        ) {
          next.updatedAt = new Date(now).toISOString();
          save(next);
        }
        return { settings: next };
      });
    }
    default:
      throw new Error(`Unbekannte Operation „${op}“.`);
  }
}

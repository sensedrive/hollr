// Provider usage limits per server (`hollr gate usage`, cached ~2 min on the server).
import { gate } from "$lib/api";
import { mainCaps, pooled, windowHours } from "$lib/dashboard";
import { lang, t } from "$lib/i18n";
import { app } from "$lib/store.svelte";

export interface UsageLimit {
  provider: string;
  account?: string;
  label: string;
  window: string;
  used: number;
  resetsAt?: number;
  status?: string;
}

/** pooled across all accounts of a provider (what omp rotates through) */
export interface UsageCapacity {
  provider: string;
  window: string;
  meter?: string;
  accounts: number;
  used: number;
}

export const usage = $state({
  limits: {} as Record<string, UsageLimit[]>,
  capacity: {} as Record<string, UsageCapacity[]>,
});

const fetchedAt: Record<string, number> = {};

export async function refreshUsage(force = false) {
  await Promise.all(
    app.servers.map(async (s) => {
      if (!force && Date.now() - (fetchedAt[s.id] ?? 0) < 110_000) return;
      try {
        const r = await gate<{ limits: UsageLimit[]; capacity?: UsageCapacity[] }>(s.id, force ? "usage refresh" : "usage");
        usage.limits[s.id] = r.limits ?? [];
        usage.capacity[s.id] = r.capacity ?? [];
        fetchedAt[s.id] = Date.now();
      } catch {}
    }),
  );
}

export function providerName(provider: string): string {
  return ({ anthropic: "Claude", "openai-codex": "ChatGPT", cursor: "Cursor", "ollama-cloud": "Ollama" } as Record<string, string>)[provider] ?? provider;
}

export const usedColor = (used: number, quiet = false) =>
  used > 0.85 ? "var(--red)" : used > 0.6 ? "var(--orange)" : quiet ? "var(--muted)" : "var(--green)";

/** Claude's and ChatGPT's main limits pooled over every server, per provider, short window first (reactive). */
export function capGroups() {
  const caps = pooled(mainCaps(app.servers.flatMap((s) => usage.capacity[s.id] ?? [])));
  return [...new Set(caps.map((c) => c.provider))].map((provider) => ({ provider, rows: caps.filter((c) => c.provider === provider) }));
}

/** "5h" → "5 Std.", a week → "Woche" */
export const windowLabel = (window: string) => {
  const h = windowHours(window);
  return h >= 168 && h < 336 ? t("Woche") : h < 24 ? (lang() === "en" ? `${h} h` : `${h} Std.`) : window;
};

/** the limit bars and rings: green, orange from 80 %, red from 95 % */
export const limitColor = (used: number) => (used >= 0.95 ? "var(--red)" : used >= 0.8 ? "var(--orange)" : "var(--green)");

/** The fullest weekly limit with a known reset (any account): what the quiet footnote names. */
export function nextWeekReset(): UsageLimit | undefined {
  return app.servers
    .flatMap((s) => usage.limits[s.id] ?? [])
    .filter((l) => l.resetsAt && windowHours(l.window) >= 168)
    .sort((a, b) => b.used - a.used)[0];
}

/** The plan a provider's limits come from („Max 20×“, „Pro“): its limit label without the provider's name. */
export function planOf(provider: string): string | undefined {
  const name = providerName(provider);
  const label = app.servers.flatMap((s) => usage.limits[s.id] ?? []).find((l) => l.provider === provider && l.label !== name)?.label;
  return label?.replace(name, "").trim() || undefined;
}

/**
 * Versionen „Umstellen“: the migration PR of each project, found on GitHub by its fixed head branch (the machines'
 * gate `upkeep-migrate` opens it). Other machines wait on it while it is open and pull after the merge.
 * At most 30 s old per repo; a failed lookup is answered as its error and not kept.
 */
import type { HeadPull } from "./types";

export const MIGRATE_BRANCH = "lul-workr/migrate-bundle";
const TTL = 30_000;
const MAX = 60;
const SLUG = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;

export type MigratePull = HeadPull | null | { error: string };

export class MigratePulls {
  private readonly cache = new Map<string, { at: number; value: Promise<HeadPull | null> }>();

  constructor(
    private readonly fetch: (slug: string, head: string) => Promise<HeadPull | null>,
    private readonly now: () => number = Date.now,
  ) {}

  /** Valid repo names only (owner/repo), at most 60 – anything else is a 400 at the route. */
  static slugs(raw: string | null): string[] | null {
    const list = [
      ...new Set(
        (raw ?? "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ];
    return list.length <= MAX &&
      list.every((s) => SLUG.test(s) && !s.toLowerCase().endsWith(".git"))
      ? list
      : null;
  }

  async get(slugs: string[]): Promise<Record<string, MigratePull>> {
    for (const [k, v] of this.cache) if (this.now() - v.at >= TTL) this.cache.delete(k);
    const out: Record<string, MigratePull> = {};
    await Promise.all(
      slugs.map(async (slug) => {
        const key = slug.toLowerCase();
        let hit = this.cache.get(key);
        if (!hit) {
          hit = { at: this.now(), value: this.fetch(slug, MIGRATE_BRANCH) };
          this.cache.set(key, hit);
        }
        try {
          out[slug] = await hit.value;
        } catch (err) {
          if (this.cache.get(key) === hit) this.cache.delete(key);
          out[slug] = { error: err instanceof Error ? err.message : String(err) };
        }
      }),
    );
    return out;
  }
}
